import { createHash } from "node:crypto";
import { open, mkdir, copyFile, rm, writeFile } from "node:fs/promises";
import { basename, extname, join, relative, resolve } from "node:path";
import {
  chromium,
  type BrowserContext,
  type Download,
  type Page,
  type Response,
} from "playwright";
import { browserCandidates, parseBrowserChannel, type BrowserChannel } from "../lib/browser";
import { collapseAnimations, expandTransitionAll } from "../lib/animations";
import { detectChallenge } from "../lib/challenge";
import { motionFromAnimations, paletteFromMeasurements, renderCard, typeFromTokens } from "../lib/card";
import { loadConfig, type ArtDirectorConfig } from "../lib/config";
import { errorMessage, writeJson } from "../lib/fs";
import { stitchPageTiles, type PageTile } from "../lib/full-page";
import { summarizeDomChange } from "../lib/interactions";
import {
  cookieHeader,
  dedupeMediaUrls,
  downloadName,
  isDownloadNavigation,
  isVideoResource,
  MAX_MEDIA_BYTES,
  normalizeMediaUrl,
  safeAssetName,
  safeDownloadName,
} from "../lib/media";
import { resolveFromProject } from "../lib/paths";
import { extractPaletteFromImages } from "../lib/palette-extract";
import { buildRelationHints } from "../lib/relation-hints";
import { toolVersion } from "../lib/process";
import { aggregateTokens, type StyleSample } from "../lib/tokens";
import { dedupeUrls, globalSlug, normalizeUrl, slugify, urlSlug } from "../lib/url";
import { probeVideo, processVideoFile, type VideoMetadata } from "../lib/video-pipeline";
import {
  collectAnimations,
  collectPageFacts,
  collectScrollSnapshot,
  collectStyleSamples,
  type RuntimeAnimation,
} from "../inject/collect";
import { installShaderCapture } from "../inject/shaders";
import { collectInteractionCandidates, collectVisibleDomState } from "../inject/interactions";

interface Viewport { width: number; height: number }
interface CaptureOptions {
  crawl: boolean;
  depth: number;
  maxPages: number;
  headed: boolean;
  out: string;
  viewports: Viewport[];
  browser?: BrowserChannel;
  videoFrames: boolean;
  videoFrameCount: number;
  ux: "light" | "deep";
}

interface SavedAsset {
  url: string;
  file: string;
  type: "lottie" | "rive" | "video" | "download";
  sizeBytes?: number;
  sha256?: string;
  video?: VideoMetadata & {
    artifactsDir?: string;
    frameCount?: number;
    sampling?: "uniform" | "uniform+scene";
    structureSignature?: number[];
    processingError?: string;
  };
}

interface AssetManifest {
  fonts: string[];
  saved: SavedAsset[];
  skipped: Array<{ url: string; reason: string }>;
  duplicates: Array<{ url: string; duplicateOf: string; sha256: string }>;
}

const MAX_FONT_BYTES = 5 * 1024 * 1024;

interface RegisteredMedia {
  relativePath: string;
  sha256: string;
}

interface RunMediaRegistry {
  urls: Map<string, RegisteredMedia>;
  hashes: Map<string, RegisteredMedia>;
}

interface BrowserLaunch {
  context: BrowserContext;
  channel: BrowserChannel;
  version: string;
}

function parseInteger(value: string | undefined, name: string, fallback: number): number {
  if (value === undefined) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed < 0) throw new Error(`${name} must be a non-negative integer`);
  return parsed;
}

function parseViewports(value: string): Viewport[] {
  const result = value.split(",").map((item) => {
    const match = item.trim().match(/^(\d+)x(\d+)$/);
    if (!match) throw new Error(`Invalid viewport: ${item}`);
    return { width: Number(match[1]), height: Number(match[2]) };
  });
  if (result.length === 0) throw new Error("At least one viewport is required");
  return result;
}

function parseArgs(args: string[], config: ArtDirectorConfig): { url: string; options: CaptureOptions } {
  const url = args[0];
  if (!url) throw new Error("Usage: bun run ad capture <url> [options]");
  const options: CaptureOptions = {
    crawl: false,
    depth: 1,
    maxPages: 20,
    headed: false,
    out: resolve(process.cwd(), "library/_inbox"),
    viewports: parseViewports(config.capture.viewports.join(",")),
    videoFrames: true,
    videoFrameCount: config.capture.videoFrames,
    ux: config.capture.ux,
  };
  for (let index = 1; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--crawl") options.crawl = true;
    else if (arg === "--headed") options.headed = true;
    else if (arg === "--no-video-frames") options.videoFrames = false;
    else if (arg === "--depth") options.depth = parseInteger(args[++index], "--depth", 1);
    else if (arg === "--max-pages") options.maxPages = parseInteger(args[++index], "--max-pages", 20);
    else if (arg === "--out") {
      const path = args[++index];
      if (!path) throw new Error("--out requires a directory");
      options.out = resolve(process.cwd(), path);
    } else if (arg === "--viewports") {
      const value = args[++index];
      if (!value) throw new Error("--viewports requires a comma-separated list");
      options.viewports = parseViewports(value);
    } else if (arg === "--browser") {
      options.browser = parseBrowserChannel(args[++index]);
    } else if (arg === "--ux") {
      const ux = args[++index];
      if (ux !== "light" && ux !== "deep") throw new Error("--ux must be light or deep");
      options.ux = ux;
    } else throw new Error(`Unknown option: ${arg}`);
  }
  if (options.maxPages < 1) throw new Error("--max-pages must be at least 1");
  return { url: normalizeUrl(url), options };
}

function uniqueByJson<T>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = JSON.stringify(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function launchContext(options: CaptureOptions, videoDir: string): Promise<BrowserLaunch> {
  const failures: string[] = [];
  for (const channel of browserCandidates(options.browser)) {
    try {
      const context = await chromium.launchPersistentContext(resolveFromProject(".browser-profile"), {
        channel: channel === "chromium" ? undefined : channel,
        headless: !options.headed,
        viewport: options.viewports[0],
        acceptDownloads: true,
        recordVideo: { dir: videoDir, size: options.viewports[0] },
      });
      return { context, channel, version: context.browser()?.version() ?? "unknown" };
    } catch (error) {
      failures.push(`${channel}: ${errorMessage(error).split("\n")[0]}`);
    }
  }
  throw new Error(`No requested browser could be launched. ${failures.join("; ")}`);
}

async function captureNonVideoResponse(
  response: Response,
  assetsDir: string,
  manifest: AssetManifest,
  videoUrls: Set<string>,
): Promise<void> {
  const url = response.url();
  const headers = response.headers();
  const contentType = headers["content-type"]?.toLowerCase() ?? "";
  if (contentType.includes("font") || /\.(woff2?|ttf|otf)(?:\?|$)/i.test(url)) {
    try {
      const body = await response.body();
      if (body.byteLength > MAX_FONT_BYTES) throw new Error("font exceeds 5 MB limit");
      const file = safeAssetName(url, extname(new URL(url).pathname) || ".woff2");
      await mkdir(join(assetsDir, "fonts"), { recursive: true });
      await writeFile(join(assetsDir, "fonts", file), body);
      manifest.fonts.push(join("raw", "assets", "fonts", file).replace(/\\/g, "/"));
    } catch (error) {
      manifest.skipped.push({ url, reason: `font: ${errorMessage(error)}` });
    }
    return;
  }
  if (isVideoResource(url, contentType)) {
    videoUrls.add(url);
    return;
  }
  const isRive = /\.riv(?:\?|$)/i.test(url) || contentType.includes("application/riv");
  const mayBeLottie = contentType.includes("json") || /\.json(?:\?|$)/i.test(url);
  if (!isRive && !mayBeLottie) return;
  const declaredSize = Number(headers["content-length"] ?? 0);
  if (declaredSize > MAX_MEDIA_BYTES) {
    manifest.skipped.push({ url, reason: "asset exceeds 50 MB limit" });
    return;
  }
  try {
    const body = await response.body();
    if (body.byteLength > MAX_MEDIA_BYTES) {
      manifest.skipped.push({ url, reason: "asset exceeds 50 MB limit" });
      return;
    }
    if (mayBeLottie && !isRive) {
      let json: unknown;
      try { json = JSON.parse(body.toString("utf8")); } catch { return; }
      const candidate = json as { v?: unknown; fr?: unknown; layers?: unknown };
      if (!candidate.v || candidate.fr === undefined || !Array.isArray(candidate.layers)) return;
      const file = safeAssetName(url, ".json");
      await writeFile(join(assetsDir, file), body);
      manifest.saved.push({ url, file, type: "lottie", sizeBytes: body.byteLength });
      return;
    }
    const file = safeAssetName(url, ".riv");
    await writeFile(join(assetsDir, file), body);
    manifest.saved.push({ url, file, type: "rive", sizeBytes: body.byteLength });
  } catch (error) {
    manifest.skipped.push({ url, reason: errorMessage(error) });
  }
}

async function streamFetchToFile(
  context: BrowserContext,
  page: Page,
  url: string,
  destination: string,
): Promise<{ sizeBytes: number; finalUrl: string; sha256: string }> {
  const cookies = await context.cookies(url);
  const userAgent = await page.evaluate(() => navigator.userAgent);
  const response = await fetch(url, {
    redirect: "follow",
    headers: {
      accept: "*/*",
      cookie: cookieHeader(cookies),
      referer: page.url(),
      "user-agent": userAgent,
    },
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw new Error(`full download returned HTTP ${response.status}`);
  if (response.status === 206 || response.headers.has("content-range")) {
    throw new Error("server returned a partial range response");
  }
  const declaredSize = Number(response.headers.get("content-length") ?? 0);
  if (declaredSize > MAX_MEDIA_BYTES) throw new Error("asset exceeds 50 MB limit");
  if (!response.body) throw new Error("full download returned no response body");

  const handle = await open(destination, "w");
  const reader = response.body.getReader();
  const hash = createHash("sha256");
  let sizeBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      sizeBytes += value.byteLength;
      if (sizeBytes > MAX_MEDIA_BYTES) {
        await reader.cancel();
        throw new Error("asset exceeds 50 MB limit while streaming");
      }
      hash.update(value);
      await handle.write(value);
    }
  } catch (error) {
    await handle.close();
    await rm(destination, { force: true });
    throw error;
  }
  await handle.close();
  return { sizeBytes, finalUrl: response.url, sha256: hash.digest("hex") };
}

async function downloadVideos(
  context: BrowserContext,
  page: Page,
  urls: string[],
  assetsDir: string,
  options: CaptureOptions,
  manifest: AssetManifest,
  registry: RunMediaRegistry,
): Promise<void> {
  for (const url of dedupeMediaUrls(urls)) {
    const normalizedUrl = normalizeMediaUrl(url);
    const knownUrl = registry.urls.get(normalizedUrl);
    if (knownUrl) {
      manifest.duplicates.push({ url, duplicateOf: knownUrl.relativePath, sha256: knownUrl.sha256 });
      continue;
    }
    const file = safeAssetName(url, ".mp4");
    const destination = join(assetsDir, file);
    try {
      const download = await streamFetchToFile(context, page, url, destination);
      const duplicate = registry.hashes.get(download.sha256);
      if (duplicate) {
        await rm(destination, { force: true });
        registry.urls.set(normalizedUrl, duplicate);
        manifest.duplicates.push({ url, duplicateOf: duplicate.relativePath, sha256: download.sha256 });
        continue;
      }
      let metadata: VideoMetadata;
      try {
        metadata = await probeVideo(destination);
      } catch (error) {
        await rm(destination, { force: true });
        manifest.skipped.push({ url, reason: `invalid video: ${errorMessage(error)}` });
        continue;
      }

      const saved: SavedAsset = {
        url,
        file,
        type: "video",
        sizeBytes: download.sizeBytes,
        sha256: download.sha256,
        video: metadata,
      };
      if (options.videoFrames) {
        const stem = basename(file, extname(file));
        const outputDir = join(assetsDir, stem);
        try {
          const result = await processVideoFile(destination, outputDir, options.videoFrameCount);
          saved.video = {
            durationSec: result.durationSec,
            fps: result.fps,
            resolution: result.resolution,
            artifactsDir: stem,
            frameCount: result.frames.length,
            sampling: result.sampling,
            structureSignature: result.structureSignature,
          };
        } catch (error) {
          saved.video = { ...metadata, processingError: errorMessage(error) };
        }
      }
      manifest.saved.push(saved);
      const registered = {
        relativePath: relative(options.out, destination).replace(/\\/g, "/"),
        sha256: download.sha256,
      };
      registry.urls.set(normalizedUrl, registered);
      registry.hashes.set(download.sha256, registered);
      console.log(`  Saved full video ${file} (${download.sizeBytes} bytes)`);
    } catch (error) {
      await rm(destination, { force: true }).catch(() => undefined);
      manifest.skipped.push({ url, reason: errorMessage(error) });
    }
  }
}

async function streamDownload(download: Download, assetsDir: string, manifest: AssetManifest): Promise<string | null> {
  const file = safeDownloadName(download.suggestedFilename());
  const destination = join(assetsDir, file);
  const stream = await download.createReadStream();
  const handle = await open(destination, "w");
  let sizeBytes = 0;
  try {
    for await (const rawChunk of stream) {
      const chunk = typeof rawChunk === "string" ? Buffer.from(rawChunk) : rawChunk;
      sizeBytes += chunk.byteLength;
      if (sizeBytes > MAX_MEDIA_BYTES) {
        await download.cancel();
        throw new Error("download exceeds 50 MB limit");
      }
      await handle.write(chunk);
    }
    const failure = await download.failure();
    if (failure) throw new Error(failure);
  } catch (error) {
    await handle.close();
    await rm(destination, { force: true });
    manifest.skipped.push({ url: download.url(), reason: errorMessage(error) });
    return null;
  }
  await handle.close();
  manifest.saved.push({ url: download.url(), file, type: "download", sizeBytes });
  return file;
}

async function writeDownloadCapture(
  itemDir: string,
  requestedUrl: string,
  capturedAt: string,
  meta: Record<string, unknown>,
  manifest: AssetManifest,
  finalUrl: string,
  title: string,
  file: string | null,
): Promise<void> {
  await Promise.all([
    writeJson(join(itemDir, "assets.json"), manifest),
    writeJson(join(itemDir, "meta.json"), {
      ...meta,
      finalUrl,
      title,
      kind: "download",
      download: { file, saved: Boolean(file) },
    }),
    writeFile(join(itemDir, "card.md"), renderCard({
      title, source: requestedUrl, capturedAt, detected: ["download"],
    }), "utf8"),
  ]);
}

async function challengeState(page: Page): Promise<boolean> {
  const facts = await page.evaluate(collectPageFacts);
  return detectChallenge(facts.challenge);
}

async function waitForChallenge(page: Page): Promise<boolean> {
  const deadline = Date.now() + 5 * 60 * 1000;
  while (Date.now() < deadline) {
    if (!await challengeState(page)) return true;
    await page.waitForTimeout(2_000);
  }
  return false;
}

async function waitForVideos(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const videos = [...document.querySelectorAll("video")];
    if (videos.length === 0) return;
    const ready = videos.map((video) => {
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return Promise.resolve();
      return new Promise<void>((resolve) => {
        const done = () => resolve();
        video.addEventListener("loadeddata", done, { once: true });
        video.addEventListener("canplay", done, { once: true });
        video.addEventListener("error", done, { once: true });
      });
    });
    await Promise.race([
      Promise.all(ready),
      new Promise<void>((resolve) => setTimeout(resolve, 8_000)),
    ]);
  }).catch(() => undefined);
  await page.waitForTimeout(400);
}

async function waitForVisibleMedia(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const visible = (element: Element) => {
      const rect = element.getBoundingClientRect();
      return rect.bottom > 0 && rect.top < innerHeight;
    };
    const images = [...document.images].filter(visible).map((image) => image.complete
      ? Promise.resolve()
      : new Promise<void>((resolve) => {
        image.addEventListener("load", () => resolve(), { once: true });
        image.addEventListener("error", () => resolve(), { once: true });
      }));
    const videos = [...document.querySelectorAll("video")].filter(visible).map((video) =>
      video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
          video.addEventListener("loadeddata", () => resolve(), { once: true });
          video.addEventListener("error", () => resolve(), { once: true });
        }));
    await Promise.race([
      Promise.all([...images, ...videos]),
      new Promise<void>((resolve) => setTimeout(resolve, 1_500)),
    ]);
  }).catch(() => undefined);
  await page.waitForTimeout(150);
}

function scrollPositions(maxScroll: number, viewportHeight: number): number[] {
  const positions: number[] = [];
  for (let top = 0; top < maxScroll; top += viewportHeight) positions.push(top);
  if (positions.at(-1) !== maxScroll) positions.push(maxScroll);
  return positions;
}

async function prepareFullPage(page: Page): Promise<void> {
  const maxScroll = await page.evaluate(() => Math.max(0, document.documentElement.scrollHeight - innerHeight));
  for (const top of scrollPositions(maxScroll, page.viewportSize()?.height ?? 900)) {
    await page.evaluate((value) => scrollTo({ top: value, behavior: "instant" }), top);
    await waitForVisibleMedia(page);
  }
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await waitForVisibleMedia(page);
}

interface TriggeredAnimation extends RuntimeAnimation { trigger: string }

interface ScrollStepRecord {
  index: number;
  scrollY: number;
  screenshot: string;
  elementsInView: unknown[];
  animationsStarted: unknown[];
}

async function captureScrollSteps(
  page: Page,
  directory: string,
  knownAnimations: Set<string>,
  animationSamples: TriggeredAnimation[],
): Promise<ScrollStepRecord[]> {
  await mkdir(directory, { recursive: true });
  const maxScroll = await page.evaluate(() => Math.max(0, document.documentElement.scrollHeight - innerHeight));
  const positions = scrollPositions(maxScroll, page.viewportSize()?.height ?? 900);
  const steps: ScrollStepRecord[] = [];
  for (let index = 0; index < positions.length; index += 1) {
    await page.evaluate((top) => scrollTo({ top, behavior: "smooth" }), positions[index]!);
    await page.waitForTimeout(300);
    await waitForVisibleMedia(page);
    const snapshot = await page.evaluate(collectScrollSnapshot);
    const started = snapshot.animations.filter((animation) => !knownAnimations.has(animation.identity));
    for (const animation of started) {
      knownAnimations.add(animation.identity);
      animationSamples.push({ ...animation, trigger: `scroll@${index}` });
    }
    const screenshot = `${String(index).padStart(4, "0")}.png`;
    await page.screenshot({ path: join(directory, screenshot) });
    steps.push({
      index,
      scrollY: snapshot.scrollY,
      screenshot,
      elementsInView: snapshot.elementsInView,
      animationsStarted: started.map(({ identity, selector, type, properties }) => ({ identity, selector, type, properties })),
    });
  }
  await page.evaluate(() => scrollTo({ top: 0, behavior: "smooth" }));
  await page.waitForTimeout(350);
  return steps;
}

async function captureTilesForFullPage(page: Page, directory: string): Promise<{
  tiles: PageTile[];
  documentHeight: number;
}> {
  await mkdir(directory, { recursive: true });
  const viewportHeight = page.viewportSize()?.height ?? 900;
  const documentHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  const maxScroll = Math.max(0, documentHeight - viewportHeight);
  const tiles: PageTile[] = [];
  for (const [index, top] of scrollPositions(maxScroll, Math.max(1, Math.floor(viewportHeight / 2))).entries()) {
    await page.evaluate((value) => scrollTo({ top: value, behavior: "instant" }), top);
    await waitForVisibleMedia(page);
    const scrollY = await page.evaluate(() => window.scrollY);
    const file = join(directory, `${String(index).padStart(4, "0")}.png`);
    await page.screenshot({ path: file });
    tiles.push({ file, scrollY });
  }
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await waitForVisibleMedia(page);
  return { tiles, documentHeight };
}

async function selectorForLocator(page: Page, index: number): Promise<string> {
  return await page.locator("a:visible, button:visible, [role=button]:visible, input:visible").nth(index).evaluate((element) => {
    if (element.id) return `#${CSS.escape(element.id)}`;
    let current: Element | null = element;
    const parts: string[] = [];
    while (current && current !== document.documentElement && parts.length < 4) {
      let part = current.tagName.toLowerCase();
      part += [...current.classList].slice(0, 2).map((name) => `.${CSS.escape(name)}`).join("");
      parts.unshift(part);
      current = current.parentElement;
    }
    return parts.join(" > ");
  });
}

async function probeHovers(
  page: Page,
  knownAnimations: Set<string>,
  animationSamples: TriggeredAnimation[],
): Promise<void> {
  const interactive = page.locator("a:visible, button:visible, [role=button]:visible, input:visible");
  const count = Math.min(await interactive.count(), 5);
  for (let index = 0; index < count; index += 1) {
    try {
      const selector = await selectorForLocator(page, index);
      await interactive.nth(index).hover({ timeout: 1_500 });
      await page.waitForTimeout(250);
      for (const animation of (await page.evaluate(collectAnimations)).runtime) {
        if (knownAnimations.has(animation.identity)) continue;
        knownAnimations.add(animation.identity);
        animationSamples.push({ ...animation, trigger: `hover:${selector}` });
      }
    } catch {
      // Detached or covered interactive targets are skipped.
    }
  }
}

interface InteractionRecord {
  index: number;
  selector: string;
  text: string;
  kind: string;
  before: string;
  after: string;
  change: ReturnType<typeof summarizeDomChange>;
  animationsStarted: Array<Pick<RuntimeAnimation, "identity" | "selector" | "type" | "properties">>;
  error?: string;
}

async function probeInteractions(
  page: Page,
  directory: string,
  knownAnimations: Set<string>,
  animationSamples: TriggeredAnimation[],
): Promise<InteractionRecord[]> {
  await mkdir(directory, { recursive: true });
  const candidates = await page.evaluate(collectInteractionCandidates);
  const records: InteractionRecord[] = [];
  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index]!;
    const prefix = String(index).padStart(3, "0");
    const beforeFile = `${prefix}-before.png`;
    const afterFile = `${prefix}-after.png`;
    const base = {
      index, selector: candidate.selector, text: candidate.text, kind: candidate.kind,
      before: beforeFile, after: afterFile,
    };
    try {
      const locator = page.locator(candidate.selector).first();
      await locator.scrollIntoViewIfNeeded({ timeout: 2_000 });
      await page.waitForTimeout(150);
      const beforeUrl = page.url();
      const beforeDom = await page.evaluate(collectVisibleDomState);
      const beforeAnimations = new Set((await page.evaluate(collectAnimations)).runtime.map((animation) => animation.identity));
      await page.screenshot({ path: join(directory, beforeFile) });
      if (candidate.kind === "hover") await locator.hover({ timeout: 2_000 });
      else await locator.click({ timeout: 2_000 });
      await page.evaluate(async () => {
        const settled = Promise.allSettled(document.getAnimations().map((animation) => animation.finished));
        await Promise.race([settled, new Promise<void>((resolve) => setTimeout(resolve, 2_000))]);
      }).catch(() => undefined);
      await page.waitForTimeout(100);
      const afterDom = await page.evaluate(collectVisibleDomState);
      const afterAnimations = (await page.evaluate(collectAnimations)).runtime;
      const started = afterAnimations.filter((animation) => !beforeAnimations.has(animation.identity));
      for (const animation of started) {
        if (knownAnimations.has(animation.identity)) continue;
        knownAnimations.add(animation.identity);
        animationSamples.push({ ...animation, trigger: `${candidate.kind === "hover" ? "hover" : "click"}:${candidate.selector}` });
      }
      await page.screenshot({ path: join(directory, afterFile) });
      records.push({
        ...base,
        change: summarizeDomChange(beforeDom, afterDom),
        animationsStarted: started.map(({ identity, selector, type, properties }) => ({ identity, selector, type, properties })),
      });

      await page.keyboard.press("Escape").catch(() => undefined);
      if (page.url() !== beforeUrl) {
        await page.goto(beforeUrl, { waitUntil: "domcontentloaded", timeout: 15_000 }).catch(() => undefined);
      } else {
        const current = page.locator(candidate.selector).first();
        if (await current.count() && candidate.expanded !== null
          && await current.getAttribute("aria-expanded") !== candidate.expanded) {
          await current.click({ timeout: 1_500 }).catch(() => undefined);
        }
      }
    } catch (error) {
      records.push({ ...base, change: { appeared: [], disappeared: [] }, animationsStarted: [], error: errorMessage(error) });
    }
  }
  return records;
}

async function waitForNavigationDownload(promise: Promise<Download>): Promise<Download | null> {
  return await Promise.race([
    promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 5_000)),
  ]);
}

async function captureOne(
  requestedUrl: string,
  options: CaptureOptions,
  baseToolVersions: Record<string, unknown>,
  registry: RunMediaRegistry,
): Promise<string[]> {
  const parsed = new URL(requestedUrl);
  const itemSlug = globalSlug(requestedUrl, urlSlug(requestedUrl));
  const itemDir = join(options.out, parsed.hostname, itemSlug);
  const rawDir = join(itemDir, "raw");
  const screensDir = join(rawDir, "screens");
  const assetsDir = join(rawDir, "assets");
  const videoDir = join(rawDir, ".video-temp");
  await Promise.all([mkdir(screensDir, { recursive: true }), mkdir(assetsDir, { recursive: true }), mkdir(videoDir, { recursive: true })]);

  const capturedAt = new Date().toISOString();
  let context: BrowserContext | undefined;
  let page: Page | undefined;
  let recording: ReturnType<Page["video"]> = null;
  let saveRecording = true;
  const manifest: AssetManifest = { fonts: [], saved: [], skipped: [], duplicates: [] };
  const responseTasks = new Set<Promise<void>>();
  const videoUrls = new Set<string>();
  let toolVersions = { ...baseToolVersions };

  const metaBase = () => ({
    url: requestedUrl,
    finalUrl: page?.url() ?? requestedUrl,
    title: "",
    capturedAt,
    viewports: options.viewports,
    toolVersions,
    flags: {
      gsap: false,
      scrollTrigger: false,
      pinSpacer: false,
      lenis: false,
      locomotive: false,
      lottie: false,
      rive: false,
      webgl: false,
      three: false,
    },
    blocked: false,
  });

  try {
    const launched = await launchContext(options, videoDir);
    context = launched.context;
    toolVersions = { ...toolVersions, browserChannel: launched.channel, browserVersion: launched.version };
    await context.addInitScript(installShaderCapture);
    page = context.pages()[0] ?? await context.newPage();
    recording = page.video();
    page.on("response", (response) => {
      const task = captureNonVideoResponse(response, assetsDir, manifest, videoUrls)
        .finally(() => responseTasks.delete(task));
      responseTasks.add(task);
    });

    const navigationDownload = new Promise<Download>((resolveDownload) => page?.once("download", resolveDownload));
    let navigationResponse: Response | null = null;
    try {
      navigationResponse = await page.goto(requestedUrl, { waitUntil: "domcontentloaded", timeout: 45_000 });
      await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
    } catch (error) {
      if (!errorMessage(error).includes("Download is starting")) throw error;
      const download = await waitForNavigationDownload(navigationDownload);
      if (!download) throw error;
      saveRecording = false;
      const file = await streamDownload(download, assetsDir, manifest);
      await Promise.all(responseTasks);
      await writeDownloadCapture(
        itemDir,
        requestedUrl,
        capturedAt,
        metaBase(),
        manifest,
        download.url(),
        file ?? download.suggestedFilename(),
        file,
      );
      console.log(`Captured download ${requestedUrl} -> ${itemDir}`);
      return [];
    }

    if (navigationResponse) {
      const headers = navigationResponse.headers();
      const contentType = headers["content-type"] ?? "";
      const disposition = headers["content-disposition"] ?? "";
      if (isDownloadNavigation(navigationResponse.url(), contentType, disposition)) {
        saveRecording = false;
        const file = downloadName(navigationResponse.url(), disposition);
        let savedFile: string | null = file;
        try {
          const result = await streamFetchToFile(context, page, navigationResponse.url(), join(assetsDir, file));
          manifest.saved.push({
            url: navigationResponse.url(),
            file,
            type: "download",
            sizeBytes: result.sizeBytes,
          });
        } catch (error) {
          await rm(join(assetsDir, file), { force: true }).catch(() => undefined);
          manifest.skipped.push({ url: navigationResponse.url(), reason: errorMessage(error) });
          savedFile = null;
        }
        await Promise.all(responseTasks);
        await writeDownloadCapture(
          itemDir,
          requestedUrl,
          capturedAt,
          metaBase(),
          manifest,
          navigationResponse.url(),
          file,
          savedFile,
        );
        console.log(`Captured download ${navigationResponse.url()} -> ${itemDir}`);
        return [];
      }
    }

    if (await challengeState(page)) {
      if (!options.headed) {
        await writeJson(join(itemDir, "meta.json"), { ...metaBase(), title: await page.title(), blocked: true });
        console.warn(`Blocked by a bot challenge: ${requestedUrl}. Rerun with --headed to clear it manually.`);
        return [];
      }
      console.log(`Challenge detected at ${requestedUrl}. Clear it in the browser; waiting up to 5 minutes.`);
      if (!await waitForChallenge(page)) {
        await writeJson(join(itemDir, "meta.json"), { ...metaBase(), title: await page.title(), blocked: true });
        console.warn(`Challenge timed out: ${requestedUrl}`);
        return [];
      }
      console.log("Challenge cleared. Continuing capture.");
      await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
    }

    await page.setViewportSize(options.viewports[0]);
    await waitForVideos(page);
    await page.evaluate(() => scrollTo(0, 0));
    await page.mouse.move(0, 0);

    const initialAnimations = await page.evaluate(collectAnimations);
    const knownAnimations = new Set(initialAnimations.runtime.map((animation) => animation.identity));
    const animationSamples: TriggeredAnimation[] = initialAnimations.runtime.map((animation) => ({ ...animation, trigger: "load" }));
    const screenshotFiles: string[] = [];
    const primary = options.viewports[0]!;
    const primaryLabel = `${primary.width}x${primary.height}`;
    const primaryViewport = join(screensDir, `${primaryLabel}-viewport.png`);
    await page.screenshot({ path: primaryViewport });
    screenshotFiles.push(primaryViewport);

    const scrollStepsDir = join(rawDir, "scroll-steps");
    const scrollSteps = await captureScrollSteps(page, scrollStepsDir, knownAnimations, animationSamples);
    await page.mouse.move(0, 0);
    await waitForVisibleMedia(page);
    const primaryFull = join(screensDir, `${primaryLabel}-full.png`);
    const primaryTileDir = join(screensDir, `.full-page-${primaryLabel}`);
    const primaryCapture = await captureTilesForFullPage(page, primaryTileDir);
    await stitchPageTiles(primaryCapture.tiles, primaryFull, primaryCapture.documentHeight, primary.height);
    await rm(primaryTileDir, { recursive: true, force: true });
    screenshotFiles.push(primaryFull);

    for (const viewport of options.viewports.slice(1)) {
      await page.setViewportSize(viewport);
      await page.evaluate(() => scrollTo(0, 0));
      await page.mouse.move(0, 0);
      await waitForVideos(page);
      const label = `${viewport.width}x${viewport.height}`;
      const viewportPath = join(screensDir, `${label}-viewport.png`);
      await page.screenshot({ path: viewportPath });
      screenshotFiles.push(viewportPath);
      const fullPath = join(screensDir, `${label}-full.png`);
      const tileDir = join(screensDir, `.full-page-${label}`);
      const capture = await captureTilesForFullPage(page, tileDir);
      await stitchPageTiles(capture.tiles, fullPath, capture.documentHeight, viewport.height);
      await rm(tileDir, { recursive: true, force: true });
      screenshotFiles.push(fullPath);
    }

    const screenshotPalettes: Record<string, unknown> = {};
    for (const file of screenshotFiles) {
      screenshotPalettes[basename(file)] = await extractPaletteFromImages([file], 64);
    }
    await writeJson(join(screensDir, "palette.json"), screenshotPalettes);

    await page.setViewportSize(primary);
    await page.evaluate(() => scrollTo(0, 0));
    await probeHovers(page, knownAnimations, animationSamples);
    const interactions = options.ux === "deep"
      ? await probeInteractions(page, join(rawDir, "interactions"), knownAnimations, animationSamples)
      : [];
    const animationDetails = await page.evaluate(collectAnimations);
    for (const animation of animationDetails.runtime) {
      if (knownAnimations.has(animation.identity)) continue;
      knownAnimations.add(animation.identity);
      animationSamples.push({ ...animation, trigger: "unknown" });
    }
    const collapsedAnimations = collapseAnimations(animationSamples);
    const transitions = expandTransitionAll(animationDetails.transitions, collapsedAnimations);
    const animationsOutput = {
      runtime: collapsedAnimations,
      cssKeyframes: uniqueByJson(animationDetails.keyframes),
      transitions: uniqueByJson(transitions),
    };

    const samples = await page.evaluate(collectStyleSamples) as StyleSample[];
    const tokens = aggregateTokens(samples);
    const facts = await page.evaluate(collectPageFacts);
    for (const url of facts.mediaUrls) videoUrls.add(url);
    const client = await context.newCDPSession(page);
    const snapshot = await client.send("Page.captureSnapshot", { format: "mhtml" });
    await writeFile(join(rawDir, "page.mhtml"), snapshot.data, "utf8");
    await Promise.all(responseTasks);
    await downloadVideos(context, page, [...videoUrls], assetsDir, options, manifest, registry);

    const finalUrl = page.url();
    const title = await page.title();
    const detected = Object.entries(facts.flags).filter(([, value]) => value).map(([key]) => key);
    await Promise.all([
      writeJson(join(itemDir, "animations.json"), animationsOutput),
      writeJson(join(itemDir, "scroll-steps.json"), scrollSteps),
      ...(options.ux === "deep" ? [writeJson(join(itemDir, "interactions.json"), interactions)] : []),
      writeJson(join(itemDir, "tokens.json"), tokens),
      writeJson(join(itemDir, "motion-libs.json"), facts.motionLibraries),
      writeJson(join(itemDir, "shaders.json"), uniqueByJson(facts.shaders)),
      writeJson(join(itemDir, "assets.json"), {
        fonts: [...new Set(manifest.fonts)].sort(),
        saved: uniqueByJson(manifest.saved),
        skipped: uniqueByJson(manifest.skipped),
        duplicates: uniqueByJson(manifest.duplicates),
      }),
      writeJson(join(itemDir, "meta.json"), { ...metaBase(), finalUrl, title, flags: facts.flags, kind: "page" }),
      writeFile(join(itemDir, "card.md"), renderCard({
        id: itemSlug,
        title: title || urlSlug(finalUrl),
        source: finalUrl,
        capturedAt,
        detected,
        medium: "page",
        palette: paletteFromMeasurements(screenshotPalettes),
        type: typeFromTokens(tokens),
        motion: motionFromAnimations({ runtime: collapsedAnimations }),
        media: [
          { path: `raw/screens/${primaryLabel}-viewport.png`, kind: "screenshot", caption: `${primaryLabel} viewport` },
          { path: `raw/screens/${primaryLabel}-full.png`, kind: "full-page", caption: `${primaryLabel} full page` },
          { path: "raw/scroll.webm", kind: "video", caption: "Scripted scroll" },
        ],
      }), "utf8"),
      writeJson(join(itemDir, "relations-hints.json"), await buildRelationHints(itemDir, tokens, screenshotPalettes, animationsOutput, manifest)),
    ]);
    console.log(`Captured ${finalUrl} -> ${itemDir}`);
    return facts.links;
  } catch (error) {
    await writeJson(join(itemDir, "meta.json"), { ...metaBase(), error: errorMessage(error) });
    console.error(`Capture failed for ${requestedUrl}: ${errorMessage(error)}`);
    return [];
  } finally {
    await Promise.allSettled([...responseTasks]);
    await context?.close().catch(() => undefined);
    if (recording && saveRecording) {
      try {
        const videoPath = await recording.path();
        await copyFile(videoPath, join(rawDir, "scroll.webm"));
      } catch {
        // A browser that fails before video initialization has no recording.
      }
    }
    await rm(videoDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function captureCommand(args: string[]): Promise<number> {
  let parsed: ReturnType<typeof parseArgs>;
  try {
    parsed = parseArgs(args, await loadConfig());
  } catch (error) {
    console.error(errorMessage(error));
    return 1;
  }

  const toolVersions: Record<string, unknown> = {
    artDirector: "0.1.0",
    bun: await toolVersion("bun", ["--version"]),
    ffmpeg: await toolVersion("ffmpeg", ["-version"]),
    ffprobe: await toolVersion("ffprobe", ["-version"]),
  };
  const queue: Array<{ url: string; depth: number }> = [{ url: parsed.url, depth: 0 }];
  const seen = new Set<string>();
  const origin = new URL(parsed.url).origin;
  const registry: RunMediaRegistry = { urls: new Map(), hashes: new Map() };

  while (queue.length > 0 && seen.size < parsed.options.maxPages) {
    const current = queue.shift();
    if (!current || seen.has(current.url)) continue;
    seen.add(current.url);
    const links = await captureOne(current.url, parsed.options, toolVersions, registry);
    if (!parsed.options.crawl || current.depth >= parsed.options.depth) continue;
    for (const link of dedupeUrls(links)) {
      if (new URL(link).origin === origin && !seen.has(link) && !queue.some((entry) => entry.url === link)) {
        queue.push({ url: link, depth: current.depth + 1 });
      }
    }
  }

  console.log(`Capture complete: ${seen.size} page(s) processed.`);
  return 0;
}
