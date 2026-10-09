import { marked } from "marked";
import type { LibraryCard, LibraryState } from "../library";
import { escapeHtml, layout, tile } from "./shared";

export function systemPage(system: LibraryCard, state: LibraryState): string {
  const elements = (system.data.related ?? []).map((id) => state.items.find((item) => item.data.id === id)).filter((item): item is LibraryCard => Boolean(item));
  const markdown = system.body.replace(/^#\s+.+\r?\n+/, "").replace(/^## Summary\r?\n+[\s\S]*?(?=^##\s)/m, "");
  const body = `<main class="system-page"><header class="system-title"><p>System</p><h1>${escapeHtml(system.data.title)}</h1><span>${escapeHtml(system.summary)}</span></header><article class="markdown-body system-body">${marked.parse(markdown)}</article>${elements.length ? `<section class="collection"><div class="section-heading"><h2>Element Items</h2><span>${elements.length}</span></div><div class="grid">${elements.map((item) => tile(item)).join("")}</div></section>` : ""}</main>`;
  return layout(body, { title: system.data.title, breadcrumb: `<a href="/">library</a><span>/</span><span>systems</span><span>/</span><span>${escapeHtml(system.data.id)}</span>` });
}
