import { describe, expect, test } from "bun:test";
import { motionFromAnimations, paletteFromMeasurements, readCardSource, readCardSummary, renderCard, typeFromTokens } from "./card";
import { parseCard } from "./frontmatter";

describe("card helpers", () => {
  test("renders the required skeleton with detected facts", () => {
    const card = renderCard({
      title: "Example",
      source: "https://example.com/",
      capturedAt: "2026-01-01T00:00:00.000Z",
      detected: ["webgl", "three"],
    });
    expect(card).toContain("## Candidate Mappings");
    expect(card).toContain("- Detected: webgl, three");
    expect(readCardSource(card)).toBe("https://example.com/");
    expect(readCardSummary(card)).toBe("TODO: one-line summary");
    expect(parseCard(card).data).toMatchObject({ id: "example", kind: "element", source: "https://example.com/" });
  });

  test("prefills measured palette, type, and motion data", () => {
    expect(paletteFromMeasurements({ image: [{ color: "#ABCDEF", coverage: 0.6 }, { color: "#000000", coverage: 0.4 }] }))
      .toEqual([{ hex: "#abcdef", coverage: 0.6 }, { hex: "#000000", coverage: 0.4 }]);
    expect(typeFromTokens({ fontFamilies: [{ value: "Suisse", count: 4 }], fontWeights: [{ value: "300" }], fontSizes: [{ value: "40px" }] }))
      .toEqual([{ family: "Suisse", weight: "300", size: "40px" }]);
    expect(motionFromAnimations({ runtime: [{ selector: ".hero", duration: 300, easing: "ease", trigger: "load", occurrences: 2 }] }))
      .toEqual([{ name: "element motion", duration: 300, easing: "ease", count: 2, examples: [".hero"], trigger: "load" }]);
  });
});
