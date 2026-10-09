import { describe, expect, test } from "bun:test";
import { aggregateTokens } from "./tokens";

describe("aggregateTokens", () => {
  test("normalizes colors and sorts values by frequency", () => {
    const result = aggregateTokens([
      { color: "rgb(255, 0, 16)", fontSize: "16px", borderColors: ["rgba(0, 0, 0, 0.5)"] },
      { color: "rgb(255, 0, 16)", fontSize: "14px" },
      { color: "rgb(0, 0, 0)", fontSize: "16px", backgroundImage: "linear-gradient(red, blue)" },
    ]);
    expect(result.colors[0]).toEqual({ value: "#ff0010", count: 2 });
    expect(result.fontSizes[0]).toEqual({ value: "16px", count: 2 });
    expect(result.borderColors[0]).toEqual({ value: "rgba(0, 0, 0, 0.5)", count: 1 });
    expect(result.gradients).toHaveLength(1);
  });
});
