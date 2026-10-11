import type { LensAnchor, PdfPageAnchor } from "@lumen/schema";

export interface NormalizedText {
  text: string;
  /** Raw UTF-16 interval for each normalized character. */
  starts: number[];
  ends: number[];
}

/** v1: collapse Unicode whitespace and trim; do not rewrite glyphs or words. */
export function normalizePageText(raw: string): NormalizedText {
  let text = "";
  const starts: number[] = [], ends: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    if (/\s/u.test(raw[i])) {
      const start = i;
      while (i + 1 < raw.length && /\s/u.test(raw[i + 1])) i++;
      if (text && i + 1 < raw.length) { text += " "; starts.push(start); ends.push(i + 1); }
    } else { text += raw[i]; starts.push(i); ends.push(i + 1); }
  }
  return { text, starts, ends };
}

export type TextMatch = { status: "resolved"; start: number; end: number } | { status: "unresolved" };
export function resolvePageQuote(text: string, anchor: LensAnchor): TextMatch {
  const position = anchor.pdf?.textPosition;
  const { exact, prefix, suffix } = anchor.quote;
  if (!exact) return { status: "unresolved" };
  if (position && text.slice(position.start, position.end) === exact) return { status: "resolved", ...position };
  const matches: number[] = [];
  for (let at = text.indexOf(exact); at >= 0; at = text.indexOf(exact, at + 1)) {
    if (prefix && !text.slice(0, at).endsWith(prefix)) continue;
    if (suffix && !text.slice(at + exact.length).startsWith(suffix)) continue;
    matches.push(at);
    if (matches.length > 1) return { status: "unresolved" };
  }
  return matches.length === 1 ? { status: "resolved", start: matches[0], end: matches[0] + exact.length } : { status: "unresolved" };
}

export interface ViewportTransform {
  convertToPdfPoint(x: number, y: number): number[];
  convertToViewportPoint(x: number, y: number): number[];
}
export interface Rect { x: number; y: number; width: number; height: number }

export function transformRect(rect: Rect, transform: (x: number, y: number) => number[]): Rect {
  const points = [[rect.x, rect.y], [rect.x + rect.width, rect.y], [rect.x, rect.y + rect.height], [rect.x + rect.width, rect.y + rect.height]].map(([x, y]) => transform(x, y));
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}
export function pdfToViewport(rect: Rect, viewport: ViewportTransform): Rect {
  return transformRect(rect, (x, y) => viewport.convertToViewportPoint(x, y));
}
export function viewportToPdf(rect: Rect, viewport: ViewportTransform): Rect {
  return transformRect(rect, (x, y) => viewport.convertToPdfPoint(x, y));
}
export function makePdfAnchor(pageIndex: number, text: string, start: number, end: number, rects: PdfPageAnchor["rects"]): LensAnchor {
  return {
    kind: "pdf-document",
    quote: { exact: text.slice(start, end), prefix: text.slice(Math.max(0, start - 64), start), suffix: text.slice(end, end + 64) },
    pdf: { version: 1, normalizationVersion: 1, coordinateSpace: "pdf-user-space", pageIndex, textPosition: { start, end }, rects },
  };
}
