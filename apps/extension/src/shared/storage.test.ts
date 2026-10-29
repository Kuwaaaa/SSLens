import { describe, expect, test } from "bun:test";

import { DEFAULT_READING_MODE, normalizeReadingMode } from "./storage";

describe("reading mode preferences", () => {
  test("defaults to full and migrates the removed thinking mode", () => {
    expect(DEFAULT_READING_MODE).toBe("full");
    expect(normalizeReadingMode(undefined)).toBe("full");
    expect(normalizeReadingMode("thinking")).toBe("full");
    expect(normalizeReadingMode("full")).toBe("full");
    expect(normalizeReadingMode("quiet")).toBe("quiet");
  });
});
