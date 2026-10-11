import { describe, expect, test } from "bun:test";
import { DEFAULT_CONFIG, mergeConfig } from "./config";

describe("configuration", () => {
  test("merges valid values and falls back for invalid ones", () => {
    expect(mergeConfig({ capture: { viewports: ["800x600"], videoFrames: 24, ux: "deep" }, serve: { port: 5000 } }))
      .toEqual({ language: "zh-CN", capture: { viewports: ["800x600"], videoFrames: 24, ux: "deep" }, serve: { port: 5000 } });
    expect(mergeConfig({ capture: { viewports: [], videoFrames: 0, ux: "other" }, serve: { port: 0 } }))
      .toEqual(DEFAULT_CONFIG);
  });

  test("supports the configured language", () => {
    expect(mergeConfig({ language: "en" }).language).toBe("en");
    expect(mergeConfig({ language: "fr" }).language).toBe("zh-CN");
  });
});
