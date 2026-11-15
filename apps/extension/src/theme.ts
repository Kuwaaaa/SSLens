export const LUMEN_THEME_IDS = ["paper", "linusbio"] as const;
const LEGACY_THEME_IDS = ["brush"] as const;

export type LumenThemeId = (typeof LUMEN_THEME_IDS)[number] | (typeof LEGACY_THEME_IDS)[number];
export const MARKER_STYLE_IDS = ["inherit", "underline", "brush"] as const;
export type MarkerStyleId = (typeof MARKER_STYLE_IDS)[number];
export type MarkerRenderMode = "underline" | "lettering";

export interface LumenThemeProfile {
  id: LumenThemeId;
  label: string;
  description: string;
  marker: {
    renderMode: "underline" | "lettering";
    primary: string;
    brushHighlight: string;
  };
  bloom: {
    colors: string[];
    spread: number;
    cardOpenCount: {
      top: number;
      bottom: number;
      side: number;
    };
    markerCount: number;
  };
}

export const DEFAULT_THEME_ID: LumenThemeId = "linusbio";

export const LUMEN_THEMES: Record<LumenThemeId, LumenThemeProfile> = {
  paper: {
    id: "paper",
    label: "Paper",
    description: "Warm annotated paper surfaces with deep teal rules and restrained bloom.",
    marker: {
      renderMode: "underline",
      primary: "#2f6f73",
      brushHighlight: "#e4bf72",
    },
    bloom: {
      colors: ["hsl(194 42% 26%)", "hsl(194 42% 38%)", "hsl(194 42% 52%)"],
      spread: 42,
      cardOpenCount: { top: 3, bottom: 3, side: 1 },
      markerCount: 2,
    },
  },
  linusbio: {
    id: "linusbio",
    label: "LinusBio",
    description: "Blue-field research surfaces with white-sheet cards, strict rules, and restrained coral accents.",
    marker: {
      renderMode: "underline",
      primary: "#317ea6",
      brushHighlight: "#e3fcaf",
    },
    bloom: {
      colors: ["hsl(198 55% 32%)", "hsl(198 55% 46%)", "hsl(18 58% 54%)"],
      spread: 48,
      cardOpenCount: { top: 3, bottom: 3, side: 1 },
      markerCount: 3,
    },
  },
  brush: {
    id: "brush",
    label: "Brush",
    description: "Blue brush lettering with pale dry-ink highlights and a quiet paper surface.",
    marker: {
      renderMode: "lettering",
      primary: "#0b88bc",
      brushHighlight: "#e3fcaf",
    },
    bloom: {
      colors: ["hsl(198 76% 38%)", "hsl(198 76% 52%)", "hsl(27 68% 58%)"],
      spread: 52,
      cardOpenCount: { top: 3, bottom: 3, side: 1 },
      markerCount: 3,
    },
  },
};

export function normalizeThemeId(value: unknown): LumenThemeId {
  return [...LUMEN_THEME_IDS, ...LEGACY_THEME_IDS].includes(value as LumenThemeId)
    ? (value as LumenThemeId)
    : DEFAULT_THEME_ID;
}

export function normalizeMarkerStyleId(value: unknown): MarkerStyleId {
  return MARKER_STYLE_IDS.includes(value as MarkerStyleId) ? value as MarkerStyleId : "inherit";
}

export function resolveMarkerRenderMode(themeId: LumenThemeId, markerStyle: MarkerStyleId): MarkerRenderMode {
  if (markerStyle === "brush") return "lettering";
  if (markerStyle === "underline") return "underline";
  return LUMEN_THEMES[themeId].marker.renderMode;
}

export function resolveMarkerPalette(themeId: LumenThemeId, markerStyle: MarkerStyleId) {
  const profile = LUMEN_THEMES[themeId].marker;
  return { ...profile, renderMode: resolveMarkerRenderMode(themeId, markerStyle) };
}


