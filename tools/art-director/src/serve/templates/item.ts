import { marked } from "marked";
import type { LibraryCard, LibraryState } from "../library";
import type { MotionEntry } from "../../lib/frontmatter";
import { escapeHtml, layout, mediaUrl } from "./shared";

function curvePath(easing: string): string {
  const keywords: Record<string, string> = { linear: "0,0,1,1", ease: ".25,.1,.25,1", "ease-in": ".42,0,1,1", "ease-out": "0,0,.58,1", "ease-in-out": ".42,0,.58,1" };
  const values = easing.match(/cubic-bezier\(([^)]+)\)/)?.[1] ?? keywords[easing] ?? keywords.linear!;
  const [x1, y1, x2, y2] = values.split(",").map(Number);
  return `M8 88 C ${8 + 80 * x1!} ${88 - 80 * y1!}, ${8 + 80 * x2!} ${88 - 80 * y2!}, 88 8`;
}

function mediaStage(item: LibraryCard): string {
  const media = item.data.media ?? [];
  const primary = item.data.medium === "page"
    ? media.find((entry) => entry.kind === "screenshot") ?? media.find((entry) => ["image", "contact-sheet"].includes(entry.kind))
    : media.find((entry) => entry.kind === "video" && /\.(mp4|webm)$/i.test(entry.path)) ?? media.find((entry) => ["screenshot", "image", "contact-sheet"].includes(entry.kind));
  const contact = media.find((entry) => entry.kind === "contact-sheet" && entry !== primary);
  const steps = media.filter((entry) => entry.kind === "scroll-step");
  const full = media.find((entry) => entry.kind === "full-page");
  const render = (entry: typeof primary, className = "primary-media") => !entry ? "" : /\.(mp4|webm)$/i.test(entry.path)
    ? `<video class="${className}" src="${mediaUrl(item, entry.path)}" controls muted loop playsinline aria-label="${escapeHtml(entry.caption ?? item.data.title)}"></video>`
    : `<img class="${className}" src="${mediaUrl(item, entry.path)}" alt="${escapeHtml(entry.caption ?? item.data.title)}">`;
  return `<div class="media-stage">${render(primary)}${render(contact, "contact-sheet")}${steps.length ? `<div class="filmstrip" aria-label="Scroll steps">${steps.map((entry, index) => `<figure><img src="${mediaUrl(item, entry.path)}" alt="${escapeHtml(entry.caption ?? `Step ${index}`)}" loading="lazy"><figcaption>${String(index).padStart(2, "0")}</figcaption></figure>`).join("")}</div>` : ""}${full ? `<details class="full-page"><summary>Show full page</summary><img src="${mediaUrl(item, full.path)}" alt="${escapeHtml(full.caption ?? "Full page")}" loading="lazy"></details>` : ""}</div>`;
}

function motionRow(entry: MotionEntry): string {
  const duration = typeof entry.duration === "number" ? entry.duration : Number.parseFloat(entry.duration) * (String(entry.duration).includes("s") ? 1000 : 1);
  return `<article class="motion-entry" title="${escapeHtml((entry.selectors ?? []).join("; "))}"><svg viewBox="0 0 96 96" role="img" aria-label="${escapeHtml(entry.easing)} curve"><path class="curve-grid" d="M8 28H88M8 48H88M8 68H88M28 8V88M48 8V88M68 8V88"/><path class="linear" d="M8 88L88 8"/><path class="curve" d="${curvePath(entry.easing)}"/></svg><div><strong>${escapeHtml(entry.name)}${entry.count ? ` <span class="motion-count">x${entry.count}</span>` : ""}</strong><code>${escapeHtml(entry.duration)}ms / ${escapeHtml(entry.easing)}</code>${entry.examples?.length ? `<span>${escapeHtml(entry.examples.join(" 路 "))}</span>` : ""}${entry.trigger ? `<span>${escapeHtml(entry.trigger)}</span>` : ""}<div class="motion-demo"><i></i></div><button class="play-motion" data-duration="${Number.isFinite(duration) ? duration : 300}" data-easing="${escapeHtml(entry.easing)}" type="button" aria-label="Play motion">&#9654;</button></div></article>`;
}

function dataPanel(item: LibraryCard, state: LibraryState): string {
  const data = item.data;
  const sections: string[] = [];
  if (data.palette?.length) sections.push(`<section><h2>Palette</h2><div class="swatches">${data.palette.map((entry) => `<button class="swatch" data-copy="${escapeHtml(entry.hex)}" type="button"><i style="background:${escapeHtml(entry.hex)}"></i><code>${escapeHtml(entry.hex)}</code>${entry.coverage !== undefined ? `<span>${Math.round(entry.coverage * 100)}%</span>` : ""}<em>copy</em></button>`).join("")}</div></section>`);
  if (data.type?.length) {
    const fontUrls = data.fonts ?? [];
    const fontRules = fontUrls.map((url, index) => `@font-face{font-family:'ad-font-${index}';src:url('${escapeHtml(url.startsWith("raw/") ? mediaUrl(item, url) : url)}') format('woff2');font-display:swap}`).join("");
    sections.push(`<section>${fontRules ? `<style>${fontRules}</style>` : ""}<h2>Type</h2>${data.type.map((entry, index) => `<div class="type-specimen"><b style="font-family:${fontRules ? `'ad-font-${index % Math.max(1, fontUrls.length)}',` : ""}${escapeHtml(entry.stack ?? entry.family)}, sans-serif">Aa Qq 0123</b><code>${escapeHtml(entry.family)} / ${escapeHtml(entry.weight ?? "-")} / ${escapeHtml(entry.size ?? "-")}</code>${entry.stack && entry.stack !== entry.family ? `<span class="type-stack">${escapeHtml(entry.stack)}</span>` : !fontRules ? `<span>Falls back to the system UI font when unavailable.</span>` : ""}</div>`).join("")}</section>`);
  }
  if (data.motion?.length) sections.push(`<section><h2>Motion</h2>${data.motion.map(motionRow).join("")}</section>`);
  if (data.tags?.length) sections.push(`<section><h2>Tags</h2><div class="tag-cloud">${data.tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join("")}</div></section>`);
  if (data.source || data.captured) sections.push(`<section><h2>Provenance</h2>${data.source ? `<a href="${escapeHtml(data.source)}" target="_blank" rel="noreferrer">${escapeHtml(data.source)}</a>` : ""}${data.captured ? `<code>${escapeHtml(data.captured)}</code>` : ""}</section>`);
  const related = (data.related ?? []).map((id) => state.items.find((candidate) => candidate.data.id === id)).filter((entry): entry is LibraryCard => Boolean(entry));
  if (related.length) sections.push(`<section><h2>Related Items</h2><div class="related">${related.map((entry) => `<a href="/item/${encodeURIComponent(entry.data.category ?? "uncategorized")}/${encodeURIComponent(entry.data.id)}"><span>${escapeHtml(entry.data.title)}</span></a>`).join("")}</div></section>`);
  return `<aside class="data-panel">${sections.join("")}</aside>`;
}

export function itemPage(item: LibraryCard, state: LibraryState): string {
  const versions = [item, ...item.variants];
  const tabs = versions.length > 1 ? `<div class="variant-tabs" role="tablist">${versions.map((version, index) => `<button role="tab" aria-selected="${index === 0}" data-variant="${index}" type="button">${escapeHtml(index === 0 ? "Overview" : version.libraryPath.split("/").at(-1))}</button>`).join("")}</div>` : "";
  const panels = versions.map((version, index) => `<div class="item-layout variant-panel" data-variant-panel="${index}"${index ? " hidden" : ""}>${mediaStage(version)}${dataPanel(version, state)}</div>`).join("");
  const renderedMarkdown = marked.parse(item.body.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_match, alt, path) => `![${alt}](${mediaUrl(item, path)})`));
  const body = `<main class="item-page"><div class="item-title"><p>${escapeHtml(item.data.category ?? "element")}</p><h1>${escapeHtml(item.data.title)}</h1><span class="review-badge review-${item.reviewStatus}">${item.reviewStatus === "approved" ? "通过" : item.reviewStatus === "revise" ? "需修改" : item.reviewStatus === "rejected" ? "拒绝" : "未审核"}</span></div>${tabs}${panels}<article class="markdown-body">${renderedMarkdown}</article></main>`;
  const category = encodeURIComponent(item.data.category ?? "element");
  return layout(body, { title: item.data.title, breadcrumb: `<a href="/">library</a><span>/</span><a href="/?category=${category}">${escapeHtml(item.data.category ?? "element")}</a><span>/</span><span>${escapeHtml(item.data.id)}</span>` });
}



