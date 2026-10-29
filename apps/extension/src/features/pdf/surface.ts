import type { LensAnchor } from "@lumen/schema";
import type { AnchorGeometry } from "../../content/surface/geometry";
import { rectIntersectsViewport } from "../../content/surface/viewport";
import { makePdfAnchor, normalizePageText, pdfToViewport, resolvePageQuote, viewportToPdf, type ViewportTransform } from "./anchors";

export interface PdfPageHandle {
  element: HTMLElement;
  textLayer: HTMLElement;
  viewport: ViewportTransform;
}
export type PdfAnchorState = "pending" | "resolved" | "unresolved";
export interface PdfSelection {
  anchor: LensAnchor;
  text: string;
  pageText: string;
  rect: DOMRect;
}

function pageText(root: Node) {
  const nodes: Text[] = [], offsets: number[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let raw = "";
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.nodeType === Node.TEXT_NODE) {
      nodes.push(node as Text); offsets.push(raw.length); raw += (node as Text).data;
    } else if ((node as Element).tagName === "BR") {
      // PDF.js hasEOL becomes a BR, which Range.toString omits. Include a
      // deterministic separator rather than joining adjacent lines into words.
      raw += "\n";
    }
  }
  return { nodes, offsets, raw, normalized: normalizePageText(raw) };
}
function rangeForOffsets(nodes: Text[], offsets: number[], start: number, end: number): Range | null {
  const range = document.createRange();
  let started = false;
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i], at = offsets[i], next = at + node.length;
    if (!started && start >= at && start < next) { range.setStart(node, start - at); started = true; }
    if (started && end > at && end <= next) { range.setEnd(node, end - at); return range; }
  }
  return null;
}

/** Owns transient page DOM, not account, transport, room state or persistence. */
export class PdfSurface {
  private pages = new Map<number, PdfPageHandle>();
  private texts = new WeakMap<PdfPageHandle, ReturnType<typeof pageText>>();
  private textFor(handle: PdfPageHandle) {
    let value = this.texts.get(handle);
    if (!value) { value = pageText(handle.textLayer); this.texts.set(handle, value); }
    return value;
  }
  register(pageIndex: number, handle: PdfPageHandle) { this.pages.set(pageIndex, handle); this.textFor(handle); }
  unregister(pageIndex: number, handle: PdfPageHandle) { if (this.pages.get(pageIndex) === handle) this.pages.delete(pageIndex); }

  getPage(pageIndex: number) { return this.pages.get(pageIndex); }
  pageAt(x: number, y: number) {
    for (const [pageIndex, page] of this.pages) {
      const bounds = page.element.getBoundingClientRect();
      if (x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom) return { pageIndex, page, bounds };
    }
    return null;
  }

  captureSelection(selection: Selection | null): PdfSelection | null {
    if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return null;
    const range = selection.getRangeAt(0);
    for (const [pageIndex, page] of this.pages) {
      if (!page.textLayer.contains(range.startContainer) || !page.textLayer.contains(range.endContainer)) continue;
      const { raw, normalized } = this.textFor(page);
      const prefix = document.createRange();
      prefix.selectNodeContents(page.textLayer);
      prefix.setEnd(range.startContainer, range.startOffset);
      const rawStart = pageText(prefix.cloneContents()).raw.length;
      prefix.setEnd(range.endContainer, range.endOffset);
      const rawEnd = pageText(prefix.cloneContents()).raw.length;
      const start = normalized.ends.findIndex(end => end > rawStart);
      let end = normalized.starts.findIndex(at => at >= rawEnd);
      if (end < 0) end = normalized.text.length;
      if (start < 0 || end <= start) return null;
      // Trim the selected normalized quote without losing its offset mapping.
      const selected = normalized.text.slice(start, end);
      const trimmedStart = start + selected.length - selected.trimStart().length;
      const trimmedEnd = end - (selected.length - selected.trimEnd().length);
      const text = normalized.text.slice(trimmedStart, trimmedEnd);
      if (text.length < 3 || text.length > 4096 || text.includes("\uFFFD") || !raw) return null;
      const origin = page.textLayer.getBoundingClientRect();
      const rects = Array.from(range.getClientRects()).filter(r => r.width > 0 && r.height > 0 && r.width <= origin.width + 1 && r.height <= origin.height + 1)
        .map(r => viewportToPdf({ x: r.left - origin.left, y: r.top - origin.top, width: r.width, height: r.height }, page.viewport));
      if (!rects.length || rects.length > 256) return null;
      return { text, pageText: normalized.text, rect: range.getBoundingClientRect(), anchor: makePdfAnchor(pageIndex, normalized.text, trimmedStart, trimmedEnd, rects) };
    }
    return null; // Cross-page selections are intentionally not supported.
  }

  restore(anchor: LensAnchor): PdfAnchorState {
    if (!anchor.pdf) return "unresolved";
    const page = this.pages.get(anchor.pdf.pageIndex);
    if (!page) return "pending";
    return resolvePageQuote(this.textFor(page).normalized.text, anchor).status;
  }

  /** Rebuild geometry from verified text; do not mark arbitrary repeated quotes. */
  getRects(anchor: LensAnchor) {
    if (!anchor.pdf) return [];
    const page = this.pages.get(anchor.pdf.pageIndex);
    if (!page) return [];
    const { nodes, offsets, normalized } = this.textFor(page);
    const match = resolvePageQuote(normalized.text, anchor);
    if (match.status !== "resolved") return [];
    const range = rangeForOffsets(nodes, offsets, normalized.starts[match.start], normalized.ends[match.end - 1]);
    const origin = page.textLayer.getBoundingClientRect();
    const measured = range ? Array.from(range.getClientRects()).filter(r => r.width > 0 && r.height > 0) : [];
    if (measured.length) return measured.map(r => ({ x: r.left - origin.left, y: r.top - origin.top, width: r.width, height: r.height }));
    return anchor.pdf.rects.map(r => pdfToViewport(r, page.viewport));
  }
  geometry(anchor: LensAnchor): AnchorGeometry {
    return {
      getRect: () => {
        if (!anchor.pdf) return null;
        const page = this.pages.get(anchor.pdf.pageIndex);
        const rect = this.getRects(anchor)[0];
        if (!page || !rect) return null;
        const origin = page.textLayer.getBoundingClientRect();
        return new DOMRect(origin.left + rect.x, origin.top + rect.y, rect.width, rect.height);
      },
      isVisible: () => {
        if (!anchor.pdf) return false;
        const page = this.pages.get(anchor.pdf.pageIndex);
        if (!page) return false;
        const origin = page.textLayer.getBoundingClientRect();
        return this.getRects(anchor).some(rect => rectIntersectsViewport({ top: origin.top + rect.y, bottom: origin.top + rect.y + rect.height, left: origin.left + rect.x, right: origin.left + rect.x + rect.width }, window.innerWidth, window.innerHeight));
      },
    };
  }
}
