export const PAGE_GAP = 24;
export interface PageSize { width: number; height: number }
export function pageOffsets(count: number, sizes: ReadonlyMap<number, PageSize>, scale: number, rotation: number): number[] {
  const offsets = [0];
  for (let index = 0; index < count; index++) {
    const size = sizes.get(index) ?? { width: 612, height: 792 };
    offsets.push(offsets[index] + (rotation % 180 ? size.width : size.height) * scale + PAGE_GAP);
  }
  return offsets;
}
function pageAt(offsets: number[], position: number): number {
  let lo = 0, hi = offsets.length - 2;
  while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (offsets[mid] <= position) lo = mid; else hi = mid - 1; }
  return lo;
}
export function pageWindow(offsets: number[], top: number, height: number, overscan = 900) {
  const start = pageAt(offsets, Math.max(0, top - overscan));
  const end = Math.min(offsets.length - 1, pageAt(offsets, Math.max(0, top + height + overscan)) + 1);
  return { start, end };
}
