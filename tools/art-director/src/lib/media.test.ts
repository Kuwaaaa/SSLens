import { describe, expect, test } from "bun:test";
import {
  cookieHeader,
  dedupeMediaUrls,
  downloadName,
  isDownloadNavigation,
  isVideoResource,
  normalizeMediaUrl,
  safeAssetName,
  safeDownloadName,
} from "./media";

describe("media helpers", () => {
  test("identifies response and URL video candidates", () => {
    expect(isVideoResource("https://cdn.test/file", "video/mp4")).toBe(true);
    expect(isVideoResource("https://cdn.test/file.mp4?token=1")).toBe(true);
    expect(isVideoResource("https://cdn.test/file.json", "application/json")).toBe(false);
  });

  test("deduplicates valid HTTP media URLs without altering signed queries", () => {
    expect(dedupeMediaUrls([
      "https://cdn.test/a.mp4?t=1",
      "https://cdn.test/a.mp4?t=1#t=0.5",
      "https://cdn.test/a.mp4?t=2",
      "blob:x",
    ])).toEqual([
      "https://cdn.test/a.mp4?t=1",
      "https://cdn.test/a.mp4?t=2",
    ]);
  });

  test("normalizes media URLs without discarding signed queries", () => {
    expect(normalizeMediaUrl("https://cdn.test/a.mp4?z=2&a=1#t=0.5"))
      .toBe("https://cdn.test/a.mp4?a=1&z=2");
  });

  test("creates stable asset and safe download names", () => {
    expect(safeAssetName("https://cdn.test/My Film.mp4?x=1", ".bin")).toMatch(/^my-film-[a-f0-9]{10}\.mp4$/);
    expect(safeDownloadName("Privacy Policy.PDF")).toBe("privacy-policy.pdf");
  });

  test("formats a request cookie header", () => {
    expect(cookieHeader([{ name: "session", value: "abc" }, { name: "mode", value: "full" }]))
      .toBe("session=abc; mode=full");
  });

  test("recognizes and names download navigations", () => {
    expect(isDownloadNavigation("https://cdn.test/policy", "application/pdf", "")).toBe(true);
    expect(isDownloadNavigation("https://cdn.test/file", "application/octet-stream", "attachment; filename=x.pdf")).toBe(true);
    expect(downloadName("https://cdn.test/other", "attachment; filename*=UTF-8''Privacy%20Policy.PDF"))
      .toBe("privacy-policy.pdf");
  });
});
