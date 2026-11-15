import type { RegionRect } from "@lumen/schema";

export function dragRect(start: { x: number; y: number }, end: { x: number; y: number }, bounds: RegionRect): RegionRect {
  const clampX = (n: number) => Math.max(bounds.x, Math.min(bounds.x + bounds.width, n));
  const clampY = (n: number) => Math.max(bounds.y, Math.min(bounds.y + bounds.height, n));
  const x1 = clampX(start.x), x2 = clampX(end.x), y1 = clampY(start.y), y2 = clampY(end.y);
  return { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
}
export function toFraction(rect: RegionRect, bounds: RegionRect): RegionRect {
  return { x: (rect.x - bounds.x) / bounds.width, y: (rect.y - bounds.y) / bounds.height, width: rect.width / bounds.width, height: rect.height / bounds.height };
}
export function fromFraction(rect: RegionRect, bounds: RegionRect): RegionRect {
  return { x: bounds.x + rect.x * bounds.width, y: bounds.y + rect.y * bounds.height, width: rect.width * bounds.width, height: rect.height * bounds.height };
}
