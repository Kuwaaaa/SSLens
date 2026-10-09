import { describe, expect, test } from "bun:test";
import { calculatePageSlices } from "./full-page";

describe("full-page stitching helpers", () => {
  test("uses each tile until the next scroll position and crops the final tile", () => {
    expect(calculatePageSlices([
      { file: "0.png", scrollY: 0 },
      { file: "1.png", scrollY: 900 },
      { file: "2.png", scrollY: 1_500 },
    ], 2_400, 900)).toEqual([
      { file: "0.png", scrollY: 0, cropY: 0, height: 900 },
      { file: "1.png", scrollY: 900, cropY: 0, height: 750 },
      { file: "2.png", scrollY: 1_500, cropY: 150, height: 750 },
    ]);
  });

  test("sorts tiles, removes duplicate positions, and ignores out-of-range tiles", () => {
    expect(calculatePageSlices([
      { file: "bottom.png", scrollY: 700 },
      { file: "duplicate.png", scrollY: 0.2 },
      { file: "top.png", scrollY: 0 },
      { file: "past.png", scrollY: 2_000 },
    ], 1_000, 700)).toEqual([
      { file: "duplicate.png", scrollY: 0, cropY: 0, height: 700 },
      { file: "bottom.png", scrollY: 700, cropY: 0, height: 300 },
    ]);
  });

  test("switches sources halfway through overlapping viewport tiles", () => {
    expect(calculatePageSlices([
      { file: "0.png", scrollY: 0 },
      { file: "1.png", scrollY: 450 },
      { file: "2.png", scrollY: 900 },
    ], 1_800, 900)).toEqual([
      { file: "0.png", scrollY: 0, cropY: 0, height: 675 },
      { file: "1.png", scrollY: 450, cropY: 225, height: 450 },
      { file: "2.png", scrollY: 900, cropY: 225, height: 675 },
    ]);
  });
});
