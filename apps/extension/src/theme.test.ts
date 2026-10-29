import { describe, expect, test } from "bun:test";

import { DEFAULT_THEME_ID, LUMEN_THEMES, LUMEN_THEME_IDS, normalizeThemeId } from "./theme";

describe("lumen theme profiles", () => {
  test("keeps LinusBio as the default while exposing built-in skins", () => {
    expect(DEFAULT_THEME_ID).toBe("linusbio");
    expect(LUMEN_THEME_IDS).toEqual(["classic", "signal", "paper", "linusbio"]);
    expect(LUMEN_THEMES.paper.label).toBe("Paper");
    expect(LUMEN_THEMES.linusbio.marker.primary).toBe("#317ea6");
  });

  test("normalizes unknown preferences to the default", () => {
    expect(normalizeThemeId("paper")).toBe("paper");
    expect(normalizeThemeId("linusbio")).toBe("linusbio");
    expect(normalizeThemeId("unknown")).toBe("linusbio");
  });
});
