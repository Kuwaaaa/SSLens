import { usePageInteraction } from "../../shared/usePageInteraction";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Lens, LensAnchor, ReactionKind, ReadingMode, RegionAnchor, RegionRect } from "@lumen/schema";
import { Composer } from "../../content/components/Composer";
import { LensCard } from "../../content/components/LensCard";
import { shouldShowInMode } from "../../content/lens-model";
import { useLensReferenceLookup } from "../lens-authoring/useLensReferenceLookup";
import type { RegisterDraftFlush } from "../lens-authoring/useComposerController";
import type { KeptItem } from "../../shared/kept-store";
import type { RegionAdapter, RegionTarget } from "./adapter";
import { dragRect } from "./geometry";

type PublishInput = { type: "quick"; body: string; tags: string[]; anonymous: boolean };
interface Props {
  adapter: RegionAdapter; lenses: Lens[]; roomId: string; token: string | null;
  authorHandle?: string | null; readingMode: ReadingMode; draftScope: string;
  disabled?: boolean; layoutTick?: number; keptItems?: KeptItem[];
  openRequest?: { lensId: string };
  registerDraftFlush?: RegisterDraftFlush;
  publish(input: PublishInput, anchor: LensAnchor): Promise<Lens>;
  onAuthRejected(): void | Promise<void>;
  onBusyChange?(busy: boolean): void;
  onReact(id: string, kind: ReactionKind): void | Promise<void>;
  onReport(id: string): void | Promise<void>;
}
interface Gesture { pointerId: number; start: { x: number; y: number }; target: RegionTarget }
function visible(rect: DOMRect | null): boolean {
  return !!rect && rect.right > 0 && rect.bottom > 0 && rect.left < window.innerWidth && rect.top < window.innerHeight;
}
function anchorFor(region: RegionAnchor): LensAnchor {
  return { kind: "region", region, quote: { exact: region.target.kind === "pdf-page" ? `Page ${region.target.pageIndex + 1} region` : "Page region" } };
}

/** One region gesture, marker and authoring flow for webpage and PDF adapters. */
export function RegionLensSurface(props: Props) {
  const interaction = usePageInteraction();
  const regionInteraction = usePageInteraction("regionSelection");
  const { adapter, lenses, roomId, token, readingMode, disabled } = props;
  const [selecting, setSelecting] = useState(false);
  const [draft, setDraft] = useState<RegionAnchor | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [preview, setPreview] = useState<RegionRect | null>(null);
  const [body, setBody] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [, layout] = useState(0);
  const gesture = useRef<Gesture | null>(null);
  const regions = lenses.filter(lens => lens.roomId === roomId && lens.anchor.kind === "region" && lens.anchor.region && shouldShowInMode(lens, readingMode));
  const watchTargets = regions.length > 0 || !!draft;
  const active = regions.find(lens => lens.id === activeId);
  useEffect(() => {
    if (props.openRequest && !draft) { setActiveId(props.openRequest.lensId); setSelecting(false); }
  }, [props.openRequest]);
  const { knownLenses, unavailableLensIds, resolveReference } = useLensReferenceLookup({ token, roomId, knownLenses: lenses, referenceBodies: [body, active?.body ?? ""] });
  // Host layout ticks (PDF page registration and webpage scrolling) reproject anchors.
  void props.layoutTick;
  useEffect(() => {
    if (disabled && !draft) { setSelecting(false); setActiveId(null); gesture.current = null; setPreview(null); }
  }, [disabled, draft]);
  useEffect(() => {
    props.onBusyChange?.(selecting || !!draft || !!active);
    return () => props.onBusyChange?.(false);
  }, [selecting, draft, active?.id, props.onBusyChange]);
  useEffect(() => {
    let frame = 0;
    const changed = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => layout(n => n + 1)); };
    const scrolled = () => { gesture.current = null; setPreview(null); changed(); };
    window.addEventListener("scroll", scrolled, true); window.addEventListener("resize", scrolled);
    const observer = new ResizeObserver(changed); observer.observe(document.documentElement);
    const mutations = new MutationObserver(records => {
      if (records.some(record => !(record.target instanceof Element ? record.target : record.target.parentElement)?.closest("#lumen-root, #lumen-pdf-overlay"))) changed();
    });
    if (watchTargets) mutations.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["style", "class", "hidden", "id", "src", "srcset", "poster"] });
    return () => { cancelAnimationFrame(frame); mutations.disconnect(); observer.disconnect(); window.removeEventListener("scroll", scrolled, true); window.removeEventListener("resize", scrolled); };
  }, [watchTargets]);
  useEffect(() => {
    if (!selecting && !draft && !activeId && !notice) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || draft) return; // Composer owns draft cancellation and persistence.
      gesture.current = null; setPreview(null); setSelecting(false); setActiveId(null); setNotice(null);
      event.preventDefault(); event.stopImmediatePropagation();
    };
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [selecting, draft, activeId, notice]);
  const geometryFor = (region: RegionAnchor) => ({ getRect: () => adapter.resolve(region), isVisible: () => visible(adapter.resolve(region)) });
  const draftGeometry = useMemo(() => draft ? geometryFor(draft) : undefined, [draft, adapter]);
  const draftRect = draft && adapter.resolve(draft);
  return <>
    {(selecting || notice) && <div className="region-lens-hint" role="status">{notice || "Hold the region shortcut and drag on the page."}</div>}
    {(selecting || regionInteraction.isActive) && <div className="region-lens-capture" aria-label="Select a page region" onPointerDown={event => {
      if (event.button !== 0 || !event.isPrimary || !regionInteraction.accepts(event)) return;
      const target = adapter.pick(event.clientX, event.clientY);
      if (!target) { setSelecting(false); setNotice("Choose a visible page or content block."); return; }
      event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId);
      setSelecting(true);
      gesture.current = { pointerId: event.pointerId, start: { x: event.clientX, y: event.clientY }, target };
      setNotice(null);
    }} onPointerMove={event => {
      const current = gesture.current;
      if (current?.pointerId === event.pointerId) setPreview(dragRect(current.start, { x: event.clientX, y: event.clientY }, current.target.bounds));
    }} onPointerUp={event => {
      const current = gesture.current;
      if (!current || current.pointerId !== event.pointerId) return;
      gesture.current = null; setPreview(null);
      const rect = dragRect(current.start, { x: event.clientX, y: event.clientY }, current.target.bounds);
      if (rect.width < 12 || rect.height < 12) { setNotice("Drag a larger region to leave a Lens."); return; }
      const anchor = current.target.capture(rect);
      if (!anchor) { setNotice("The page moved. Select the region again."); return; }
      window.getSelection()?.removeAllRanges();
      setSelecting(false); setDraft(anchor);
    }} onPointerCancel={() => { gesture.current = null; setPreview(null); }} onLostPointerCapture={() => { gesture.current = null; setPreview(null); }} />}
    {preview && <div className="region-lens-outline is-draft" style={{ left: preview.x, top: preview.y, width: preview.width, height: preview.height }} />}
    {regions.map(lens => {
      const rect = adapter.resolve(lens.anchor.region!);
      if (!visible(rect)) return null;
      return <div key={lens.id} className={`region-lens-outline${activeId === lens.id ? " is-active" : ""}`} style={{ left: rect!.x, top: rect!.y, width: rect!.width, height: rect!.height }}>
        <button type="button" className="region-lens-marker" style={{ pointerEvents: interaction.pointerEnabled ? "auto" : "none" }} disabled={disabled || !!draft} aria-label={`Open region Lens: ${lens.body.slice(0, 60)}`} onClick={event => { if (!interaction.accepts(event, true)) return; event.preventDefault(); event.stopPropagation(); setSelecting(false); setActiveId(lens.id); setNotice(null); }}>+</button>
      </div>;
    })}
    {draft && <>
      {draftRect && <div className="region-lens-outline is-draft" style={{ left: draftRect.x, top: draftRect.y, width: draftRect.width, height: draftRect.height }} />}
      <Composer draft={{ text: anchorFor(draft).quote.exact, rect: draftRect ?? new DOMRect(24, 100, 0, 0) }}
        draftScope={`${props.draftScope}:region:${JSON.stringify(draft)}`} registerDraftFlush={props.registerDraftFlush}
        anchorGeometry={draftGeometry} authorHandle={props.authorHandle} currentRoomId={roomId}
        referenceLenses={lenses} knownLenses={knownLenses} unavailableLensIds={unavailableLensIds} keptItems={props.keptItems}
        onReferenceBodyChange={setBody} overlapLenses={regions.filter(lens => JSON.stringify(lens.anchor.region) === JSON.stringify(draft))}
        onCancel={() => { setDraft(null); setBody(""); }} onSubmit={async input => {
          try { return await props.publish(input, anchorFor(draft)); }
          catch (error) { if (/\b401\b|unauthorized/i.test(String(error))) await props.onAuthRejected(); throw error; }
        }} onPublished={lens => { setDraft(null); setBody(""); if (lens) setActiveId(lens.id); }} />
    </>}
    {active && <>
      <button className="region-lens-close" onClick={() => { setActiveId(null); }}>Close region Lens</button>
      <LensCard key={active.id} lenses={[active]} clusterCount={1} currentRoomId={roomId}
        anchorGeometry={geometryFor(active.anchor.region!)} knownLenses={knownLenses} unavailableLensIds={unavailableLensIds}
        hasAnchor={id => { const lens = regions.find(value => value.id === id); return !!lens && !!adapter.resolve(lens.anchor.region!); }}
        onJumpToAnchor={id => { const lens = regions.find(value => value.id === id); if (lens) adapter.jump(lens.anchor.region!); }}
        onReact={props.onReact} onReport={props.onReport} resolveReference={resolveReference} />
    </>}
  </>;
}
