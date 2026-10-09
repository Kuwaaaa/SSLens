import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import { basename, extname, isAbsolute, join, resolve } from "node:path";
import { paletteFromMeasurements, renderCard } from "../lib/card";
import { loadConfig } from "../lib/config";
import { errorMessage, writeJson } from "../lib/fs";
import { resolveFromProject } from "../lib/paths";
import { runProcess, toolVersion } from "../lib/process";
import { globalSlug, sourceSlug } from "../lib/url";
import { processVideoFile } from "../lib/video-pipeline";

async function findDownloadedVideo(rawDir: string): Promise<string | null> {
  const files = await readdir(rawDir);
  const match = files.find((file) => /\.(mp4|webm|mkv|mov)$/i.test(file));
  return match ? join(rawDir, match) : null;
}

export async function videoCommand(args: string[]): Promise<number> {
  const source = args[0];
  if (!source) {
    console.error("Usage: bun run ad video <url-or-file>");
    return 1;
  }
  if (args.length > 1) {
    console.error(`Unknown option: ${args[1]}`);
    return 1;
  }
  if (!await toolVersion("ffmpeg", ["-version"]) || !await toolVersion("ffprobe", ["-version"])) {
    console.error("ffmpeg and ffprobe are required. Install with: winget install Gyan.FFmpeg");
    return 1;
  }

  const capturedAt = new Date().toISOString();
  let slug = sourceSlug(source);
  if (/^https?:\/\//i.test(source)) slug = globalSlug(source, slug);
  const itemDir = resolveFromProject(join("library", "_inbox", "video", slug));
  const rawDir = join(itemDir, "raw");
  await Promise.all([mkdir(rawDir, { recursive: true }), mkdir(itemDir, { recursive: true })]);

  let input: string;
  let localReference: string | null = null;
  try {
    if (/^https?:\/\//i.test(source)) {
      if (!await toolVersion("yt-dlp")) {
        console.error("yt-dlp is required for video URLs. Install with: winget install yt-dlp.yt-dlp");
        return 1;
      }
      const outputTemplate = join(rawDir, "source.%(ext)s");
      const download = await runProcess([
        "yt-dlp", "-f", "bestvideo[height<=1080]+bestaudio/best[height<=1080]",
        "--merge-output-format", "mp4", "-o", outputTemplate, source,
      ]);
      if (download.exitCode !== 0) throw new Error(`yt-dlp failed: ${download.stderr.trim()}`);
      input = await findDownloadedVideo(rawDir) ?? "";
      if (!input) throw new Error("yt-dlp completed without producing a video file");
    } else {
      input = isAbsolute(source) ? source : resolve(process.cwd(), source);
      if (!(await stat(input).catch(() => null))?.isFile()) throw new Error(`File not found: ${input}`);
      localReference = input;
    }

    const result = await processVideoFile(input, itemDir, (await loadConfig()).capture.videoFrames);
    const palette = JSON.parse(await Bun.file(join(itemDir, "palette.json")).text()) as unknown;
    await writeJson(join(itemDir, "meta.json"), {
      source,
      localFile: localReference,
      downloadedFile: localReference ? null : input,
      capturedAt,
      durationSec: result.durationSec,
      fps: result.fps,
      resolution: result.resolution,
      sampling: result.sampling,
      contactSheetLabels: result.contactSheetLabels,
      toolVersions: {
        ffmpeg: await toolVersion("ffmpeg", ["-version"]),
        ffprobe: await toolVersion("ffprobe", ["-version"]),
        ytDlp: await toolVersion("yt-dlp"),
      },
    });
    await writeFile(join(itemDir, "card.md"), renderCard({
      id: slug,
      title: basename(source, extname(source)) || slug,
      source: localReference ?? source,
      capturedAt,
      detected: [`${result.frames.length} frames`, `${result.sampling} sampling`],
      medium: "video",
      palette: paletteFromMeasurements(palette),
      media: [
        { path: "contact-sheet.png", kind: "contact-sheet", caption: "Extracted frame overview" },
        ...(!localReference ? [{ path: `raw/${basename(input)}`, kind: "video", caption: "Source video" }] : []),
      ],
    }), "utf8");
    console.log(`Processed video -> ${itemDir}`);
    return 0;
  } catch (error) {
    await writeJson(join(itemDir, "meta.json"), { source, localFile: localReference, capturedAt, error: errorMessage(error) });
    console.error(`Video processing failed: ${errorMessage(error)}`);
    return 1;
  }
}
