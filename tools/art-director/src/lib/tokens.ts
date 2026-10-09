export interface StyleSample {
  color?: string;
  backgroundColor?: string;
  borderColors?: string[];
  fontFamily?: string;
  fontSize?: string;
  fontWeight?: string;
  lineHeight?: string;
  letterSpacing?: string;
  borderRadius?: string;
  boxShadow?: string;
  backdropFilter?: string;
  filter?: string;
  backgroundImage?: string;
}

export interface FrequencyEntry {
  value: string;
  count: number;
}

export interface AggregatedTokens {
  colors: FrequencyEntry[];
  backgroundColors: FrequencyEntry[];
  borderColors: FrequencyEntry[];
  fontFamilies: FrequencyEntry[];
  fontSizes: FrequencyEntry[];
  fontWeights: FrequencyEntry[];
  lineHeights: FrequencyEntry[];
  letterSpacings: FrequencyEntry[];
  borderRadii: FrequencyEntry[];
  boxShadows: FrequencyEntry[];
  backdropFilters: FrequencyEntry[];
  filters: FrequencyEntry[];
  gradients: FrequencyEntry[];
}

function normalizeColor(value: string): string {
  const normalized = value.trim().toLowerCase().replace(/\s+/g, " ");
  const rgb = normalized.match(/^rgba?\((\d+)[, ]+(\d+)[, ]+(\d+)(?:[, /]+([\d.]+))?\)$/);
  if (!rgb) return normalized;
  const [, red, green, blue, alpha] = rgb;
  if (alpha !== undefined && Number(alpha) < 1) {
    return `rgba(${red}, ${green}, ${blue}, ${Number(alpha)})`;
  }
  return `#${[red, green, blue].map((part) => Number(part).toString(16).padStart(2, "0")).join("")}`;
}

function frequencies(values: Array<string | undefined>, normalize = false): FrequencyEntry[] {
  const counts = new Map<string, number>();
  for (const raw of values) {
    if (!raw) continue;
    const value = normalize ? normalizeColor(raw) : raw.trim();
    if (!value || value === "none" || value === "normal") continue;
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

export function aggregateTokens(samples: StyleSample[]): AggregatedTokens {
  return {
    colors: frequencies(samples.map((sample) => sample.color), true),
    backgroundColors: frequencies(samples.map((sample) => sample.backgroundColor), true),
    borderColors: frequencies(samples.flatMap((sample) => sample.borderColors ?? []), true),
    fontFamilies: frequencies(samples.map((sample) => sample.fontFamily)),
    fontSizes: frequencies(samples.map((sample) => sample.fontSize)),
    fontWeights: frequencies(samples.map((sample) => sample.fontWeight)),
    lineHeights: frequencies(samples.map((sample) => sample.lineHeight)),
    letterSpacings: frequencies(samples.map((sample) => sample.letterSpacing)),
    borderRadii: frequencies(samples.map((sample) => sample.borderRadius)),
    boxShadows: frequencies(samples.map((sample) => sample.boxShadow)),
    backdropFilters: frequencies(samples.map((sample) => sample.backdropFilter)),
    filters: frequencies(samples.map((sample) => sample.filter)),
    gradients: frequencies(samples.map((sample) =>
      sample.backgroundImage?.includes("gradient(") ? sample.backgroundImage : undefined)),
  };
}
