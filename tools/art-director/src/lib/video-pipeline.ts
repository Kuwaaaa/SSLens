import { mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { writeJson } from "./fs";
import { extractGrayscaleSignature, extractPaletteFromImages } from "./palette-extract";
import { runProcess } from "./process";

export interface FrameEntry {
  file: string;
  timestampSec: number;
  sceneScore: number | null;
  source: "scene" | "uniform";
}

export interface VideoMetadata {
  durationSec: number;
  fps: number | null;
  resolution: { width: number | null; height: number | null };
}

export interface VideoPipelineResult extends VideoMetadata {
  frames: FrameEntry[];
  sampling: "uniform" | "uniform+scene";
  contactSheetLabels: boolean;
  structureSignature: number[];
}

export function rateToNumber(rate: string | undefined): number | null {
  if (!rate) return null;
  const parts = rate.split("/");
  const numerator = Number(parts[0]);
  const denominator = Number(parts[1] ?? "1");
  return Number.isFinite(numerator) && denominator ? numerator / denominator : null;
}

export async function probeVideo(input: string): Promise<VideoMetadata> {
  const probe = await runProcess([
    "ffprobe", "-v", "error", "-select_streams", "v:0",
    "-show_entries", "stream=width,height,r_frame_rate:format=duration", "-of", "json", input,
  ]);
  if (probe.exitCode !== 0) throw new Error(`ffprobe failed: ${probe.stderr.trim()}`);
  const data = JSON.parse(probe.stdout) as {
    streams?: Array<{ width?: number; height?: number; r_frame_rate?: string }>;
    format?: { duration?: string };
  };
  const stream = data.streams?.[0];
  if (!stream?.width || !stream.height) throw new Error("ffprobe found no valid video stream");
  return {
    durationSec: Number(data.format?.duration ?? 0),
    fps: rateToNumber(stream.r_frame_rate),
    resolution: { width: stream.width, height: stream.height },
  };
}

async function extractSceneFrames(input: string, framesDir: string): Promise<FrameEntry[]> {
  const output = join(framesDir, "scene-%04d.png");
  const result = await runProcess([
    "ffmpeg", "-hide_banner", "-y", "-i", input,
    "-vf", "select=gt(scene\\,0.3),metadata=print:key=lavfi.scene_score,showinfo",
    "-fps_mode", "vfr", output,
  ]);
  if (result.exitCode !== 0) throw new Error(`ffmpeg scene detection failed: ${result.stderr.trim()}`);
  const files = (await readdir(framesDir)).filter((file) => /^scene-\d+\.png$/.test(file)).sort();
  const detected = parseSceneMetadata(`${result.stdout}\n${result.stderr}`);
  return files.map((file, index) => ({
    file,
    timestampSec: detected[index]?.timestampSec ?? 0,
    sceneScore: detected[index]?.sceneScore ?? null,
    source: "scene",
  }));
}

export function parseSceneMetadata(output: string): Array<{ timestampSec: number; sceneScore: number }> {
  const detected: Array<{ timestampSec: number; sceneScore: number }> = [];
  let timestamp: number | null = null;
  for (const line of output.split(/\r?\n/)) {
    const frame = line.match(/frame:\s*\d+.*pts_time:([\d.]+)/);
    if (frame) timestamp = Number(frame[1]);
    const score = line.match(/lavfi\.scene_score=([\d.]+)/);
    if (score && timestamp !== null) {
      detected.push({ timestampSec: timestamp, sceneScore: Number(score[1]) });
      timestamp = null;
    }
  }
  return detected;
}

async function extractUniformFrames(
  input: string,
  framesDir: string,
  durationSec: number,
  frameCount: number,
): Promise<FrameEntry[]> {
  const output = join(framesDir, "uniform-%04d.png");
  const result = await runProcess([
    "ffmpeg", "-hide_banner", "-y", "-i", input,
    "-vf", `fps=${frameCount}/${Math.max(durationSec, 0.001)}`,
    "-frames:v", String(frameCount), output,
  ]);
  if (result.exitCode !== 0) throw new Error(`ffmpeg uniform sampling failed: ${result.stderr.trim()}`);
  const files = (await readdir(framesDir)).filter((file) => /^uniform-\d+\.png$/.test(file)).sort();
  return files.map((file, index) => ({
    file,
    timestampSec: Number((((index + 0.5) * durationSec) / frameCount).toFixed(6)),
    sceneScore: null,
    source: "uniform",
  }));
}

function stackFilter(frames: FrameEntry[], labels: boolean): string {
  const columns = Math.min(5, Math.ceil(Math.sqrt(frames.length)));
  const filters = frames.map((frame, index) => {
    const label = labels
      ? `,drawtext=text='${frame.timestampSec.toFixed(2)}s':x=8:y=h-th-8:fontsize=18:fontcolor=white:box=1:boxcolor=black@0.65`
      : "";
    return `[${index}:v]scale=240:135:force_original_aspect_ratio=decrease,pad=240:135:(ow-iw)/2:(oh-ih)/2:black${label}[v${index}]`;
  });
  const inputs = frames.map((_, index) => `[v${index}]`).join("");
  const layout = frames.map((_, index) => `${(index % columns) * 240}_${Math.floor(index / columns) * 135}`).join("|");
  filters.push(`${inputs}xstack=inputs=${frames.length}:layout=${layout}:fill=black[out]`);
  return filters.join(";");
}

async function buildContactSheet(framesDir: string, frames: FrameEntry[], output: string): Promise<boolean> {
  if (frames.length === 0) throw new Error("No frames were extracted");
  const inputs = frames.flatMap((frame) => ["-i", join(framesDir, frame.file)]);
  const run = (labels: boolean) => runProcess([
    "ffmpeg", "-hide_banner", "-y", ...inputs,
    "-filter_complex", stackFilter(frames, labels), "-map", "[out]", "-frames:v", "1", output,
  ]);
  const labeled = await run(true);
  if (labeled.exitCode === 0) return true;
  const plain = await run(false);
  if (plain.exitCode !== 0) throw new Error(`ffmpeg contact sheet failed: ${plain.stderr.trim()}`);
  return false;
}

export async function processVideoFile(input: string, outputDir: string, frameCount = 16): Promise<VideoPipelineResult> {
  const metadata = await probeVideo(input);
  const framesDir = join(outputDir, "frames");
  await rm(framesDir, { recursive: true, force: true });
  await mkdir(framesDir, { recursive: true });
  const sceneFrames = await extractSceneFrames(input, framesDir);
  const uniformFrames = await extractUniformFrames(input, framesDir, metadata.durationSec, frameCount);
  const frames = [...uniformFrames, ...sceneFrames].sort((a, b) => a.timestampSec - b.timestampSec || a.source.localeCompare(b.source));
  const sampling: "uniform" | "uniform+scene" = sceneFrames.length ? "uniform+scene" : "uniform";
  const contactSheetLabels = await buildContactSheet(framesDir, frames, join(outputDir, "contact-sheet.png"));
  await writeJson(join(outputDir, "frames.json"), frames);
  await writeJson(join(outputDir, "palette.json"), {
    colors: await extractPaletteFromImages(frames.map((frame) => join(framesDir, frame.file))),
  });
  const structureSignature = await extractGrayscaleSignature(frames.map((frame) => join(framesDir, frame.file)));
  return { ...metadata, frames, sampling, contactSheetLabels, structureSignature };
}
