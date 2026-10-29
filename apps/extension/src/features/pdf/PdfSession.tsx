import { RegionLensSurface } from "../region-lens/RegionLensSurface";
import { pdfRegionAdapter } from "./regions";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Lens, ReadingMode } from "@lumen/schema";
import { Composer } from "../../content/components/Composer";
import { LensCard } from "../../content/components/LensCard";
import { shouldShowInMode } from "../../content/lens-model";
import { getReadingMode, getToken, getUser, setReadingMode } from "../../shared/storage";
import type { LoadedPdf, PdfIdentity } from "./document";
import { listKept } from "../../shared/kept-shelf-proxy";
import type { KeptItem } from "../../shared/kept-store";
import { PdfPages, type PdfPagesHandle } from "./PdfPages";
import { PdfSurface, type PdfSelection } from "./surface";
import { usePdfRoom } from "./usePdfRoom";
import { useLensReferenceLookup } from "../lens-authoring/useLensReferenceLookup";
import { publishSelection } from "../lens-authoring/surface";
import { useAuthRejected } from "../../shared/useAuthRejected";
import { NotSignedInError, reanchorError } from "../lens-authoring/model";
import type { RegisterDraftFlush } from "../lens-authoring/useComposerController";
import { pdfAuthoringSurface } from "./authoring";

interface Props { document: LoadedPdf; overlay: HTMLElement; registerDraftFlush?: RegisterDraftFlush }

export function PdfSession({ document: loaded, overlay, registerDraftFlush }: Props) {
  const pages = useRef<PdfPagesHandle>(null);
  const [surface] = useState(() => new PdfSurface());
  const regionAdapter = useMemo(() => pdfRegionAdapter(surface, index => pages.current?.jump(index)), [surface]);
  const [regionBusy, setRegionBusy] = useState(false);
  const [regionRequest, setRegionRequest] = useState<{ lensId: string }>();
  const [tick, setTick] = useState(0);
  const changed = useCallback(() => setTick(value => value + 1), []);
  const [authorHandle, setAuthorHandle] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [identity, setIdentity] = useState<PdfIdentity | null>(null);
  const [identityError, setIdentityError] = useState<string | null>(null);
  const [mode, setMode] = useState<ReadingMode>("full");
  const publicEnabled = !!identity;
  const [scale, setScale] = useState(1.15), [rotation, setRotation] = useState(0);
  const [pageNumber, setPageNumber] = useState("1");
  const [draft, setDraft] = useState<PdfSelection | null>(null), [composing, setComposing] = useState(false);
  const [keptItems, setKeptItems] = useState<KeptItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null), [highlightId, setHighlightId] = useState<string | null>(null);
  const [composerReferenceBody, setComposerReferenceBody] = useState("");
  const [repairId, setRepairId] = useState<string | null>(null), [repairBusy, setRepairBusy] = useState(false);
  const [uiError, setUiError] = useState<string | null>(null), [notice, setNotice] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false);
  useEffect(() => {
    let active = true;
    setIdentity(null); setIdentityError(null);
    void loaded.identity.then(next => {
      if (!active) return;
      setIdentity(next);
    }).catch(error => { if (active) setIdentityError(error instanceof Error ? error.message : String(error)); });
    return () => { active = false; };
  }, [loaded]);
  useEffect(() => {
    let active = true;
    void listKept().then(store => { if (active) setKeptItems(store.items); }).catch(() => {});
    return () => { active = false; };
  }, []);
  const room = usePdfRoom({ token, enabled: publicEnabled && !!token, target: identity?.target ?? null, roomId: identity?.roomId ?? null });
  useEffect(() => {
    let disposed = false, revision = 0;
    const read = () => { const request = ++revision; void Promise.all([getToken(), getReadingMode(), getUser()]).then(([nextToken, nextMode, nextUser]) => {
      if (disposed || request !== revision) return;
      setToken(nextToken); setMode(nextMode); setAuthorHandle(nextToken ? nextUser?.handle ?? null : null);
    }).catch(err => { if (!disposed) setUiError(String(err)); }); };
    read(); chrome.storage.onChanged.addListener(read);
    return () => { disposed = true; chrome.storage.onChanged.removeListener(read); };
  }, []);
  useEffect(() => {
    (overlay.getRootNode() as ShadowRoot).host?.setAttribute("data-lumen-mode", mode);
  }, [mode, overlay]);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape" && !composing) { setDraft(null); setActiveId(null); setRepairId(null); } };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [composing]);
  const visible = useMemo(() => room.lenses.filter(lens => shouldShowInMode(lens, mode)), [room.lenses, mode]);
  const lensesByPage = useMemo(() => {
    const indexed = new Map<number, Lens[]>();
    for (const lens of visible) {
      const page = lens.anchor.pdf?.pageIndex;
      if (page === undefined) continue;
      const group = indexed.get(page) ?? []; group.push(lens); indexed.set(page, group);
    }
    return indexed;
  }, [visible]);
  const active = visible.find(lens => lens.id === activeId) ?? null;
  const cardGeometry = useMemo(() => active ? surface.geometry(active.anchor) : undefined, [active, surface, tick]);
  const draftGeometry = useMemo(() => draft ? surface.geometry(draft.anchor) : undefined, [draft, surface, tick]);
  const documentId = identity?.target.documentId ?? "";
  const authoringSurface = useMemo(() => pdfAuthoringSurface(documentId), [documentId]);
  const activeCards = active ? [active, ...visible.filter(lens => lens.id !== active.id && samePassage(lens, active))] : [];
  const { knownLenses: allKnown, unavailableLensIds, resolveReference, status: referenceStatus } = useLensReferenceLookup({
    token, roomId: identity?.roomId ?? "", knownLenses: room.lenses,
    referenceBodies: [...activeCards.map(lens => lens.body), composerReferenceBody],
  });
  const handleAuthRejected = useAuthRejected(token);

  function changeView(nextScale: number, nextRotation: number) {
    setScale(nextScale); setRotation(nextRotation);
  }
  function jump(lens: Lens) {
    if (lens.anchor.region) {
      regionAdapter.jump(lens.anchor.region); setRegionRequest({ lensId: lens.id });
      setActiveId(null); setDraft(null); setComposing(false); return;
    }
    if (!lens.anchor.pdf) return;
    pages.current?.jump(lens.anchor.pdf.pageIndex);
    setActiveId(lens.id); setDraft(null); setComposing(false);
  }
  function selectText() {
    if (!publicEnabled || !identity || composing || regionBusy) return;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) return;
    const selected = surface.captureSelection(selection);
    setDraft(selected); setActiveId(null); setUiError(null);
    setNotice(selected ? null : "Select 3–4096 readable characters on a single page. Cross-page and scanned-image selections are not supported.");
  }
  function samePassage(a: Lens, b: Lens) {
    return !!a.anchor.pdf && !!b.anchor.pdf && a.anchor.pdf.pageIndex === b.anchor.pdf.pageIndex && a.anchor.pdf?.textPosition.start === b.anchor.pdf?.textPosition.start && a.anchor.pdf?.textPosition.end === b.anchor.pdf?.textPosition.end;
  }
  const overlaps = draft ? room.lenses.filter(lens => authoringSurface.overlaps(draft, lens)) : [];
  const draftRect = draftGeometry?.getRect();
  return <>
    <div className="pdf-toolbar">
      <strong title={loaded.label}>{loaded.label}</strong>
      <label>Page <input aria-label="Page number" type="number" min="1" max={loaded.pdf.numPages} value={pageNumber} onChange={event => setPageNumber(event.target.value)} onKeyDown={event => {
        if (event.key !== "Enter") return;
        const page = Math.max(1, Math.min(loaded.pdf.numPages, Math.trunc(Number(pageNumber)) || 1));
        setPageNumber(String(page)); pages.current?.jump(page - 1);
      }} /> / {loaded.pdf.numPages}</label>
      <button onClick={() => changeView(Math.max(.5, scale - .15), rotation)} aria-label="Zoom out">-</button>
      <span>{Math.round(scale * 100)}%</span>
      <button onClick={() => changeView(Math.min(2.5, scale + .15), rotation)} aria-label="Zoom in">+</button>
      <button onClick={() => changeView(scale, (rotation + 90) % 360)}>Rotate</button>
      {publicEnabled && <><select aria-label="Reading mode" value={mode} onChange={event => { const next = event.target.value as ReadingMode; setMode(next); void setReadingMode(next); }}>
        <option value="quiet">Quiet</option><option value="full">Full</option>
      </select><button aria-expanded={listOpen} onClick={() => setListOpen(value => !value)}>Lenses ({visible.length})</button></>}
    </div>
    <div className="pdf-message" aria-label="Public Lens notice">Public Lens is on by default. Posted quotes, context and comments are public; PDF files, filenames, paths and source URLs are not uploaded. {!token && "Sign in from the extension popup to load and publish Lens."}</div>
    {!identity && <div className="pdf-message" role="status">{identityError ? `Lens preparation failed: ${identityError}` : "Preparing Lens in the background. You can keep reading."}</div>}
    {loaded.loadingMode === "full-download" && <div className="pdf-message">This host does not support byte ranges. The PDF was downloaded fully; pages render on demand.</div>}
    {(uiError || room.error) && <div className="pdf-message pdf-error" role="alert">{uiError || room.error} {publicEnabled && <button onClick={() => void room.refresh()}>Retry</button>}</div>}
    {referenceStatus && <div className="pdf-message" role="status">{referenceStatus}</div>}
    {notice && <div className="pdf-message" role="status">{notice}</div>}
    {repairId && <div className="pdf-message">Select replacement text on one page, then choose "Use as anchor". <button onClick={() => { setRepairId(null); setDraft(null); }}>Cancel repair</button></div>}
    {publicEnabled && listOpen && <aside className="pdf-lens-list" aria-label="PDF Lenses">
      <header><strong>{room.loading ? "Loading Lens..." : `${visible.length} Lens`}</strong><span>{room.connected ? "Live" : "Reconnecting"}</span></header>
      {visible.length === 0 && <p>No Lens in this reading mode. Select text or a region to leave one.</p>}
      {visible.map(lens => {
        const region = lens.anchor.region;
        const state = region ? regionAdapter.resolve(region) ? "resolved" : "pending" : surface.restore(lens.anchor);
        const pageIndex = region?.target.kind === "pdf-page" ? region.target.pageIndex : lens.anchor.pdf?.pageIndex ?? 0;
        return <div key={lens.id} className="pdf-lens-row"><button disabled={regionBusy} onClick={() => jump(lens)}>Page {pageIndex + 1}: {region ? "Region" : lens.anchor.quote.exact.slice(0, 100)}</button>
          <small>{state === "pending" ? "Page not loaded yet" : state === "unresolved" ? "Text anchor could not be verified" : region ? "Region anchor" : "Text anchor verified"}</small>
          {state === "unresolved" && lens.canEditAnchor && <button onClick={() => { setRepairId(lens.id); setDraft(null); setComposing(false); setActiveId(null); }}>Repair anchor</button>}
        </div>;
      })}
    </aside>}
    <PdfPages ref={pages} pdf={loaded.pdf} scale={scale} rotation={rotation} surface={surface}
      lensesByPage={lensesByPage} activeId={highlightId ?? activeId} onSelect={selectText}
      onOpen={lens => { if (regionBusy) return; setActiveId(lens.id); setDraft(null); setComposing(false); }} onChange={changed} />
    {publicEnabled && identity && createPortal(<>
      <RegionLensSurface adapter={regionAdapter} lenses={room.lenses} roomId={identity.roomId} token={token}
        authorHandle={authorHandle} readingMode={mode} draftScope={authoringSurface.draftScope}
        layoutTick={tick} keptItems={keptItems} registerDraftFlush={registerDraftFlush}
        disabled={!!draft || !!repairId || !!activeId} openRequest={regionRequest} onBusyChange={setRegionBusy}
        publish={async (input, anchor) => { if (!token) throw new NotSignedInError(); return room.publish(input, anchor); }}
        onAuthRejected={handleAuthRejected} onReact={room.react} onReport={room.report} />
      {draft && !composing && draftRect && <div className="pdf-selection-action" style={{ top: Math.min(window.innerHeight - 60, Math.max(8, draftRect.bottom + 8)), left: Math.max(8, Math.min(window.innerWidth - 260, draftRect.left)) }}>
        <button disabled={repairBusy} onClick={() => {
          if (!repairId) { setComposing(true); return; }
          setRepairBusy(true);
          void room.reanchor(repairId, draft.anchor).then(() => { setRepairId(null); setDraft(null); }).catch(err => setUiError(reanchorError(err))).finally(() => setRepairBusy(false));
        }}>{repairId ? repairBusy ? "Saving..." : "Use as anchor" : "Leave a Lens"}</button>
        <button onClick={() => setDraft(null)}>Cancel</button>
      </div>}
      {draft && composing && <Composer key={`${draft.anchor.pdf?.pageIndex}-${draft.anchor.pdf?.textPosition.start}`} draft={draft} draftScope={authoringSurface.draftScope} registerDraftFlush={registerDraftFlush} anchorGeometry={draftGeometry}
        authorHandle={authorHandle} currentRoomId={identity.roomId} referenceLenses={room.lenses} knownLenses={allKnown} unavailableLensIds={unavailableLensIds}
        overlapLenses={overlaps} keptItems={keptItems} onReferenceBodyChange={setComposerReferenceBody}
        onCancel={() => { setDraft(null); setComposing(false); }} onSubmit={async input => {
          if (!token) throw new NotSignedInError();
          return publishSelection(authoringSurface, draft, input, room.publish, handleAuthRejected);
        }} onPublished={lens => { setDraft(null); setComposing(false); if (lens) setActiveId(lens.id); }} />}
      {active && <LensCard key={active.id} lenses={activeCards}
        clusterCount={visible.filter(lens => samePassage(lens, active)).length}
        currentRoomId={identity.roomId} anchorGeometry={cardGeometry} knownLenses={allKnown} unavailableLensIds={unavailableLensIds}
        hasAnchor={id => room.lenses.some(lens => lens.id === id && surface.restore(lens.anchor) !== "unresolved")}
        onJumpToAnchor={id => { const lens = room.lenses.find(lens => lens.id === id); if (lens) jump(lens); }}
        onReact={room.react} onReport={room.report} onHighlight={setHighlightId}
        onReanchor={id => { setRepairId(id); setDraft(null); setComposing(false); setActiveId(null); }}
        resolveReference={resolveReference} />}
    </>, overlay)}
  </>;
}
