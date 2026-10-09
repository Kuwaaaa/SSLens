import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { paletteFromMeasurements } from "./card";
import { isConsentSelector } from "./animations";
import { colorEchoes, repeatedMedia, sharedMotionTokens, type ColorSample, type MediaSample, type MotionSample } from "./relations";

interface ManifestLike {
  saved?: Array<{ file?: string; sha256?: string; video?: { artifactsDir?: string; structureSignature?: number[] } }>;
  duplicates?: Array<{ url: string; duplicateOf: string; sha256: string }>;
}

async function paletteForVideo(itemDir: string, artifactsDir: string | undefined): Promise<string[]> {
  if (!artifactsDir) return [];
  try {
    const value = JSON.parse(await readFile(join(itemDir, "raw", "assets", artifactsDir, "palette.json"), "utf8"));
    return paletteFromMeasurements(value).map((entry) => entry.hex);
  } catch { return []; }
}

export async function buildRelationHints(
  itemDir: string,
  tokensValue: unknown,
  palettesValue: unknown,
  animationsValue: unknown,
  manifest: ManifestLike,
): Promise<Record<string, unknown>> {
  const palette: ColorSample[] = paletteFromMeasurements(palettesValue)
    .map((entry) => ({ color: entry.hex, where: "raw/screens/palette.json" }));
  const tokens = tokensValue && typeof tokensValue === "object" ? tokensValue as Record<string, unknown> : {};
  const tokenColors: ColorSample[] = ["colors", "backgroundColors", "borderColors"].flatMap((group) =>
    Array.isArray(tokens[group]) ? (tokens[group] as Array<{ value?: unknown }>).flatMap((entry) =>
      typeof entry.value === "string" ? [{ color: entry.value, where: `tokens.json:${group}` }] : []) : []);
  const animations = animationsValue && typeof animationsValue === "object" ? animationsValue as Record<string, unknown> : {};
  const motionSamples: MotionSample[] = ["runtime", "transitions"].flatMap((group) =>
    Array.isArray(animations[group]) ? (animations[group] as Array<Record<string, unknown>>).flatMap((entry) =>
      typeof entry.selector === "string" && typeof entry.easing === "string" && (typeof entry.duration === "number" || typeof entry.duration === "string")
        && !isConsentSelector(entry.selector)
        ? [{ selector: entry.selector, duration: entry.duration, easing: entry.easing }] : []) : []);
  const media: MediaSample[] = [];
  for (const saved of manifest.saved ?? []) {
    if (!saved.file || !saved.sha256) continue;
    media.push({
      path: `raw/assets/${saved.file}`,
      sha256: saved.sha256,
      signature: saved.video?.structureSignature,
      palette: await paletteForVideo(itemDir, saved.video?.artifactsDir),
    });
  }
  for (const duplicate of manifest.duplicates ?? []) media.push({ path: duplicate.duplicateOf, sha256: duplicate.sha256 });
  return {
    status: "candidate hints; analyst verification required",
    colorEchoes: colorEchoes(palette, tokenColors),
    sharedMotionTokens: sharedMotionTokens(motionSamples),
    repeatedMedia: repeatedMedia(media),
  };
}
