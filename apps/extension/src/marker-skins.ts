import type { MarkerBrushSettings } from "./marker-brush";

export interface MarkerSkin {
  /** Only replacement skins may hide the host text after successful measurement. */
  readonly replacesText: boolean;
  /** A skin can explicitly opt into layered strokes instead of a visual union. */
  readonly overlap: "merge" | "stack";
}

export const MARKER_SKINS = {
  underline: { replacesText: false, overlap: "merge" },
  lettering: { replacesText: true, overlap: "merge" },
  ink: { replacesText: true, overlap: "merge" },
  fork: { replacesText: false, overlap: "merge" },
} as const satisfies Record<string, MarkerSkin>;

export function resolveMarkerSkin(brushEnabled: boolean, variant: MarkerBrushSettings["variant"], redrawText = true): MarkerSkin {
  const skin = MARKER_SKINS[brushEnabled ? variant : "underline"];
  return skin.replacesText && !redrawText ? MARKER_SKINS.underline : skin;
}

/** Visual copies only: original Lens ranges remain available for interaction. */
export function prepareSkinRanges(skin: MarkerSkin, ranges: readonly Range[]): Range[] {
  if (skin.overlap === "stack" || ranges.length < 2) return [...ranges];
  const sorted = ranges.map(range => range.cloneRange())
    .sort((a, b) => a.compareBoundaryPoints(0, b));
  const merged: Range[] = [];
  for (const range of sorted) {
    const previous = merged[merged.length - 1];
    if (previous) {
      const end = previous.cloneRange();
      end.collapse(false);
      const start = range.cloneRange();
      start.collapse(true);
      // Merge intersections, not merely adjacent selections.
      if (start.compareBoundaryPoints(0, end) < 0) {
        if (range.compareBoundaryPoints(2, previous) > 0) {
          previous.setEnd(range.endContainer, range.endOffset);
        }
        continue;
      }
    }
    merged.push(range);
  }
  return merged;
}

/** Decoration skins merge horizontal coverage without filling gaps between lines. */
export function prepareSkinRects(skin: MarkerSkin, rects: readonly DOMRect[]): DOMRect[] {
  const visible = rects.filter(rect => rect.width >= 2 && rect.height >= 2);
  if (skin.overlap === "stack") return visible;
  const sorted = [...visible].sort((a, b) => a.top - b.top || a.bottom - b.bottom || a.left - b.left);
  const merged: DOMRect[] = [];
  for (const rect of sorted) {
    const previous = merged[merged.length - 1];
    if (previous && previous.top === rect.top
      && previous.bottom === rect.bottom && rect.left <= previous.right) {
      const left = Math.min(previous.left, rect.left);
      const right = Math.max(previous.right, rect.right);
      const top = Math.min(previous.top, rect.top);
      const bottom = Math.max(previous.bottom, rect.bottom);
      merged[merged.length - 1] = { left, right, top, bottom, width: right - left, height: bottom - top } as DOMRect;
    } else {
      merged.push(rect);
    }
  }
  return merged;
}

/** Preserve paragraph grouping for decorative skins with a start and a tail. */
export function prepareSkinRectGroups(skin: MarkerSkin, groups: readonly DOMRect[][]): DOMRect[][] {
  if (skin.overlap === "stack") return groups.map(group => prepareSkinRects(skin, group));
  const merged: DOMRect[][] = [];
  for (const group of groups) {
    let combined = prepareSkinRects(skin, group);
    for (let index = 0; index < merged.length;) {
      const intersects = combined.some(a => merged[index]!.some(b =>
        a.top === b.top && a.bottom === b.bottom && a.left < b.right && b.left < a.right));
      if (intersects) {
        combined = prepareSkinRects(skin, [...combined, ...merged.splice(index, 1)[0]!]);
        // The enlarged group can bridge groups already visited.
        index = 0;
      } else index++;
    }
    if (combined.length) merged.push(combined);
  }
  return merged;
}
