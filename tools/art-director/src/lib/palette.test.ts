import { describe, expect, test } from "bun:test";
import { dominantColors } from "./palette";

describe("dominantColors", () => {
  test("finds weighted dominant colors", () => {
    const pixels = new Uint8Array([
      255, 0, 0,
      250, 0, 0,
      255, 5, 0,
      0, 0, 255,
    ]);
    const palette = dominantColors(pixels, 2);
    expect(palette).toHaveLength(2);
    expect(palette[0]!.color).toMatch(/^#f[0-9a-f]0[0-9a-f]00$/);
    expect(palette[0]!.coverage).toBe(0.75);
    expect(palette[1]).toEqual({ color: "#0000ff", coverage: 0.25 });
  });

  test("handles empty input", () => {
    expect(dominantColors(new Uint8Array(), 6)).toEqual([]);
  });
});
