import { describe, expect, test } from "bun:test";

import { DEFAULT_THEME_ID, LUMEN_THEMES, LUMEN_THEME_IDS, normalizeThemeId } from "./theme";

describe("lumen theme profiles", () => {
  test("keeps classic as the default while exposing paper", () => {
    expect(DEFAULT_THEME_ID).toBe("classic");
    expect(LUMEN_THEME_IDS).toEqual(["classic", "signal", "paper"]);
    expect(LUMEN_THEMES.paper.label).toBe("Paper");
  });

  test("normalizes unknown preferences to the default", () => {
    expect(normalizeThemeId("paper")).toBe("paper");
    expect(normalizeThemeId("unknown")).toBe("classic");
  });
});
