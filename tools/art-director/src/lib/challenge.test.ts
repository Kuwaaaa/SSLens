import { describe, expect, test } from "bun:test";
import { detectChallenge } from "./challenge";

describe("detectChallenge", () => {
  test("detects challenge copy", () => {
    expect(detectChallenge({ title: "Just a moment...", bodyText: "" })).toBe(true);
  });

  test("detects known challenge frames", () => {
    expect(detectChallenge({
      title: "Welcome",
      bodyText: "Content",
      iframeUrls: ["https://challenges.cloudflare.com/widget"],
    })).toBe(true);
  });

  test("does not flag ordinary pages", () => {
    expect(detectChallenge({ title: "Example", bodyText: "A normal page" })).toBe(false);
  });
});
