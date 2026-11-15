import { usePageInteraction } from "../../shared/usePageInteraction";
import { useEffect, useRef, useState } from "react";
import type { ImageAnnotation, ImageIdentity, Lens, ReactionKind, ReadingMode } from "@lumen/schema";
import { createLens } from "../../shared/api-proxy";
import { LensPanel } from "../components/LensPanel";
import { refsFromBody, shouldShowInMode } from "../lens-model";
import { AnnotationArtwork } from "./AnnotationArtwork";
import { ImageAnnotationEditor } from "./ImageAnnotationEditor";
import { captureImageIdentity, imageGeometry, intersectsViewport, resolveImageIdentity } from "./image-target";
import { usePageImages } from "./usePageImages";
import { useLocale } from "../../shared/i18n";

interface Props {
  lenses: Lens[];
  token: string;
  roomId: string;
  canonical: string;
  readingMode: ReadingMode;
  layoutTick: number;
  disabled?: boolean;
  onCreated: (lens: Lens) => unknown;
  onAuthRejected: () => void | Promise<void>;
  onEditing: (editing: boolean) => void;
  onReact: (id: string, kind: ReactionKind) => void | Promise<void>;
  onReport: (id: string) => void | Promise<void>;
  onOpenLens: (id: string) => void;
}

export function ImageAnnotationSurface({ lenses, token, roomId, canonical, readingMode, layoutTick, disabled, onCreated, onAuthRejected, onEditing, onReact, onReport, onOpenLens }: Props) {
  const { t } = useLocale();
  const interaction = usePageInteraction();
  const images = usePageImages();
  const [hovered, setHovered] = useState<HTMLImageElement | null>(null);
  const [activeImage, setActiveImage] = useState<HTMLImageElement | "missing" | null>(null);
  const [enabled, setEnabled] = useState<Set<string>>(new Set());
  const [editor, setEditor] = useState<ImageIdentity | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const entryRef = useRef<HTMLButtonElement | null>(null);
  const visible = lenses.filter((lens) => (!lens.roomId || lens.roomId === roomId) && lens.anchor.kind === "image-annotation" && lens.imageAnnotation && shouldShowInMode(lens, readingMode)).sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
  const groups = new Map<HTMLImageElement, Lens[]>();
  const missing: Lens[] = [];
  for (const lens of visible) {
    const image = lens.anchor.image && resolveImageIdentity(lens.anchor.image, images);
    if (!image) { missing.push(lens); continue; }
    groups.set(image, [...(groups.get(image) ?? []), lens]);
  }
  // layoutTick intentionally reprojects every rect after nested scrolling.
  void layoutTick;
  useEffect(() => {
    let hideTimer: ReturnType<typeof setTimeout> | undefined;
    const cancelHide = () => { clearTimeout(hideTimer); hideTimer = undefined; };
    const hover = (event: PointerEvent) => {
      const target = event.target;
      const overEntry = event.composedPath().some((node) => node instanceof Element && node.hasAttribute("data-image-entry"));
      if (target instanceof HTMLImageElement) { cancelHide(); setHovered(target); }
      else if (overEntry) cancelHide();
      else if (target instanceof Element && !target.closest("#lumen-root")) {
        cancelHide();
        // Bridge the gap between the image and its outside entry without adding
        // an invisible hit area that would block the surrounding webpage.
        hideTimer = setTimeout(() => setHovered(null), 400);
      }
    };
    document.addEventListener("pointerover", hover);
    return () => { cancelHide(); document.removeEventListener("pointerover", hover); };
  }, []);
  useEffect(() => {
    onEditing(!!editor);
    return () => onEditing(false);
  }, [editor, onEditing]);
  useEffect(() => {
    if (!activeImage || editor) return;
    panelRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const close = (event: MouseEvent) => {
      const path = event.composedPath();
      if (panelRef.current && !path.includes(panelRef.current) && !path.some((node) => node instanceof Element && node.hasAttribute("data-image-entry"))) setActiveImage(null);
    };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); event.stopImmediatePropagation(); setActiveImage(null); entryRef.current?.focus(); } };
    document.addEventListener("mousedown", close, true);
    document.addEventListener("keydown", key, true);
    return () => { document.removeEventListener("mousedown", close, true); document.removeEventListener("keydown", key, true); };
  }, [activeImage, editor]);

  async function publish(annotation: ImageAnnotation, body: string, anonymous: boolean) {
    if (!editor) return;
    try {
      const lens = await createLens({ roomId, url: canonical, pageTitle: document.title, type: "quick", body, tags: [], refs: refsFromBody(body), anonymous, anchor: { kind: "image-annotation", image: editor, quote: { exact: editor.alt || "Image annotation" } }, imageAnnotation: annotation }, token);
      onCreated(lens); setEditor(null);
      // Even the author's newly published layer stays off until explicitly enabled.
    } catch (err) {
      if (err instanceof Error && err.message.includes("createLens 401")) await onAuthRejected();
      throw err;
    }
  }
  const activeLenses = activeImage === "missing" ? missing : activeImage ? groups.get(activeImage) ?? [] : [];
  const activeGeometry = activeImage instanceof HTMLImageElement ? imageGeometry(activeImage) : null;
  const panelLeft = Math.max(8, Math.min(window.innerWidth - Math.min(380, window.innerWidth - 16) - 8, activeGeometry?.clip.left ?? 16));
  const panelTop = Math.max(8, Math.min(window.innerHeight - 280, activeGeometry ? activeGeometry.clip.top + 40 : 64));
  return <>
    {!disabled && images.map((image, index) => {
      const geometry = imageGeometry(image);
      if (!geometry || !intersectsViewport(geometry.clip, window.innerWidth, window.innerHeight)) return null;
      const imageLenses = groups.get(image) ?? [];
      const shown = imageLenses.filter((lens) => enabled.has(lens.id));
      const { clip, image: full } = geometry;
      const imageRight = clip.left + clip.width;
      const entryLeft = imageRight + 8 + 28 <= window.innerWidth ? imageRight + 8 : Math.max(8, clip.left - 36);
      const entryTop = Math.max(8, Math.min(window.innerHeight - 36, clip.top - 2));
      const entryVisible = !!imageLenses.length || image === hovered || image === activeImage;
      return <div key={index}>
        {shown.length > 0 && <div className="image-annotation-clip" style={{ position: "fixed", left: clip.left, top: clip.top, width: clip.width, height: clip.height }}><svg aria-hidden="true" viewBox={`0 0 1000 ${1000 * image.naturalHeight / image.naturalWidth}`} preserveAspectRatio="none" style={{ position: "absolute", left: full.left - clip.left, top: full.top - clip.top, width: full.width, height: full.height }}>{shown.map((lens) => <AnnotationArtwork key={lens.id} objects={lens.imageAnnotation!.objects} ratio={image.naturalWidth / image.naturalHeight} />)}</svg></div>}
        {interaction.isActive && <button type="button" data-image-entry="" className={`image-lens-entry ${entryVisible ? "is-visible" : ""}`} style={{ left: entryLeft, top: entryTop, pointerEvents: entryVisible && interaction.pointerEnabled ? "auto" : "none" }} aria-label={imageLenses.length ? t("image.openLens", { count: imageLenses.length }) : t("image.createLens")} title={imageLenses.length ? t("image.imageLens") : t("image.annotateImage")} aria-expanded={image === activeImage} onClick={(event) => { if (!interaction.accepts(event, true)) return; event.preventDefault(); event.stopPropagation(); entryRef.current = event.currentTarget; setActiveImage(image === activeImage ? null : image); }}>
          <LensGlyph />
        </button>}
      </div>;
    })}
    {!disabled && interaction.isActive && missing.length > 0 && <button type="button" className="image-lens-missing" style={{ pointerEvents: interaction.pointerEnabled ? "auto" : "none" }} onClick={event => { if (interaction.accepts(event, true)) { event.preventDefault(); event.stopPropagation(); setActiveImage("missing"); } }}>{t("image.unplaced", { count: missing.length })}</button>}
    {!disabled && activeImage && !editor && <div ref={panelRef} className="image-lens-panel" role="dialog" aria-label={t("image.messages")} style={{ left: panelLeft, top: panelTop }}>
      <header><div><span className="image-annotation-eyebrow">LUMEN / IMAGE</span><strong>{t("image.peopleLeftMark")}</strong><small>{t(activeLenses.length === 1 ? "image.lensCountOne" : "image.lensCountMany", { count: activeLenses.length })}</small></div><button className="image-annotation-dismiss" type="button" aria-label={t("image.closeLens")} onClick={() => { setActiveImage(null); entryRef.current?.focus(); }}>{t("common.close")}</button></header>
      <p className="image-lens-hint">{activeImage === "missing" ? t("image.missingOriginal") : t("image.chooseAnnotations")}</p>
      <div className="image-lens-list">{activeLenses.map((lens) => <section key={lens.id} className={`image-lens-row ${enabled.has(lens.id) ? "is-enabled" : ""}`}>
        <label className="image-layer-toggle"><input type="checkbox" checked={enabled.has(lens.id)} disabled={activeImage === "missing"} onChange={(event) => { const checked = event.target.checked; setEnabled((current) => { const next = new Set(current); if (checked) next.add(lens.id); else next.delete(lens.id); return next; }); }} /><span className="image-toggle-track" aria-hidden="true" /><span>{t("image.showAnnotation")}</span></label>
        <LensPanel lens={lens} depth={0} stackLabel={t("image.imageLens")} hasAnchor={activeImage !== "missing"} knownLenses={lenses} currentRoomId={roomId} onReact={onReact} onReport={onReport} onLensClick={onOpenLens} onJumpToAnchor={() => { if (activeImage instanceof HTMLImageElement) activeImage.scrollIntoView({ block: "center", behavior: "smooth" }); }} />
      </section>)}{!activeLenses.length && <p className="image-lens-hint">{t("image.noLens")}</p>}</div>
      {activeImage instanceof HTMLImageElement && <button type="button" className="image-lens-create" disabled={!images.includes(activeImage)} onClick={() => { setEditor(captureImageIdentity(activeImage, images)); }}>{t("image.createLens")}<span className="image-action-arrow" aria-hidden="true">{"\u2197"}</span></button>}
    </div>}
    {editor && <ImageAnnotationEditor image={editor} anchorRect={activeGeometry?.clip} onCancel={() => setEditor(null)} onPublish={publish} />}
  </>;
}
function LensGlyph() { return <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3 21 12 12 21 3 12Z" fill="currentColor" fillOpacity=".12" stroke="currentColor" strokeWidth="1.5" /><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>; }
