import { createHash } from "node:crypto";

const TRACKING_PARAMS = new Set([
  "fbclid",
  "gclid",
  "dclid",
  "msclkid",
  "mc_cid",
  "mc_eid",
  "igshid",
]);

export function normalizeUrl(input: string): string {
  const url = new URL(input);
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (key.toLowerCase().startsWith("utm_") || TRACKING_PARAMS.has(key.toLowerCase())) {
      url.searchParams.delete(key);
    }
  }
  url.searchParams.sort();
  if (url.pathname !== "/") url.pathname = url.pathname.replace(/\/+$/, "");
  return url.toString();
}

export function dedupeUrls(inputs: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const input of inputs) {
    try {
      const normalized = normalizeUrl(input);
      if (!seen.has(normalized)) {
        seen.add(normalized);
        result.push(normalized);
      }
    } catch {
      // Invalid links are ignored during crawl discovery.
    }
  }
  return result;
}

export function slugify(value: string): string {
  const slug = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return slug || "untitled";
}

export function urlSlug(input: string): string {
  const url = new URL(input);
  const pathPart = url.pathname === "/" ? "home" : slugify(url.pathname);
  if (!url.search) return pathPart;
  const hash = createHash("sha1").update(url.search).digest("hex").slice(0, 8);
  return `${pathPart}-${hash}`;
}

export function sourceSlug(input: string): string {
  try {
    const url = new URL(input);
    return slugify(`${url.hostname}-${url.pathname}`);
  } catch {
    const base = input.replace(/\\/g, "/").split("/").pop() ?? input;
    return slugify(base.replace(/\.[^.]+$/, ""));
  }
}

export function siteKey(input: string): string {
  const hostname = new URL(input).hostname.toLowerCase().replace(/^www\./, "");
  const parts = hostname.split(".").filter(Boolean);
  const compoundSuffixes = new Set(["co.uk", "com.au", "co.jp", "com.br", "com.cn"]);
  const suffix = parts.slice(-2).join(".");
  const key = compoundSuffixes.has(suffix) ? parts.at(-3) : parts.at(-2);
  return slugify(key ?? parts[0] ?? "site");
}

export function globalSlug(source: string, slug: string): string {
  try {
    const prefix = siteKey(source);
    return slug === prefix || slug.startsWith(`${prefix}-`) ? slug : `${prefix}-${slug}`;
  } catch {
    return slugify(slug);
  }
}
