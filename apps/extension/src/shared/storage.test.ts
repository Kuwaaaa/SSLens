import { describe, expect, test } from "bun:test";

import { DEFAULT_READING_MODE, normalizeReadingMode } from "./storage";
import { normalizeMarkerStyleId } from "../theme";

describe("reading mode preferences", () => {
  test("defaults to full and migrates the removed thinking mode", () => {
    expect(DEFAULT_READING_MODE).toBe("full");
    expect(normalizeReadingMode(undefined)).toBe("full");
    expect(normalizeReadingMode("thinking")).toBe("full");
    expect(normalizeReadingMode("full")).toBe("full");
    expect(normalizeReadingMode("quiet")).toBe("quiet");
  });
});

describe("marker style preferences", () => {
  test("defaults to following the active skin and accepts only supported overrides", () => {
    expect(normalizeMarkerStyleId(undefined)).toBe("inherit");
    expect(normalizeMarkerStyleId("brush")).toBe("brush");
    expect(normalizeMarkerStyleId("underline")).toBe("underline");
    expect(normalizeMarkerStyleId("lettering-experiment")).toBe("inherit");
  });
});
