import { describe, expect, test } from "bun:test";

import { DEFAULT_THEME_ID, LUMEN_THEMES, LUMEN_THEME_IDS, normalizeMarkerStyleId, normalizeThemeId, resolveMarkerPalette, resolveMarkerRenderMode } from "./theme";

describe("lumen theme profiles", () => {
  test("keeps LinusBio as the default while exposing built-in skins", () => {
    expect(DEFAULT_THEME_ID).toBe("linusbio");
    expect(LUMEN_THEME_IDS).toEqual(["paper", "linusbio"]);
    expect(LUMEN_THEMES.paper.label).toBe("Paper");
    expect(LUMEN_THEMES.linusbio.marker.primary).toBe("#317ea6");
  });

  test("normalizes unknown preferences to the default", () => {
    expect(normalizeThemeId("paper")).toBe("paper");
    expect(normalizeThemeId("linusbio")).toBe("linusbio");
    expect(normalizeThemeId("brush")).toBe("brush");
    expect(normalizeThemeId("unknown")).toBe("linusbio");
  });

  test("resolves marker overrides independently from the selected skin", () => {
    expect(normalizeMarkerStyleId(undefined)).toBe("inherit");
    expect(normalizeMarkerStyleId("invalid")).toBe("inherit");
    expect(resolveMarkerRenderMode("linusbio", "inherit")).toBe("underline");
    expect(resolveMarkerRenderMode("linusbio", "brush")).toBe("lettering");
    expect(resolveMarkerRenderMode("brush", "inherit")).toBe("lettering");
    expect(resolveMarkerRenderMode("brush", "underline")).toBe("underline");
    expect(resolveMarkerPalette("linusbio", "brush")).toMatchObject({ renderMode: "lettering", primary: "#317ea6" });
  });
});
