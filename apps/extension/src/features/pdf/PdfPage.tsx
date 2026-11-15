import { usePageInteraction } from "../../shared/usePageInteraction";
import { useEffect, useRef, useState } from "react";
import { TextLayer, type PDFDocumentProxy, type PDFPageProxy, type RenderTask } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { Lens } from "@lumen/schema";
import type { PageSize } from "./page-window";
import { PdfSurface, type PdfPageHandle } from "./surface";

interface Props {
  pdf: PDFDocumentProxy;
  pageIndex: number;
  scale: number;
  rotation: number;
  surface: PdfSurface;
  lenses: Lens[];
  activeId: string | null;
  onOpen: (lens: Lens) => void;
  onChange: () => void;
  initialSize?: PageSize;
  onSize: (index: number, size: PageSize) => void;
}

export function PdfPage({ pdf, pageIndex, scale, rotation, surface, lenses, activeId, onOpen, onChange, initialSize, onSize }: Props) {
  const interaction = usePageInteraction();
  const root = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), text = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false), [ready, setReady] = useState(false);
  const [size, setSize] = useState(initialSize ?? { width: 612, height: 792 });
  const [error, setError] = useState<string | null>(null);
  const [hasText, setHasText] = useState(true);
  useEffect(() => {
    if (!root.current) return;
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: "900px 0px" });
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!near || !root.current || !canvas.current || !text.current) { setReady(false); return; }
    let page: PDFPageProxy | null = null;
    let cancelled = false, render: RenderTask | null = null, layer: TextLayer | null = null, handle: PdfPageHandle | null = null;
    const element = root.current, canvasElement = canvas.current, textElement = text.current;
    setReady(false); setError(null);
    void (async () => {
      page = await pdf.getPage(pageIndex + 1);
      if (cancelled) { page.cleanup(); return; }
      const viewport = page.getViewport({ scale, rotation: (page.rotate + rotation) % 360 });
      const base = page.getViewport({ scale: 1 });
      setSize({ width: base.width, height: base.height });
      onSize(pageIndex, { width: base.width, height: base.height });
      element.style.setProperty("--scale-factor", String(scale));
      element.style.setProperty("--total-scale-factor", String(scale * page.userUnit));
      element.style.setProperty("--scale-round-x", "1px");
      element.style.setProperty("--scale-round-y", "1px");
      // Bound the backing canvas even for unusually large page sizes.
      const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(8_000_000 / (viewport.width * viewport.height)));
      canvasElement.width = Math.ceil(viewport.width * dpr);
      canvasElement.height = Math.ceil(viewport.height * dpr);
      render = page.render({ canvas: canvasElement, viewport, transform: dpr === 1 ? undefined : [dpr, 0, 0, dpr, 0, 0] });
      void render.promise.catch(() => {});
      const content = await page.getTextContent();
      if (cancelled) return;
      textElement.replaceChildren();
      layer = new TextLayer({ textContentSource: content, container: textElement, viewport });
      await Promise.all([render.promise, layer.render()]);
      if (cancelled) return;
      setHasText(layer.textContentItemsStr.some(value => value.trim().length > 0));
      handle = { element, textLayer: textElement, viewport };
      surface.register(pageIndex, handle);
      setReady(true); onChange();
    })().catch(err => { if (!cancelled) { setError(err instanceof Error ? err.message : String(err)); onChange(); } });
    return () => {
      cancelled = true; render?.cancel(); layer?.cancel();
      if (handle) surface.unregister(pageIndex, handle);
      textElement.replaceChildren();
      // Do not reuse a canvas while an asynchronously cancelled render is settling.
      if (render) void render.promise.catch(() => {}).finally(() => { if (!canvasElement.isConnected) { canvasElement.width = 0; canvasElement.height = 0; page?.cleanup(); } });
      onChange();
    };
  }, [pdf, pageIndex, scale, rotation, near, surface, onChange, onSize]);

  return <div className="pdf-page" id={`pdf-page-${pageIndex}`} ref={root} style={{ width: (rotation % 180 ? size.height : size.width) * scale, height: (rotation % 180 ? size.width : size.height) * scale }} onClick={event => {
    if (!interaction.accepts(event) || !window.getSelection()?.isCollapsed || !text.current) return;
    const origin = text.current.getBoundingClientRect();
    const x = event.clientX - origin.left, y = event.clientY - origin.top;
    const lens = lenses.find(lens => surface.getRects(lens.anchor).some(rect => x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height));
    if (lens) { event.preventDefault(); event.stopPropagation(); onOpen(lens); }
  }}>
    {near && <><canvas key={`${scale}-${rotation}`} ref={canvas} aria-label={`PDF page ${pageIndex + 1}`} /><div key={`text-${scale}-${rotation}`} ref={text} className="textLayer" /></>}
    {!ready && <div className="pdf-page-status" role="status">{error ? `Page ${pageIndex + 1}: ${error}` : `Page ${pageIndex + 1}`}</div>}
    {ready && !hasText && <div className="pdf-page-note">No selectable text on this page. Hold the region shortcut and drag to leave a Lens.</div>}
    {ready && <div className="pdf-markers">{lenses.map(lens => surface.getRects(lens.anchor).map((rect, index) =>
      <button key={`${lens.id}-${index}`} type="button" className={`pdf-marker${activeId === lens.id ? " active" : ""}`}
        aria-label={`Open Lens: ${lens.anchor.quote.exact.slice(0, 80)}`} title={lens.anchor.quote.exact}
        style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
        onPointerDown={event => { if (interaction.accepts(event)) event.preventDefault(); }} onClick={event => { if (interaction.accepts(event, true)) { event.preventDefault(); event.stopPropagation(); onOpen(lens); } }} />
    ))}</div>}
  </div>;
}
