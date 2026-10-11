// CSS Custom Highlight API rendering. No DOM mutation.
// All Lens markers share a single `lumen-marker` highlight; one Range per lens.

import { LUMEN_THEMES, type LumenThemeId } from "./theme";

const HIGHLIGHT_NAME = "lumen-marker";
const DRAFT_HIGHLIGHT_NAME = "lumen-draft-marker";
const ENTRY_HIGHLIGHT_NAME = "lumen-entry-marker";

const lensRanges = new Map<string, Range>();
let highlight: Highlight | null = null;
let draftHighlight: Highlight | null = null;
let entryHighlight: Highlight | null = null;
let markerOverlay: SVGSVGElement | null = null;
let markerThemeColor = "#00a5c9";
let markerThemeColors = ["#00a5c9", "#06c493", "#4361ee", "#2eb5cf"];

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

// --- Cluster heat highlights (amber gets denser as more Lens overlap) ---

const CLUSTER_HEAT_LEVELS = [2, 3, 4] as const;
type ClusterHeatLevel = (typeof CLUSTER_HEAT_LEVELS)[number];

const clusterHeatRanges = new Map<string, { range: Range; level: ClusterHeatLevel }>();
const clusterHeatHighlights = new Map<ClusterHeatLevel, Highlight>();

function heatLevelForDepth(depth: number): ClusterHeatLevel {
  if (depth >= 4) return 4;
  if (depth >= 3) return 3;
  return 2;
}

function clusterHeatName(level: ClusterHeatLevel): string {
  return `lumen-cluster-${level}`;
}

function ensureClusterHeatHighlight(level: ClusterHeatLevel): Highlight {
  const existing = clusterHeatHighlights.get(level);
  if (existing) return existing;
  if (typeof Highlight === "undefined" || typeof CSS === "undefined" || !CSS.highlights) {
    throw new Error("CSS Custom Highlight API not supported");
  }
  const highlight = new Highlight();
  clusterHeatHighlights.set(level, highlight);
  CSS.highlights.set(clusterHeatName(level), highlight);
  return highlight;
}

export function applyClusterHighlight(key: string, range: Range, depth: number): void {
  const level = heatLevelForDepth(depth);
  const h = ensureClusterHeatHighlight(level);
  const old = clusterHeatRanges.get(key);
  if (old) ensureClusterHeatHighlight(old.level).delete(old.range);
  clusterHeatRanges.set(key, { range, level });
  h.add(range);
}

export function clearAllClusterHighlights(): void {
  for (const h of clusterHeatHighlights.values()) h.clear();
  clusterHeatRanges.clear();
}

export function setMarkerTheme(themeId: LumenThemeId): void {
  const style = document.getElementById("lumen-marker-style") ?? document.createElement("style");
  const theme = LUMEN_THEMES[themeId];
  if (!style.id) {
    style.id = "lumen-marker-style";
    document.head.appendChild(style);
  }
  style.textContent = markerStyleText(theme.marker);
  markerThemeColor = theme.marker.primary;
  markerThemeColors = [theme.marker.primary, theme.marker.cluster2, theme.marker.cluster3, theme.marker.cluster4];
  refreshMarkerDecorations();
}

// Inject the global stylesheet that draws the fallback underline on highlights.
// Called once on content-script init.
export function injectMarkerStyles(themeId: LumenThemeId): void {
  setMarkerTheme(themeId);
}

function markerStyleText(marker: {
  primary: string;
  cluster2: string;
  cluster3: string;
  cluster4: string;
}): string {
  return `
    ::highlight(${HIGHLIGHT_NAME}) {
      text-decoration: none;
    }
    ::highlight(${DRAFT_HIGHLIGHT_NAME}), ::highlight(${ENTRY_HIGHLIGHT_NAME}) {
      background: color-mix(in srgb, ${marker.primary} 12%, transparent);
      text-decoration: underline dotted color-mix(in srgb, ${marker.primary} 55%, transparent);
      text-decoration-thickness: 1px;
      text-underline-offset: 3px;
    }
    ::highlight(${clusterHeatName(2)}) {
      text-decoration: none;
    }
    ::highlight(${clusterHeatName(3)}) {
      text-decoration: none;
    }
    ::highlight(${clusterHeatName(4)}) {
      text-decoration: none;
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
  markerOverlay.replaceChildren();
  const decoratedRects = new Set<string>();
  let triangleIndex = 0;
  for (const range of lensRanges.values()) {
    for (const rect of Array.from(range.getClientRects())) {
      if (rect.width < 2 || rect.height < 2) continue;
      // Deduplicate decorations only; each Lens keeps its own interactive Range.
      const rectKey = `${rect.left}:${rect.top}:${rect.right}:${rect.bottom}`;
      if (decoratedRects.has(rectKey)) continue;
      decoratedRects.add(rectKey);
      const y = Math.round(rect.bottom + 4) + 0.5;
      const left = Math.round(rect.left - 3) + 0.5;
      const right = Math.round(rect.right + 3) - 0.5;
      appendSvgLine(markerOverlay, left, rect.top, left, rect.bottom, markerThemeColor, 0.5);
      appendSvgLine(markerOverlay, right, rect.top, right, rect.bottom, markerThemeColor, 0.5);

      let x = left + 18;
      while (x < right - 8) {
        const triangleSeed = rect.left + rect.top + triangleIndex * 17;
        appendSvgTriangle(
          markerOverlay,
          x,
          y + seededRange(triangleSeed + 5, -2, 2),
          markerThemeColors[triangleIndex++ % markerThemeColors.length],
          seededRange(triangleSeed + 11, 0, 360),
        );
        x += 40 + seededRange(rect.left + rect.top + triangleIndex * 17, -8, 8);
      }
    }
  }
}

function appendSvgLine(
  root: SVGSVGElement,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  opacity: number,
): void {
  const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
  line.setAttribute("x1", String(x1));
  line.setAttribute("y1", String(y1));
  line.setAttribute("x2", String(x2));
  line.setAttribute("y2", String(y2));
  line.setAttribute("stroke", color);
  line.setAttribute("stroke-width", "1.5");
  line.setAttribute("stroke-linecap", "square");
  line.setAttribute("opacity", String(opacity));
  root.appendChild(line);
}

function appendSvgTriangle(
  root: SVGSVGElement,
  x: number,
  y: number,
  color: string,
  rotation: number,
): void {
  const polygon = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
  polygon.setAttribute("points", `${x},${y - 5} ${x - 4},${y + 1} ${x + 4},${y + 1}`);
  polygon.setAttribute("fill", "none");
  polygon.setAttribute("stroke", color);
  polygon.setAttribute("stroke-width", "1.2");
  polygon.setAttribute("opacity", "0.78");
  polygon.setAttribute("transform", `rotate(${rotation} ${x} ${y - 2})`);
  root.appendChild(polygon);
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
