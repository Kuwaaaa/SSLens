import { DEFAULT_MARKER_BRUSH_SETTINGS, normalizeMarkerBrushSettings } from "./marker-brush";
import { drawFork } from "./marker-brush-fork";
import { drawInk } from "./marker-brush-ink";
import { prepareSkinRanges, prepareSkinRects, prepareSkinRectGroups, resolveMarkerSkin } from "./marker-skins";
let markerBrushSettings = DEFAULT_MARKER_BRUSH_SETTINGS;
export function setMarkerBrushSettings(value: unknown): void {
  markerBrushSettings = normalizeMarkerBrushSettings(value);
  refreshMarkerDecorations();
}
// CSS Custom Highlight API rendering. No DOM mutation.
// All Lens markers share a single `lumen-marker` highlight; one Range per lens.

import { LUMEN_THEMES, resolveMarkerPalette, type LumenThemeId, type MarkerStyleId } from "./theme";

const HIGHLIGHT_NAME = "lumen-marker";
const DRAFT_HIGHLIGHT_NAME = "lumen-draft-marker";
const ENTRY_HIGHLIGHT_NAME = "lumen-entry-marker";

const lensRanges = new Map<string, Range>();
let highlight: Highlight | null = null;
let draftHighlight: Highlight | null = null;
let entryHighlight: Highlight | null = null;
let markerOverlay: SVGSVGElement | null = null;
let markerThemeColor = "#00a5c9";
let markerBrushHighlight = "#e3fcaf";
let markerLetteringEnabled = false;
let markerLetteringActive = false;
let markerThemeId: LumenThemeId = "linusbio";
let markerStyleId: MarkerStyleId = "inherit";

function ensureHighlight(): Highlight {
  if (highlight) return highlight;
  if (typeof Highlight === "undefined" || typeof CSS === "undefined" || !CSS.highlights) {
    throw new Error("CSS Custom Highlight API not supported in this browser");
  }
  highlight = new Highlight();
  CSS.highlights.set(HIGHLIGHT_NAME, highlight);
  return highlight;
}

export function applyHighlight(lensId: string, range: Range): void {
  const h = ensureHighlight();
  const old = lensRanges.get(lensId);
  if (old) h.delete(old);
  lensRanges.set(lensId, range);
  h.add(range);
}

export function removeHighlight(lensId: string): void {
  if (!highlight) return;
  const r = lensRanges.get(lensId);
  if (r) {
    highlight.delete(r);
    lensRanges.delete(lensId);
  }
}

export function clearAllHighlights(): void {
  if (highlight) highlight.clear();
  lensRanges.clear();
  markerOverlay?.replaceChildren();
  clearDraftHighlight();
  highlightLensEntry(null);
}

export function getRangeForLens(lensId: string): Range | null {
  return lensRanges.get(lensId) ?? null;
}

export function applyDraftHighlight(range: Range): void {
  if (typeof Highlight === "undefined" || typeof CSS === "undefined" || !CSS.highlights) return;
  if (!draftHighlight) {
    draftHighlight = new Highlight();
    CSS.highlights.set(DRAFT_HIGHLIGHT_NAME, draftHighlight);
  }
  draftHighlight.clear();
  draftHighlight.add(range);
}

export function clearDraftHighlight(): void {
  draftHighlight?.clear();
}

export function highlightLensEntry(range: Range | null): void {
  entryHighlight?.clear();
  if (!range || typeof Highlight === "undefined" || typeof CSS === "undefined" || !CSS.highlights) return;
  if (!entryHighlight) {
    entryHighlight = new Highlight();
    entryHighlight.priority = 10;
    CSS.highlights.set(ENTRY_HIGHLIGHT_NAME, entryHighlight);
  }
  entryHighlight.add(range);
}

export function setMarkerStyle(style: MarkerStyleId): void {
  markerStyleId = style;
  markerLetteringEnabled = resolveMarkerPalette(markerThemeId, markerStyleId).renderMode === "lettering";
  markerLetteringActive = false;
  refreshMarkerDecorations();
}

export function setMarkerTheme(themeId: LumenThemeId): void {
  if (typeof document === "undefined") {
    markerThemeId = themeId;
    markerLetteringEnabled = resolveMarkerPalette(markerThemeId, markerStyleId).renderMode === "lettering";
    return;
  }
  const style = getMarkerStyleElement() ?? document.createElement("style");
  const theme = LUMEN_THEMES[themeId];
  markerThemeId = themeId;
  markerLetteringEnabled = resolveMarkerPalette(markerThemeId, markerStyleId).renderMode === "lettering";
  if (!style.id) {
    style.id = "lumen-marker-style";
    document.head.appendChild(style);
  }
  style.textContent = markerStyleText(theme.marker);
  markerThemeColor = theme.marker.primary;
  markerBrushHighlight = theme.marker.brushHighlight;
  refreshMarkerDecorations();
}

// Inject the global stylesheet that draws the fallback underline on highlights.
// Called once on content-script init.
export function injectMarkerStyles(themeId: LumenThemeId): void {
  setMarkerTheme(themeId);
}

export function setMarkerLetteringEnabled(enabled: boolean): void {
  markerStyleId = enabled ? "brush" : "underline";
  markerLetteringEnabled = enabled;
  markerLetteringActive = false;
  refreshMarkerDecorations();
}

function markerStyleText(marker: {
  primary: string;
  brushHighlight: string;
}): string {
  return `
    ::highlight(${HIGHLIGHT_NAME}) {
      color: ${markerLetteringActive ? "transparent" : "inherit"};
      background: transparent;
      text-decoration: none;
    }
    ::highlight(${DRAFT_HIGHLIGHT_NAME}), ::highlight(${ENTRY_HIGHLIGHT_NAME}) {
      background: color-mix(in srgb, ${marker.primary} 12%, transparent);
      text-decoration: underline dotted color-mix(in srgb, ${marker.primary} 55%, transparent);
      text-decoration-thickness: 1px;
      text-underline-offset: 3px;
    }
  `;
}

export function refreshMarkerDecorations(): void {
  if (typeof document === "undefined") return;
  if (!markerOverlay) {
    markerOverlay = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    markerOverlay.setAttribute("aria-hidden", "true");
    markerOverlay.dataset.lumenMarkerOverlay = "true";
    markerOverlay.style.position = "fixed";
    markerOverlay.style.inset = "0";
    markerOverlay.style.width = "100vw";
    markerOverlay.style.height = "100vh";
    markerOverlay.style.pointerEvents = "none";
    markerOverlay.style.zIndex = "2147483640";
    document.documentElement.appendChild(markerOverlay);
  }

  markerOverlay.setAttribute("viewBox", `0 0 ${window.innerWidth} ${window.innerHeight}`);
  // Blend the whole overlay with the host page. Blending a nested SVG alone
  // only sees its transparent parent surface and still paints over host glyphs.
  markerOverlay.style.mixBlendMode = markerLetteringEnabled && markerBrushSettings.variant === "fork"
    ? "multiply" : "normal";
  markerOverlay.replaceChildren();
  const skin = resolveMarkerSkin(markerLetteringEnabled, markerBrushSettings.variant, markerBrushSettings.redrawText);
  const ranges = Array.from(lensRanges.values());
  const visualRanges = skin.replacesText ? prepareSkinRanges(skin, ranges) : ranges;
  let brushIndex = 0;
  const letteringRowsByRange = skin.replacesText
    ? visualRanges.map((range) => letteringRowsForRange(range))
    : [];
  const useLettering = skin.replacesText
    && letteringRowsByRange.length > 0
    && letteringRowsByRange.every((rows): rows is LetteringRow[] => rows !== null);
  markerLetteringActive = useLettering;
  const style = getMarkerStyleElement();
  if (style) style.textContent = markerStyleText(LUMEN_THEMES[markerThemeId].marker);

  if (useLettering) {
    for (const rows of letteringRowsByRange) {
      for (const row of rows ?? []) appendLetteringRow(markerOverlay, row, brushIndex++);
    }
    return;
  }

  // Decoration and fallback coverage are prepared according to the selected skin.
  const rectGroups = ranges.map(range => Array.from(range.getClientRects()));
  if (markerLetteringEnabled && markerBrushSettings.variant === "fork") {
    for (const rects of prepareSkinRectGroups(skin, rectGroups)) {
      const first = rects[0]!;
      const owner = ranges.find(range => Array.from(range.getClientRects()).some(rect =>
        rect.top === first.top && rect.bottom === first.bottom && rect.left < first.right && first.left < rect.right));
      const parent = owner && (owner.startContainer.nodeType === 1
        ? owner.startContainer as Element : owner.startContainer.parentElement);
      const computed = parent ? getComputedStyle(parent) : null;
      const fontSize = parseFloat(computed?.fontSize ?? "16") || 16;
      const lineHeight = parseFloat(computed?.lineHeight ?? "") || fontSize * 1.4;
      drawFork(markerOverlay, rects.map(rect => ({ x: rect.left, y: rect.top, w: rect.width, h: rect.height })),
        { q: owner?.toString() ?? `${first.left}:${first.top}`, n: brushIndex++ + 1 },
        markerBrushSettings.fork, markerThemeColor, markerBrushHighlight, lineHeight);
    }
    return;
  }
  const rects = prepareSkinRects(skin, rectGroups.flat());
  for (const rect of rects) appendBrushRow(markerOverlay, rect, brushIndex++);
}

function getMarkerStyleElement(): (HTMLStyleElement & { textContent: string | null }) | null {
  if (typeof document === "undefined") return null;
  const getElementById = (document as Document & {
    getElementById?: (id: string) => HTMLElement | null;
  }).getElementById;
  return getElementById?.call(document, "lumen-marker-style") as HTMLStyleElement | null ?? null;
}

interface LetteringRow {
  rect: DOMRect;
  text: string;
  fontFamily: string;
  fontSize: string;
  fontWeight: string;
  direction: string;
}

interface TextRun {
  node: Text;
  start: number;
  end: number;
  fontFamily: string;
  fontSize: string;
  fontWeight: string;
  direction: string;
}

// Build lettering from the actual text nodes covered by a Range. A range can
// cross spans, emphasis, and inline links; we accept that only when all runs
// share the same computed text metrics. Otherwise the whole Lens falls back to
// the underline painter so the user never sees half-replaced content.
function letteringRowsForRange(range: Range): LetteringRow[] | null {
  if (typeof document.createRange !== "function") return null;
  const textNodes = textNodesForRange(range);
  if (!textNodes.length) return null;
  const runs: TextRun[] = [];
  let styleKey: string | null = null;
  for (const node of textNodes) {
    const start = node === range.startContainer ? range.startOffset : 0;
    const end = node === range.endContainer ? range.endOffset : node.data.length;
    if (end <= start) continue;
    const parent = node.parentElement;
    const computed = parent && typeof getComputedStyle === "function" ? getComputedStyle(parent) : null;
    const run = {
      node,
      start,
      end,
      fontFamily: computed?.fontFamily ?? "ui-rounded, 'Segoe Print', 'Bradley Hand', cursive",
      fontSize: computed?.fontSize ?? `${Math.max(12, typeof node.parentElement?.getBoundingClientRect === "function" ? node.parentElement.getBoundingClientRect().height : 16) * 0.86}px`,
      fontWeight: computed?.fontWeight ?? "500",
      direction: computed?.direction ?? "ltr",
    };
    const nextStyleKey = `${run.fontFamily}|${run.fontSize}|${run.fontWeight}|${run.direction}`;
    if (styleKey && styleKey !== nextStyleKey) return null;
    styleKey = nextStyleKey;
    runs.push(run);
  }
  if (!runs.length) return null;

  const rows: Array<LetteringRow & { styleKey: string }> = [];
  for (const run of runs) {
    const text = run.node.data;
    for (let offset = run.start; offset < run.end;) {
      const codePoint = text.codePointAt(offset);
      const charLength = codePoint === undefined ? 1 : String.fromCodePoint(codePoint).length;
      const nextOffset = Math.min(run.end, offset + charLength);
      const charRange = document.createRange();
      charRange.setStart(run.node, offset);
      charRange.setEnd(run.node, nextOffset);
      const rect = Array.from(charRange.getClientRects()).find((candidate) => candidate.width > 0 && candidate.height > 0);
      if (!rect) return null;
      const previous = rows[rows.length - 1];
      if (previous && previous.styleKey === styleKey && Math.abs(previous.rect.top - rect.top) < 1.5) {
        previous.text += text.slice(offset, nextOffset);
        previous.rect = unionRects(previous.rect, rect);
      } else {
        rows.push({ rect, text: text.slice(offset, nextOffset), styleKey: styleKey!, fontFamily: run.fontFamily, fontSize: run.fontSize, fontWeight: run.fontWeight, direction: run.direction });
      }
      offset = nextOffset;
    }
  }
  return rows.filter((row) => row.text.trim()).map(({ styleKey: _styleKey, ...row }) => row);
}

function textNodesForRange(range: Range): Text[] {
  const root = range.commonAncestorContainer;
  if (!root) return [];
  const nodes: Text[] = [];
  const visit = (node: Node): void => {
    if (node.nodeType === 3) {
      const text = node as Text;
      if (typeof range.intersectsNode !== "function") {
        nodes.push(text);
        return;
      }
      try {
        if (range.intersectsNode(text)) nodes.push(text);
      } catch {
        // A detached node can make intersectsNode throw. Treat the range as
        // unsupported so the caller can use the underline fallback.
      }
      return;
    }
    for (const child of Array.from(node.childNodes ?? [])) visit(child);
  };
  visit(root);
  return nodes;
}

function unionRects(first: DOMRect, second: DOMRect): DOMRect {
  const left = Math.min(first.left, second.left);
  const top = Math.min(first.top, second.top);
  const right = Math.max(first.right, second.right);
  const bottom = Math.max(first.bottom, second.bottom);
  return { left, top, right, bottom, width: right - left, height: bottom - top } as DOMRect;
}

function appendLetteringRow(root: SVGSVGElement, row: LetteringRow, index: number): void {
  if (markerBrushSettings.variant === "ink") {
    drawInk(root, row, index, markerBrushSettings.ink, markerThemeColor, markerBrushHighlight);
    return;
  }
  const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
  const rect = row.rect;
  text.textContent = row.text;
  text.setAttribute("x", rect.left.toFixed(1));
  text.setAttribute("y", (rect.bottom - Math.max(1, rect.height * 0.08)).toFixed(1));
  text.setAttribute("fill", markerThemeColor);
  text.setAttribute("font-family", `"Segoe Print", "Bradley Hand", "Comic Sans MS", ${row.fontFamily}`);
  text.setAttribute("font-size", row.fontSize);
  text.setAttribute("font-weight", row.fontWeight);
  text.setAttribute("direction", row.direction);
  text.setAttribute("textLength", Math.max(1, rect.width).toFixed(1));
  text.setAttribute("lengthAdjust", "spacingAndGlyphs");
  text.setAttribute("opacity", "1");
  text.setAttribute("paint-order", "stroke");
  text.setAttribute("stroke", markerThemeColor);
  text.setAttribute("stroke-width", seededRange(rect.left + index, 0.12, 0.42).toFixed(2));
  text.setAttribute("stroke-linecap", "round");
  root.appendChild(text);
}

function appendBrushRow(root: SVGSVGElement, rect: DOMRect, index: number): void {
  const seed = rect.left * 0.73 + rect.top * 1.17 + rect.width * 0.19 + index * 31;
  const left = rect.left - 2;
  const right = rect.right + 2;
  const y = rect.bottom + 3.2 + seededRange(seed, -0.8, 0.8);
  const mid = left + (right - left) * seededRange(seed + 2, 0.42, 0.58);
  const amplitude = Math.min(2.8, Math.max(1.2, rect.height * 0.12));

  // One continuous brush pass per visual line keeps cost tied to line count.
  appendSvgPath(
    root,
    `M ${left.toFixed(1)} ${y.toFixed(1)} `
      + `C ${(left + (mid - left) * 0.28).toFixed(1)} ${(y - amplitude * 0.9).toFixed(1)}, `
      + `${(left + (mid - left) * 0.72).toFixed(1)} ${(y + amplitude).toFixed(1)}, ${mid.toFixed(1)} ${y.toFixed(1)} `
      + `S ${(right - (right - mid) * 0.25).toFixed(1)} ${(y - amplitude * 0.8).toFixed(1)}, ${right.toFixed(1)} ${(y + seededRange(seed + 3, -0.6, 0.8)).toFixed(1)}`,
    markerThemeColor,
    seededRange(seed + 4, 2.2, 3.8),
    seededRange(seed + 5, 0.62, 0.86),
  );

  // A short dry highlight creates broken, energetic ink without a fill.
  const highlightStart = left + (right - left) * seededRange(seed + 6, 0.18, 0.42);
  const highlightEnd = Math.min(right - 4, highlightStart + Math.max(18, (right - left) * 0.24));
  appendSvgPath(
    root,
    `M ${highlightStart.toFixed(1)} ${(y - 0.5).toFixed(1)} `
      + `C ${(highlightStart + (highlightEnd - highlightStart) * 0.32).toFixed(1)} ${(y - 1.8).toFixed(1)}, `
      + `${(highlightStart + (highlightEnd - highlightStart) * 0.68).toFixed(1)} ${(y + 1.1).toFixed(1)}, ${highlightEnd.toFixed(1)} ${(y - 0.2).toFixed(1)}`,
    markerBrushHighlight,
    seededRange(seed + 7, 0.8, 1.35),
    seededRange(seed + 8, 0.38, 0.7),
  );

  // The lifted end is the main cue borrowed from the supplied brush reference.
  const flickStart = Math.max(left + 8, right - Math.min(22, Math.max(12, rect.width * 0.12)));
  appendSvgPath(
    root,
    `M ${flickStart.toFixed(1)} ${(y + 0.6).toFixed(1)} `
      + `C ${(flickStart + 4).toFixed(1)} ${(y + 2.2).toFixed(1)}, ${(right + 2).toFixed(1)} ${(y - 3.2).toFixed(1)}, ${(right + 7).toFixed(1)} ${(y - 5.2).toFixed(1)}`,
    markerThemeColor,
    seededRange(seed + 9, 1.1, 2.1),
    seededRange(seed + 10, 0.48, 0.72),
  );
}

function appendSvgPath(
  root: SVGSVGElement,
  d: string,
  color: string,
  width: number,
  opacity: number,
): void {
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", d);
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", color);
  path.setAttribute("stroke-width", String(width));
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  path.setAttribute("opacity", String(opacity));
  root.appendChild(path);
}

function seededRange(seed: number, minimum: number, maximum: number): number {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  const normalized = value - Math.floor(value);
  return minimum + normalized * (maximum - minimum);
}

// Find which lenses (if any) cover the given client-coord point. Used to
// detect clicks on highlights without mutating the DOM.
export function lensIdsAtPoint(x: number, y: number): string[] {
  type CaretPositionFn = (x: number, y: number) => { offsetNode: Node; offset: number } | null;
  const docAny = document as Document & {
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
    caretPositionFromPoint?: CaretPositionFn;
  };

  let pointRange: Range | null = null;
  if (docAny.caretRangeFromPoint) {
    pointRange = docAny.caretRangeFromPoint(x, y);
  } else if (docAny.caretPositionFromPoint) {
    const pos = docAny.caretPositionFromPoint(x, y);
    if (pos) {
      pointRange = document.createRange();
      pointRange.setStart(pos.offsetNode, pos.offset);
      pointRange.collapse(true);
    }
  }
  if (!pointRange) return [];

  const ids: string[] = [];
  for (const [id, r] of lensRanges) {
    if (rangeContainsPoint(r, pointRange)) ids.push(id);
  }
  return ids;
}

export function lensAtPoint(x: number, y: number): string | null {
  return lensIdsAtPoint(x, y)[0] ?? null;
}

function rangeContainsPoint(range: Range, point: Range): boolean {
  return (
    range.compareBoundaryPoints(Range.START_TO_START, point) <= 0 &&
    range.compareBoundaryPoints(Range.END_TO_END, point) >= 0
  );
}
