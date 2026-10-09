import { describe, expect, test } from "bun:test";
import { browserCandidates, parseBrowserChannel } from "./browser";

describe("browser selection", () => {
  test("prefers installed browsers with codec support", () => {
    expect(browserCandidates()).toEqual(["chrome", "msedge", "chromium"]);
  });

  test("uses only an explicit override", () => {
    expect(browserCandidates(parseBrowserChannel("msedge"))).toEqual(["msedge"]);
  });

  test("rejects unknown browser names", () => {
    expect(() => parseBrowserChannel("firefox")).toThrow("--browser must be");
  });
});
