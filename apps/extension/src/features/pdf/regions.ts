import type { RegionAdapter } from "../region-lens/adapter";
import type { PdfSurface } from "./surface";
import { pdfToViewport, viewportToPdf } from "./anchors";

export function pdfRegionAdapter(surface: PdfSurface, jump: (pageIndex: number) => void): RegionAdapter {
  return {
    pick(x, y) {
      const hit = surface.pageAt(x, y);
      if (!hit) return null;
      const { pageIndex, page, bounds } = hit;
      return { bounds, capture(rect) {
        if (surface.getPage(pageIndex) !== page) return null;
        const current = page.element.getBoundingClientRect();
        if (current.x !== bounds.x || current.y !== bounds.y || current.width !== bounds.width || current.height !== bounds.height) return null;
        return { version: 1, coordinateSpace: "pdf-user-space", target: { kind: "pdf-page", pageIndex }, rect: viewportToPdf({ x: rect.x - bounds.x, y: rect.y - bounds.y, width: rect.width, height: rect.height }, page.viewport) };
      } };
    },
    resolve(anchor) {
      if (anchor.target.kind !== "pdf-page" || anchor.coordinateSpace !== "pdf-user-space") return null;
      const page = surface.getPage(anchor.target.pageIndex);
      if (!page) return null;
      const rect = pdfToViewport(anchor.rect, page.viewport), origin = page.element.getBoundingClientRect();
      return new DOMRect(origin.x + rect.x, origin.y + rect.y, rect.width, rect.height);
    },
    jump(anchor) { if (anchor.target.kind === "pdf-page") jump(anchor.target.pageIndex); },
  };
}
