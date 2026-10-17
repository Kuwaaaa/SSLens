import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Lens } from "@lumen/schema";
import type { PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import { PdfPage } from "./PdfPage";
import type { PdfSurface } from "./surface";
import { PAGE_GAP, PRELOAD_PAGES, pageOffsets, pageWindow, type PageSize } from "./page-window";

export interface PdfPagesHandle { jump(pageIndex: number): void }
interface Props {
  pdf: PDFDocumentProxy; scale: number; rotation: number; surface: PdfSurface;
  lensesByPage: ReadonlyMap<number, Lens[]>; activeId: string | null;
  onOpen(lens: Lens): void; onChange(): void; onSelect(): void;
}
const EMPTY: Lens[] = [];
/** Mount only a viewport window; unvisited page sizes are estimates, not eager page fetches. */
export const PdfPages = forwardRef<PdfPagesHandle, Props>(function PdfPages(props, ref) {
  const { pdf, scale, rotation } = props;
  const root = useRef<HTMLElement>(null);
  const [sizes, setSizes] = useState<Map<number, PageSize>>(() => new Map());
  const [view, setView] = useState({ top: 0, height: window.innerHeight });
  const offsets = useMemo(() => pageOffsets(pdf.numPages, sizes, scale, rotation), [pdf, sizes, scale, rotation]);
  const updateView = useCallback(() => {
    if (root.current) setView({ top: -root.current.getBoundingClientRect().top, height: window.innerHeight });
  }, []);
  useLayoutEffect(updateView, [offsets, updateView]);
  useEffect(() => {
    let frame = 0;
    const changed = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(updateView); };
    window.addEventListener("scroll", changed, { passive: true }); window.addEventListener("resize", changed);
    const observer = new ResizeObserver(changed); if (root.current) observer.observe(root.current);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); window.removeEventListener("scroll", changed); window.removeEventListener("resize", changed); };
  }, [updateView]);
  const scrollToPage = useCallback((index: number) => {
    if (!root.current) return;
    window.scrollTo({ top: window.scrollY + root.current.getBoundingClientRect().top + offsets[index] - 70, behavior: "instant" });
    updateView();
  }, [offsets, updateView]);
  const pendingJump = useRef<number | null>(null);
  useImperativeHandle(ref, () => ({ jump(index) {
    if (!Number.isInteger(index) || index < 0 || index >= pdf.numPages) return;
    pendingJump.current = index; scrollToPage(index);
  } }), [pdf, scrollToPage]);
  const measure = useCallback((index: number, size: PageSize) => {
    setSizes(current => {
      const old = current.get(index);
      if (old?.width === size.width && old.height === size.height) return current;
      return new Map(current).set(index, size);
    });
  }, []);
  useLayoutEffect(() => {
    const index = pendingJump.current;
    if (index !== null && sizes.has(index)) { pendingJump.current = null; scrollToPage(index); }
  }, [sizes, scrollToPage]);
  const { start, end } = pageWindow(offsets, view.top, view.height, PRELOAD_PAGES);
  const indexes = Array.from({ length: end - start }, (_, index) => start + index);
  return <main className="pdf-pages" ref={root} onPointerUp={props.onSelect} onKeyUp={event => { if (event.key === "Shift") props.onSelect(); }}>
    <div className="pdf-page-spacer" aria-hidden="true" style={{ height: offsets[start] }} />
    {indexes.map(index => <div key={index} style={{ paddingBottom: PAGE_GAP }}>
      <PdfPage pdf={pdf} pageIndex={index} scale={scale} rotation={rotation} surface={props.surface}
        initialSize={sizes.get(index)} onSize={measure} lenses={props.lensesByPage.get(index) ?? EMPTY}
        activeId={props.activeId} onOpen={props.onOpen} onChange={props.onChange} />
    </div>)}
    <div className="pdf-page-spacer" aria-hidden="true" style={{ height: offsets[pdf.numPages] - offsets[end] }} />
  </main>;
});
