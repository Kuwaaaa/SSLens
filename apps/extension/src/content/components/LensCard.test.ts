import { describe, expect, test } from "bun:test";

import { rectIntersectsViewport } from "../surface/viewport";

const viewport = { width: 1000, height: 800 };

describe("LensCard anchor visibility", () => {
  test("hides a card when its anchor is completely outside the viewport", () => {
    expect(rectIntersectsViewport({ top: -120, right: 200, bottom: -20, left: 100 }, viewport.width, viewport.height)).toBe(false);
    expect(rectIntersectsViewport({ top: 820, right: 200, bottom: 900, left: 100 }, viewport.width, viewport.height)).toBe(false);
  });

  test("keeps a card visible while any part of the anchor intersects the viewport", () => {
    expect(rectIntersectsViewport({ top: -20, right: 200, bottom: 20, left: 100 }, viewport.width, viewport.height)).toBe(true);
    expect(rectIntersectsViewport({ top: 780, right: 200, bottom: 820, left: 100 }, viewport.width, viewport.height)).toBe(true);
  });

  test("does not treat an anchor outside the horizontal viewport as visible", () => {
    expect(rectIntersectsViewport({ top: 100, right: -10, bottom: 140, left: -80 }, viewport.width, viewport.height)).toBe(false);
    expect(rectIntersectsViewport({ top: 100, right: 1080, bottom: 140, left: 1020 }, viewport.width, viewport.height)).toBe(false);
  });
});
