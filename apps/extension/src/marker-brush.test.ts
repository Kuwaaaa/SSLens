import { describe, expect, test } from "bun:test";
import { DEFAULT_MARKER_BRUSH_SETTINGS as defaults, normalizeMarkerBrushSettings } from "./marker-brush";
import { inkCracks } from "./marker-brush-ink";

describe("Brush settings", () => {
  test("repairs malformed persisted values and clamps controls", () => {
    expect(normalizeMarkerBrushSettings(null)).toEqual(defaults);
    const result = normalizeMarkerBrushSettings({ variant: "unknown", fork: { cover: 5, bright: NaN, streakAngle: -100 }, ink: { weight: 749, rough: Infinity, style: "unknown" } });
    expect(result.variant).toBe("lettering");
    expect(result.fork.cover).toBe(1);
    expect(result.fork.bright).toBe(defaults.fork.bright);
    expect(result.fork.streakAngle).toBe(-75);
    expect(result.ink.weight).toBe(700);
    expect(result.ink.rough).toBe(defaults.ink.rough);
    expect(result.ink.style).toBe("shadow");
  });
  test("keeps legacy text redraw enabled and preserves an explicit off preference", () => {
    expect(normalizeMarkerBrushSettings({ variant: "ink" }).redrawText).toBe(true);
    expect(normalizeMarkerBrushSettings({ redrawText: "false" }).redrawText).toBe(true);
    const off = normalizeMarkerBrushSettings({ redrawText: false, variant: "ink" });
    expect(off.redrawText).toBe(false);
    const switched = normalizeMarkerBrushSettings({ ...off, variant: "fork" });
    expect(switched.redrawText).toBe(false);
    expect(normalizeMarkerBrushSettings({ ...switched, variant: "ink", ink: defaults.ink }).redrawText).toBe(false);
  });
  test("switching and resetting one variant preserves the other", () => {
    const tuned = normalizeMarkerBrushSettings({ ...defaults, variant: "fork", fork: { ...defaults.fork, cover: .8 }, ink: { ...defaults.ink, amount: .2 } });
    const switched = normalizeMarkerBrushSettings({ ...tuned, variant: "ink" });
    expect(switched.fork.cover).toBe(.8);
    const reset = normalizeMarkerBrushSettings({ ...switched, ink: defaults.ink });
    expect(reset.fork).toEqual(tuned.fork);
    expect(reset.ink).toEqual(defaults.ink);
  });
});
describe("Ink crack geometry", () => {
  test("is deterministic, finite, and responds to density", () => {
    const paths = inkCracks(300, 36, 32, 42, defaults.ink);
    expect(paths.length).toBeGreaterThan(0);
    expect(paths).toEqual(inkCracks(300, 36, 32, 42, defaults.ink));
    expect(paths.join(" ")).not.toMatch(/NaN|Infinity/);
    expect(inkCracks(300, 36, 32, 42, { ...defaults.ink, amount: 0 })).toEqual([]);
  });
  test("suppresses cracks on short small text", () => {
    expect(inkCracks(48, 16, 16, 42, defaults.ink)).toEqual([]);
    expect(inkCracks(300, 16, 16, 42, { ...defaults.ink, amount: 1 }).length).toBeLessThanOrEqual(4);
  });
});
