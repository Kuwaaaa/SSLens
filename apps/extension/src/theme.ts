export const LUMEN_THEME_IDS = ["classic", "signal", "paper", "linusbio"] as const;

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

export const DEFAULT_THEME_ID: LumenThemeId = "linusbio";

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
  paper: {
    id: "paper",
    label: "Paper",
    description: "Warm annotated paper surfaces with deep teal rules and restrained bloom.",
    marker: {
      primary: "#2f6f73",
      cluster2: "#a66a2c",
      cluster3: "#8b4f2a",
      cluster4: "#6f3e2b",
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
      primary: "#317ea6",
      cluster2: "#4d91ad",
      cluster3: "#c97852",
      cluster4: "#cf6b3c",
    },
    bloom: {
      colors: ["hsl(198 55% 32%)", "hsl(198 55% 46%)", "hsl(18 58% 54%)"],
      spread: 48,
      cardOpenCount: { top: 3, bottom: 3, side: 1 },
      markerCount: 3,
    },
  },
};

export function normalizeThemeId(value: unknown): LumenThemeId {
  return LUMEN_THEME_IDS.includes(value as LumenThemeId)
    ? (value as LumenThemeId)
    : DEFAULT_THEME_ID;
}


