export const LUMEN_THEME_IDS = ["classic", "signal"] as const;

export type LumenThemeId = (typeof LUMEN_THEME_IDS)[number];

export interface LumenThemeProfile {
  id: LumenThemeId;
  label: string;
  description: string;
  marker: {
    primary: string;
    cluster2: string;
    cluster3: string;
    cluster4: string;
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

export const DEFAULT_THEME_ID: LumenThemeId = "classic";

export const LUMEN_THEMES: Record<LumenThemeId, LumenThemeProfile> = {
  classic: {
    id: "classic",
    label: "Classic",
    description: "Editorial paper Lens surfaces with a soft teal hierarchy; legacy chrome is unchanged.",
    marker: {
      primary: "#6b21a8",
      cluster2: "#b45309",
      cluster3: "#b45309",
      cluster4: "#92400e",
    },
    bloom: {
      colors: ["hsl(194 54% 24%)", "hsl(194 54% 40%)", "hsl(194 54% 58%)"],
      spread: 55,
      cardOpenCount: { top: 4, bottom: 4, side: 2 },
      markerCount: 4,
    },
  },
  signal: {
    id: "signal",
    label: "Signal",
    description: "Editorial paper Lens surfaces with sharper teal rules; existing night chrome remains.",
    marker: {
      primary: "#0891b2",
      cluster2: "#d97706",
      cluster3: "#ea580c",
      cluster4: "#c2410c",
    },
    bloom: {
      colors: ["hsl(194 54% 24%)", "hsl(194 54% 40%)", "hsl(194 54% 58%)", "hsl(194 54% 78%)"],
      spread: 64,
      cardOpenCount: { top: 3, bottom: 3, side: 2 },
      markerCount: 3,
    },
  },
};

export function normalizeThemeId(value: unknown): LumenThemeId {
  return LUMEN_THEME_IDS.includes(value as LumenThemeId)
    ? (value as LumenThemeId)
    : DEFAULT_THEME_ID;
}

