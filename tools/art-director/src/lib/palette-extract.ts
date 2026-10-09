import { readFile, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { dominantColors, type PaletteColor } from "./palette";
import { runProcess } from "./process";

export async function extractPaletteFromImages(files: string[], size = 32): Promise<PaletteColor[]> {
  if (files.length === 0) return [];
  const rawPath = join(dirname(files[0]!), `.palette-${randomUUID()}.rgb`);
  const inputs = files.flatMap((file) => ["-i", file]);
  const filters = files.map((_, index) => `[${index}:v]scale=${size}:${size}:force_original_aspect_ratio=increase,crop=${size}:${size}[p${index}]`);
  if (files.length === 1) filters.push("[p0]null[out]");
  else {
    const labels = files.map((_, index) => `[p${index}]`).join("");
    filters.push(`${labels}hstack=inputs=${files.length}[out]`);
  }
  const result = await runProcess([
    "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", ...inputs,
    "-filter_complex", filters.join(";"), "-map", "[out]", "-frames:v", "1",
    "-pix_fmt", "rgb24", "-f", "rawvideo", rawPath,
  ]);
  if (result.exitCode !== 0) throw new Error(`ffmpeg palette extraction failed: ${result.stderr.trim()}`);
  try {
    return dominantColors(await readFile(rawPath), 6);
  } finally {
    await rm(rawPath, { force: true });
  }
}

export async function extractGrayscaleSignature(files: string[], size = 8): Promise<number[]> {
  if (files.length === 0) return [];
  const selected = files.length <= 8
    ? files
    : Array.from({ length: 8 }, (_, index) => files[Math.round(index * (files.length - 1) / 7)]!);
  const rawPath = join(dirname(selected[0]!), `.structure-${randomUUID()}.gray`);
  const inputs = selected.flatMap((file) => ["-i", file]);
  const filters = selected.map((_, index) => `[${index}:v]scale=${size}:${size}:force_original_aspect_ratio=increase,crop=${size}:${size},format=gray[p${index}]`);
  filters.push(`${selected.map((_, index) => `[p${index}]`).join("")}hstack=inputs=${selected.length}[out]`);
  const result = await runProcess([
    "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", ...inputs,
    "-filter_complex", filters.join(";"), "-map", "[out]", "-frames:v", "1",
    "-pix_fmt", "gray", "-f", "rawvideo", rawPath,
  ]);
  if (result.exitCode !== 0) throw new Error(`ffmpeg structure extraction failed: ${result.stderr.trim()}`);
  try { return [...await readFile(rawPath)]; } finally { await rm(rawPath, { force: true }); }
}
