import { createHash } from "node:crypto";
import { basename, extname } from "node:path";
import { slugify } from "./url";

export const MAX_MEDIA_BYTES = 50 * 1024 * 1024;

export function isVideoResource(url: string, contentType = ""): boolean {
  return contentType.toLowerCase().startsWith("video/") || /\.(mp4|webm|mov|m4v)(?:[?#]|$)/i.test(url);
}

export function dedupeMediaUrls(urls: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of urls) {
    if (!/^https?:\/\//i.test(value)) continue;
    const normalized = normalizeMediaUrl(value);
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(normalized);
  }
  return result;
}

export function normalizeMediaUrl(value: string): string {
  const parsed = new URL(value);
  parsed.hash = "";
  parsed.searchParams.sort();
  return parsed.toString();
}

export function safeAssetName(url: string, fallbackExtension: string): string {
  const parsed = new URL(url);
  let pathname = parsed.pathname;
  try { pathname = decodeURIComponent(pathname); } catch { /* Keep the encoded path if it is malformed. */ }
  const originalExtension = extname(pathname).slice(0, 10);
  const extension = originalExtension || fallbackExtension;
  const name = slugify(basename(pathname, originalExtension)).slice(0, 50) || "asset";
  const hash = createHash("sha1").update(url).digest("hex").slice(0, 10);
  return `${name}-${hash}${extension}`;
}

export function safeDownloadName(suggested: string): string {
  const extension = extname(suggested).slice(0, 12);
  const stem = slugify(basename(suggested, extension)).slice(0, 80) || "download";
  return `${stem}${extension.toLowerCase()}`;
}

export function isDownloadNavigation(url: string, contentType = "", disposition = ""): boolean {
  return /attachment/i.test(disposition)
    || contentType.toLowerCase().includes("application/pdf")
    || /\.pdf(?:[?#]|$)/i.test(url);
}

export function downloadName(url: string, disposition = ""): string {
  const utf8 = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const plain = disposition.match(/filename="?([^";]+)"?/i)?.[1];
  let suggested = utf8 ?? plain;
  if (suggested) {
    try { suggested = decodeURIComponent(suggested); } catch { /* Keep malformed header value. */ }
  } else {
    const path = new URL(url).pathname;
    try { suggested = decodeURIComponent(basename(path)); } catch { suggested = basename(path); }
  }
  return safeDownloadName(suggested || "download");
}

export function cookieHeader(cookies: Array<{ name: string; value: string }>): string {
  return cookies.map(({ name, value }) => `${name}=${value}`).join("; ");
}
