import { readdir, readFile, stat } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import { motionFromAnimations, paletteFromMeasurements, readCardSource, typeFromTokens } from "./card";
import { markdownTitle, type CardFrontmatter, type MediaEntry } from "./frontmatter";

async function readJson(path: string): Promise<unknown> {
  try { return JSON.parse(await readFile(path, "utf8")); } catch { return null; }
}

async function files(directory: string): Promise<string[]> {
  const output: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true }).catch(() => [])) {
    if (entry.name.startsWith(".")) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) output.push(...await files(path));
    else output.push(path);
  }
  return output;
}

function mediaKind(path: string): string | null {
  const normalized = path.replace(/\\/g, "/");
  if (/contact-sheet\.png$/i.test(normalized)) return "contact-sheet";
  if (/raw\/screens\/.*-viewport\.png$/i.test(normalized)) return "screenshot";
  if (/raw\/screens\/.*-full\.png$/i.test(normalized)) return "full-page";
  if (/raw\/scroll-steps\/.*\.png$/i.test(normalized)) return "scroll-step";
  if (/raw\/scroll\.webm$/i.test(normalized) || /\.(mp4|webm)$/i.test(normalized)) return "video";
  if (/\.(png|jpe?g|webp|gif)$/i.test(normalized) && !/\/frames\//i.test(normalized)) return "image";
  return null;
}

export async function measuredCardData(directory: string): Promise<Pick<CardFrontmatter, "palette" | "type" | "motion" | "media" | "fonts">> {
  const all = await files(directory);
  const paletteFiles = all.filter((path) => basename(path) === "palette.json");
  const paletteValues = await Promise.all(paletteFiles.map(async (path) => {
    const value = await readJson(path);
    if (path.replace(/\\/g, "/").endsWith("raw/screens/palette.json") && value && typeof value === "object" && !Array.isArray(value)) {
      const viewportKeys = Object.keys(value as Record<string, unknown>).filter((key) => /-viewport\./i.test(key)).sort((a, b) => Number(b.match(/^(\d+)x/)?.[1] ?? 0) - Number(a.match(/^(\d+)x/)?.[1] ?? 0));
      if (viewportKeys.length) return { [viewportKeys[0]!]: (value as Record<string, unknown>)[viewportKeys[0]!] };
    }
    return value;
  }));
  const palette = paletteFromMeasurements(paletteValues);
  const tokensPath = all.find((path) => basename(path) === "tokens.json");
  const animationsPath = all.find((path) => basename(path) === "animations.json");
  const assetsPath = all.find((path) => basename(path) === "assets.json");
  const type = typeFromTokens(tokensPath ? await readJson(tokensPath) : null);
  const motion = motionFromAnimations(animationsPath ? await readJson(animationsPath) : null);
  const assets = assetsPath ? await readJson(assetsPath) : null;
  const fontValues = assets && typeof assets === "object" ? (assets as Record<string, unknown>).fonts : null;
  const fonts = Array.isArray(fontValues) ? fontValues.filter((font: unknown): font is string => typeof font === "string") : [];
  const media: MediaEntry[] = all.flatMap((path) => {
    const kind = mediaKind(path);
    if (!kind) return [];
    return [{ path: relative(directory, path).replace(/\\/g, "/"), kind, caption: basename(path) }];
  });
  media.sort((a, b) => a.kind.localeCompare(b.kind) || a.path.localeCompare(b.path));
  return {
    ...(palette.length ? { palette } : {}),
    ...(type.length ? { type } : {}),
    ...(motion.length ? { motion } : {}),
    ...(fonts.length ? { fonts } : {}),
    ...(media.length ? { media } : {}),
  };
}

export async function cardDataFromDirectory(
  directory: string,
  body: string,
  base: Pick<CardFrontmatter, "id" | "kind"> & Partial<CardFrontmatter>,
): Promise<CardFrontmatter> {
  const meta = await readJson(join(directory, "meta.json")) as Record<string, unknown> | null;
  const source = base.source ?? readCardSource(body);
  const capturedValue = base.captured ?? (typeof meta?.capturedAt === "string" ? meta.capturedAt : body.match(/^- Captured:\s*(.+)$/m)?.[1]);
  return {
    title: base.title ?? markdownTitle(body),
    ...base,
    id: base.id,
    kind: base.kind,
    ...(source && source !== "unknown" ? { source } : {}),
    ...(capturedValue ? { captured: String(capturedValue).slice(0, 10) } : {}),
    ...await measuredCardData(directory),
  };
}

export async function pathExists(path: string): Promise<boolean> {
  return Boolean(await stat(path).catch(() => null));
}
