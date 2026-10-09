import { describe, expect, test } from "bun:test";
import { colorEchoes, deltaE2000, repeatedMedia, sequenceDistance, sharedMotionTokens } from "./relations";

describe("relationship hints", () => {
  test("calculates perceptual color distance and finds close colors", () => {
    expect(deltaE2000("#ff0000", "#ff0000")).toBeCloseTo(0, 5);
    expect(colorEchoes([{ color: "#317ea6", where: "video" }], [{ color: "#327fa7", where: "text" }])).toHaveLength(1);
  });

  test("groups shared motion tokens across components", () => {
    expect(sharedMotionTokens([
      { selector: ".a", duration: 300, easing: "ease" },
      { selector: ".b", duration: 300, easing: "ease" },
      { selector: ".a", duration: 500, easing: "linear" },
    ])).toEqual([{ duration: 300, easing: "ease", components: [".a", ".b"] }]);
  });

  test("compares grayscale sequences and separates exact repeats", () => {
    expect(sequenceDistance([0, 10], [2, 12])).toBe(2);
    expect(repeatedMedia([
      { path: "a", sha256: "same" }, { path: "b", sha256: "same" },
      { path: "c", sha256: "c", signature: [10, 20], palette: ["#000000"] },
      { path: "d", sha256: "d", signature: [11, 21], palette: ["#ffffff"] },
    ])).toEqual({
      exact: [{ sha256: "same", paths: ["a", "b"] }],
      possibleRegrades: [{ first: "c", second: "d", grayscaleDistance: 1 }],
    });
  });
});
