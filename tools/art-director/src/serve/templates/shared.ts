import type { LibraryCard } from "../library";

export function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
}

export function mediaUrl(item: LibraryCard, path: string): string {
  return `/media/${[item.libraryPath, path].join("/").split("/").map(encodeURIComponent).join("/")}`;
}

export function header(breadcrumb = ""): string {
  return `<header class="site-header"><a class="wordmark" href="/">art-director</a>${breadcrumb ? `<nav class="breadcrumb" aria-label="Breadcrumb">${breadcrumb}</nav>` : ""}<label class="search-wrap"><span class="sr-only">Search references</span><input id="search" type="search" placeholder="Search library" autocomplete="off"></label><button class="icon-button" id="theme-toggle" type="button" aria-label="Toggle color theme" title="Toggle color theme"><span aria-hidden="true">&#9680;</span></button></header>`;
}

function paletteStrip(item: LibraryCard): string {
  if (!item.data.palette?.length) return "";
  return `<span class="palette-strip" aria-label="Palette">${item.data.palette.map((color) => `<i style="--color:${escapeHtml(color.hex)};--coverage:${Math.max(1, color.coverage ?? 1)}"></i>`).join("")}</span>`;
}

export function tile(item: LibraryCard, system = false): string {
  const image = item.data.media?.find((media) => ["screenshot", "contact-sheet", "image", "scroll-step"].includes(media.kind));
  const video = item.data.media?.find((media) => media.kind === "video" && /\.(mp4|webm)$/i.test(media.path));
  const href = system ? `/system/${encodeURIComponent(item.libraryPath.split("/").at(-1)!)}` : `/item/${encodeURIComponent(item.data.category ?? item.libraryPath.split("/")[0]! )}/${encodeURIComponent(item.data.id)}`;
  const medium = item.data.medium ?? (video ? "video" : "image");
  const tags = item.data.tags ?? [];
  const reviewBadge = `<span class="review-badge review-${item.reviewStatus}">${item.reviewStatus === "approved" ? "通过" : item.reviewStatus === "revise" ? "需修改" : item.reviewStatus === "rejected" ? "拒绝" : "未审核"}</span>`;
  return `<article class="tile${system ? " system-tile" : ""}" data-title="${escapeHtml(item.data.title.toLowerCase())}" data-summary="${escapeHtml(item.summary.toLowerCase())}" data-tags="${escapeHtml(tags.join(" ").toLowerCase())}" data-category="${escapeHtml(item.data.category ?? "system")}" data-medium="${escapeHtml(medium)}"><a href="${href}"><span class="tile-media">${image ? `<img src="${mediaUrl(item, image.path)}" alt="${escapeHtml(image.caption ?? item.data.title)}" loading="lazy">` : "<span class=media-empty>No preview</span>"}${video ? `<video data-src="${mediaUrl(item, video.path)}" muted loop playsinline preload="none" aria-hidden="true"></video>` : ""}${paletteStrip(item)}</span><span class="tile-copy"><strong>${escapeHtml(item.data.title)}</strong><span>${escapeHtml(item.summary)}</span><small>${escapeHtml(item.data.category ?? "system")}</small></span></a>${reviewBadge}</article>`;
}

export function layout(content: string, options: { title?: string; breadcrumb?: string } = {}): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(options.title ? `${options.title} - art-director` : "art-director")}</title><link rel="stylesheet" href="/assets/style.css"><script src="/assets/app.js" defer></script></head><body>${header(options.breadcrumb)}${content}</body></html>`;
}

