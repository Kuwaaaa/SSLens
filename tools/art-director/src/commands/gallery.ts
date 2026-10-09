import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { renderCard } from "../lib/card";
import { errorMessage, writeJson } from "../lib/fs";
import { resolveFromProject } from "../lib/paths";
import { runProcess, toolVersion } from "../lib/process";
import { globalSlug, sourceSlug } from "../lib/url";

export async function galleryCommand(args: string[]): Promise<number> {
  const url = args[0];
  if (!url) {
    console.error("Usage: bun run ad gallery <url> [--cookies <file>]");
    return 1;
  }
  let cookies: string | undefined;
  for (let index = 1; index < args.length; index += 1) {
    if (args[index] === "--cookies" && args[index + 1]) cookies = args[++index];
    else {
      console.error(`Unknown or incomplete option: ${args[index]}`);
      return 1;
    }
  }
  const version = await toolVersion("gallery-dl");
  if (!version) {
    console.error("gallery-dl is required. Install with: py -m pip install gallery-dl");
    return 1;
  }

  const capturedAt = new Date().toISOString();
  const slug = globalSlug(url, sourceSlug(url));
  const itemDir = resolveFromProject(join("library", "_inbox", "gallery", slug));
  const rawDir = join(itemDir, "raw");
  await mkdir(rawDir, { recursive: true });
  const command = ["gallery-dl", "--directory", rawDir];
  if (cookies) command.push("--cookies", cookies);
  command.push(url);
  const result = await runProcess(command);
  await writeJson(join(itemDir, "meta.json"), {
    url,
    capturedAt,
    galleryDlVersion: version,
    cookiesFile: cookies ?? null,
    exitCode: result.exitCode,
    error: result.exitCode === 0 ? null : result.stderr.trim(),
  });
  await writeFile(join(itemDir, "card.md"), renderCard({
    id: slug, title: sourceSlug(url), source: url, capturedAt, detected: ["gallery"], medium: "gallery",
  }), "utf8");
  if (result.exitCode !== 0) {
    console.error(`gallery-dl failed: ${errorMessage(result.stderr.trim())}`);
    return 1;
  }
  console.log(`Downloaded gallery -> ${itemDir}`);
  return 0;
}
