import { describe, expect, test } from "bun:test";
import { dedupeUrls, globalSlug, normalizeUrl, siteKey, slugify, urlSlug } from "./url";

describe("URL helpers", () => {
  test("normalizes tracking parameters, hashes, order, and trailing slashes", () => {
    expect(normalizeUrl("https://Example.com/work/?utm_source=x&b=2&a=1#top"))
      .toBe("https://example.com/work?a=1&b=2");
  });

  test("deduplicates normalized URLs and ignores invalid values", () => {
    expect(dedupeUrls([
      "https://example.com/?utm_campaign=x",
      "https://example.com/#a",
      "not a URL",
    ])).toEqual(["https://example.com/"]);
  });

  test("builds stable filesystem slugs", () => {
    expect(slugify("Hello, Visual World! ")).toBe("hello-visual-world");
    expect(urlSlug("https://example.com/")).toBe("home");
    expect(urlSlug("https://example.com/a?q=one")).toMatch(/^a-[a-f0-9]{8}$/);
  });
});

test("builds globally unique slugs from registrable domains", () => {
  expect(siteKey("https://www.linusbio.com/platform")).toBe("linusbio");
  expect(siteKey("https://design.example.co.uk/path")).toBe("example");
  expect(globalSlug("https://www.linusbio.com/", "home")).toBe("linusbio-home");
  expect(globalSlug("https://www.linusbio.com/", "linusbio-home")).toBe("linusbio-home");
});
