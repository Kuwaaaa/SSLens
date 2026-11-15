// Brush configuration is independent of theme-owned colors and rendering IO.
export const FORK_CONTROLS = {
  cover: [0, 1, .01, .55, "Coverage", "覆盖范围"],
  bright: [0, 1, .01, .35, "Bright streaks", "亮色划痕"],
  splat: [0, 1, .01, .28, "Droplets", "飞墨密度"],
  streakAngle: [-75, 75, 1, 24, "Streak angle", "划痕角度"],
  fleckAngle: [-75, 75, 1, 32, "Droplet angle", "飞墨角度"],
  spread: [0, 30, 1, 8, "Angle spread", "角度变化"],
  streakLength: [8, 100, 1, 28, "Streak length (px)", "划痕长度 (px)"],
  fleckLength: [2, 22, 1, 7, "Droplet length (px)", "飞墨长度 (px)"],
  inkScale: [.3, 3, .05, 1.7, "Ink density", "墨色浓度"],
} as const;
export const INK_CONTROLS = {
  weight: [400, 900, 100, 800, "Font weight", "字重"],
  amount: [0, 1, .05, .7, "Cracks", "裂纹密度"],
  thick: [.3, 2.5, .1, 1.4, "Crack thickness", "裂纹粗细"],
  angle: [-80, 10, 1, -30, "Crack angle", "裂纹角度"],
  angleJitter: [0, 40, 1, 12, "Angle variation", "角度变化"],
  y: [0, 1, .02, .86, "Starting height", "起始高度"],
  yJitter: [0, .5, .02, .08, "Height variation", "高度变化"],
  x: [0, 1, .02, .35, "Horizontal start", "水平起点"],
  xJitter: [0, 1, .02, .6, "Horizontal spread", "水平分散"],
  blot: [0, 1, .05, 0, "Ink variation", "墨色变化"],
  boost: [0, .06, .005, .03, "Stroke (em)", "笔画加粗 (em)"],
  rough: [0, 3, .1, .5, "Rough edges", "边缘粗糙度"],
  shadow: [0, .14, .01, .07, "Shadow (em)", "阴影距离 (em)"],
} as const;
type Values<T> = { [K in keyof T]: number };
export type ForkSettings = Values<typeof FORK_CONTROLS>;
export type InkSettings = Values<typeof INK_CONTROLS> & { style: "dry" | "shadow" | "reverse" };
export interface MarkerBrushSettings {
  redrawText: boolean;
  variant: "lettering" | "fork" | "ink";
  fork: ForkSettings;
  ink: InkSettings;
}
type Control = readonly [number, number, number, number, string, string];
function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function normalizeControls<T extends Record<string, Control>>(controls: T, value: unknown): Values<T> {
  const source = record(value);
  return Object.fromEntries(Object.entries(controls).map(([key, [min, max, step, fallback]]) => {
    const input = source[key];
    const clamped = typeof input === "number" && Number.isFinite(input) ? Math.max(min, Math.min(max, input)) : fallback;
    return [key, Number((min + Math.round((clamped - min) / step) * step).toFixed(5))];
  })) as Values<T>;
}
export function normalizeMarkerBrushSettings(value: unknown): MarkerBrushSettings {
  const source = record(value), ink = record(source.ink);
  return {
    // Missing preferences keep the existing replacement behavior.
    redrawText: typeof source.redrawText === "boolean" ? source.redrawText : true,
    variant: source.variant === "fork" || source.variant === "ink" ? source.variant : "lettering",
    fork: normalizeControls(FORK_CONTROLS, source.fork),
    ink: { ...normalizeControls(INK_CONTROLS, ink), style: ink.style === "dry" || ink.style === "reverse" ? ink.style : "shadow" },
  };
}
export const DEFAULT_MARKER_BRUSH_SETTINGS = normalizeMarkerBrushSettings(null);
