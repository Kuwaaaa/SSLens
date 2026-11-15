/** Region geometry contains no screenshot, OCR output or document bytes. */
export interface RegionRect { x: number; y: number; width: number; height: number }
export type RegionAnchor =
  | { version: 1; coordinateSpace: "pdf-user-space"; target: { kind: "pdf-page"; pageIndex: number }; rect: RegionRect }
  | { version: 1; coordinateSpace: "page-pixels"; target: { kind: "web-page" }; rect: RegionRect }
  | { version: 1; coordinateSpace: "element-fraction"; target: { kind: "web-element"; selector: string; tag: string; text?: string; mediaKey?: string }; rect: RegionRect };

export function validateRegionAnchor(value: unknown): RegionAnchor | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (v.version !== 1 || !v.target || typeof v.target !== "object" || !v.rect || typeof v.rect !== "object") return null;
  const t = v.target as Record<string, unknown>, r = v.rect as Record<string, unknown>;
  if (![r.x, r.y, r.width, r.height].every(n => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= 1_000_000)) return null;
  const rect = { x: r.x as number, y: r.y as number, width: r.width as number, height: r.height as number };
  if (rect.width <= 0 || rect.height <= 0) return null;
  if (v.coordinateSpace === "pdf-user-space" && t.kind === "pdf-page" && Number.isSafeInteger(t.pageIndex) && (t.pageIndex as number) >= 0) {
    return { version: 1, coordinateSpace: "pdf-user-space", target: { kind: "pdf-page", pageIndex: t.pageIndex as number }, rect };
  }
  if (v.coordinateSpace === "page-pixels" && t.kind === "web-page" && rect.x >= 0 && rect.y >= 0) {
    return { version: 1, coordinateSpace: "page-pixels", target: { kind: "web-page" }, rect };
  }
  if (v.coordinateSpace !== "element-fraction" || t.kind !== "web-element" || typeof t.selector !== "string" || !t.selector.trim() || t.selector.length > 2048 || typeof t.tag !== "string" || !/^[a-z][a-z0-9-]{0,63}$/.test(t.tag)) return null;
  if (t.text !== undefined && (typeof t.text !== "string" || t.text.length > 120)) return null;
  if (t.mediaKey !== undefined && (typeof t.mediaKey !== "string" || !/^[0-9a-f]{8}:[0-9]+$/.test(t.mediaKey) || t.mediaKey.length > 32)) return null;
  if (rect.x < 0 || rect.y < 0 || rect.x + rect.width > 1.000001 || rect.y + rect.height > 1.000001) return null;
  return { version: 1, coordinateSpace: "element-fraction", target: { kind: "web-element", selector: t.selector, tag: t.tag, ...(t.text ? { text: t.text as string } : {}), ...(t.mediaKey ? { mediaKey: t.mediaKey as string } : {}) }, rect };
}
