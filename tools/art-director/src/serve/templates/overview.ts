import type { LibraryState } from "../library";
import { escapeHtml, layout, tile } from "./shared";

export function overviewPage(state: LibraryState): string {
  const categories = [...new Set(state.items.map((item) => item.data.category).filter(Boolean) as string[])].sort();
  const tags = new Map<string, number>();
  for (const item of state.items) for (const tag of item.data.tags ?? []) tags.set(tag, (tags.get(tag) ?? 0) + 1);
  const topTags = [...tags].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 30);
  const rail = `<aside class="rail"><section><h2>Categories</h2><button class="filter-link active" data-category-filter="all">All <span>${state.items.length}</span></button>${categories.map((category) => `<button class="filter-link" data-category-filter="${escapeHtml(category)}">${escapeHtml(category)} <span>${state.items.filter((item) => item.data.category === category).length}</span></button>`).join("")}</section><section><h2>Medium</h2><div class="segmented" role="group" aria-label="Medium filter">${["all", "page", "video", "image"].map((medium) => `<button class="${medium === "all" ? "active" : ""}" data-medium-filter="${medium}">${medium}</button>`).join("")}</div></section>${topTags.length ? `<section><h2>Tags</h2><div class="tag-cloud">${topTags.map(([tag, count]) => `<button class="tag" data-tag-filter="${escapeHtml(tag)}">${escapeHtml(tag)} <span>${count}</span></button>`).join("")}</div></section>` : ""}${state.reviews.length ? `<section><h2>Reviews</h2>${state.reviews.map((file) => `<a class="review-link" href="/reviews/${encodeURIComponent(file)}">${escapeHtml(file.replace(/\.md$/, ""))}</a>`).join("")}</section>` : ""}</aside>`;
  const main = `<main class="overview"><section class="collection"><div class="section-heading"><h1>Systems</h1><span>${state.systems.length}</span></div><div class="grid systems-grid">${state.systems.map((item) => tile(item, true)).join("") || "<p class=empty>No system cards yet.</p>"}</div></section><section class="collection"><div class="section-heading"><h1>Elements</h1><span id="result-count">${state.items.length}</span></div><div class="grid" id="item-grid">${state.items.map((item) => tile(item)).join("")}</div></section></main>`;
  return layout(`<div class="shell">${rail}${main}</div>`);
}
