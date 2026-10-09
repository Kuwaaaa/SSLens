import { describe, expect, test } from "bun:test";
import { collapseAnimations, expandTransitionAll, isConsentSelector } from "./animations";

describe("animation cleanup", () => {
  test("drops consent animations and collapses equivalent records", () => {
    const result = collapseAnimations([
      { selector: "#hero", properties: ["opacity", "transform"], duration: 400, easing: "ease", trigger: "unknown" },
      { selector: "#hero", properties: ["transform", "opacity"], duration: 400, easing: "ease", trigger: "scroll@2" },
      { selector: "#onetrust-banner button", properties: ["opacity"], duration: 200, easing: "linear", trigger: "load" },
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]!.occurrences).toBe(2);
    expect(result[0]!.trigger).toBe("scroll@2");
    expect(isConsentSelector(".cookie-consent > button")).toBe(true);
  });

  test("expands transition all from observed animation properties", () => {
    const result = expandTransitionAll(
      [{ selector: ".button", property: "all", duration: "0.2s" }],
      [{ selector: ".button", properties: ["opacity", "transform"], duration: 200, easing: "ease", trigger: "hover:.button" }],
    );
    expect(result[0]!.property).toBe("opacity, transform");
  });
});
