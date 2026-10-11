import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Lens, ReadingMode } from "@lumen/schema";
import { Composer } from "../../content/components/Composer";
import { LensCard } from "../../content/components/LensCard";
import { shouldShowInMode } from "../../content/lens-model";
import { getReadingMode, getToken, setReadingMode } from "../../shared/storage";
import type { LoadedPdf } from "./document";
import { PdfPages, type PdfPagesHandle } from "./PdfPages";
import { PdfSurface, type PdfSelection } from "./surface";
import { usePdfRoom } from "./usePdfRoom";

interface Props { document: LoadedPdf; overlay: HTMLElement }

export function PdfSession({ document: loaded, overlay }: Props) {
  const pages = useRef<PdfPagesHandle>(null);
  const [surface] = useState(() => new PdfSurface());
  const [tick, setTick] = useState(0);
  const changed = useCallback(() => setTick(value => value + 1), []);
  const [token, setToken] = useState<string | null>(null);
  const [mode, setMode] = useState<ReadingMode>("quiet");
  const [publicEnabled, setPublicEnabled] = useState(false);
  const [disclosure, setDisclosure] = useState(false), [consent, setConsent] = useState(false);
  const [scale, setScale] = useState(1.15), [rotation, setRotation] = useState(0);
  const [pageNumber, setPageNumber] = useState("1");
  const [draft, setDraft] = useState<PdfSelection | null>(null), [composing, setComposing] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null), [highlightId, setHighlightId] = useState<string | null>(null);
  const [knownRefs, setKnownRefs] = useState<Lens[]>([]);
  const [repairId, setRepairId] = useState<string | null>(null), [repairBusy, setRepairBusy] = useState(false);
  const [uiError, setUiError] = useState<string | null>(null), [notice, setNotice] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const room = usePdfRoom({ token, enabled: publicEnabled, target: loaded.target, roomId: loaded.roomId });
  useEffect(() => {
    let disposed = false;
    const read = () => { void Promise.all([getToken(), getReadingMode()]).then(([nextToken, nextMode]) => {
      if (disposed) return;
      setToken(nextToken); setMode(nextMode);
      if (!nextToken) setPublicEnabled(false);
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
  const allKnown = useMemo(() => [...room.lenses, ...knownRefs.filter(ref => !room.lenses.some(lens => lens.id === ref.id))], [room.lenses, knownRefs]);

  function clearInteraction() { setDraft(null); setComposing(false); setActiveId(null); setRepairId(null); setUiError(null); }
  function changeView(nextScale: number, nextRotation: number) {
    clearInteraction(); setScale(nextScale); setRotation(nextRotation);
  }
  function jump(lens: Lens) {
    if (!lens.anchor.pdf) return;
    pages.current?.jump(lens.anchor.pdf.pageIndex);
    setActiveId(lens.id); setDraft(null); setComposing(false);
  }
  function selectText() {
    if (!publicEnabled || composing) return;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) return;
    const selected = surface.captureSelection(selection);
    setDraft(selected); setActiveId(null); setUiError(null);
    setNotice(selected ? null : "Select 3–4096 readable characters on a single page. Cross-page and scanned-image selections are not supported.");
  }
  function samePassage(a: Lens, b: Lens) {
    return a.anchor.pdf?.pageIndex === b.anchor.pdf?.pageIndex && a.anchor.pdf?.textPosition.start === b.anchor.pdf?.textPosition.start && a.anchor.pdf?.textPosition.end === b.anchor.pdf?.textPosition.end;
  }
  const overlaps = draft ? room.lenses.filter(lens => lens.anchor.pdf?.pageIndex === draft.anchor.pdf?.pageIndex && lens.anchor.pdf!.textPosition.start < draft.anchor.pdf!.textPosition.end && lens.anchor.pdf!.textPosition.end > draft.anchor.pdf!.textPosition.start) : [];

  const draftRect = draftGeometry?.getRect();
  return <>
    <div className="pdf-toolbar">
      <strong title={loaded.label}>{loaded.label}</strong>
      <label>Page <input aria-label="Page number" type="number" min="1" max={loaded.target.pageCount} value={pageNumber} onChange={event => setPageNumber(event.target.value)} onKeyDown={event => {
        if (event.key !== "Enter") return;
        const page = Math.max(1, Math.min(loaded.target.pageCount, Math.trunc(Number(pageNumber)) || 1));
        setPageNumber(String(page)); pages.current?.jump(page - 1);
      }} /> / {loaded.target.pageCount}</label>
      <button onClick={() => changeView(Math.max(.5, scale - .15), rotation)} aria-label="Zoom out">−</button>
      <span>{Math.round(scale * 100)}%</span>
      <button onClick={() => changeView(Math.min(2.5, scale + .15), rotation)} aria-label="Zoom in">+</button>
      <button onClick={() => changeView(scale, (rotation + 90) % 360)}>Rotate</button>
      <button onClick={() => {
        if (publicEnabled) { setPublicEnabled(false); setConsent(false); clearInteraction(); }
        else setDisclosure(value => !value);
      }}>{publicEnabled ? "Leave public Lens" : "Enable public Lens"}</button>
      {publicEnabled && <><select aria-label="Reading mode" value={mode} onChange={event => { const next = event.target.value as ReadingMode; setMode(next); void setReadingMode(next); }}>
        <option value="quiet">Quiet</option><option value="thinking">Thinking</option><option value="full">Full</option>
      </select><button aria-expanded={listOpen} onClick={() => setListOpen(value => !value)}>Lenses ({visible.length})</button></>}
    </div>
    {disclosure && !publicEnabled && <section className="pdf-disclosure" aria-label="Public Lens consent">
      <h2>This is a public Lens room, not private annotation.</h2>
      <p>Your PDF stays on this device. Enabling Lens sends its sampled document fingerprint to lumen. Creating a Lens uploads the selected quote, surrounding text, page location and comment. Anyone accessing the public room may read them; a document fingerprint is not access control. Local filenames, file paths and source URLs are not sent.</p>
      <p>Use public papers, manuals or reports. Do not enable this for confidential documents.</p>
      <label><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} /> I understand that Lens quotes and comments are public.</label>
      {!token && <p>Sign in from the lumen extension popup to join.</p>}
      <button disabled={!consent || !token} onClick={() => { setPublicEnabled(true); setDisclosure(false); setNotice(null); }}>Join public Lens</button>
      <button onClick={() => setDisclosure(false)}>Keep reading locally</button>
    </section>}
    {loaded.loadingMode === "full-download" && <div className="pdf-message">This host does not support byte ranges. The PDF was downloaded fully; pages render on demand.</div>}
    {(uiError || room.error) && <div className="pdf-message pdf-error" role="alert">{uiError || room.error} {publicEnabled && <button onClick={() => void room.refresh()}>Retry</button>}</div>}
    {notice && <div className="pdf-message" role="status">{notice}</div>}
    {repairId && <div className="pdf-message">Select replacement text on one page, then choose “Use as anchor”. <button onClick={() => { setRepairId(null); setDraft(null); }}>Cancel repair</button></div>}
    {publicEnabled && listOpen && <aside className="pdf-lens-list" aria-label="PDF Lenses">
      <header><strong>{room.loading ? "Loading Lens…" : `${visible.length} Lens`}</strong><span>{room.connected ? "Live" : "Reconnecting"}</span></header>
      {visible.length === 0 && <p>No Lens in this reading mode. Select text to leave one.</p>}
      {visible.map(lens => {
        const state = surface.restore(lens.anchor);
        return <div key={lens.id} className="pdf-lens-row"><button onClick={() => jump(lens)}>Page {(lens.anchor.pdf?.pageIndex ?? 0) + 1}: {lens.anchor.quote.exact.slice(0, 100)}</button>
          <small>{state === "pending" ? "Page not loaded yet" : state === "unresolved" ? "Text anchor could not be verified" : "Text anchor verified"}</small>
          {state === "unresolved" && lens.canEditAnchor && <button onClick={() => { setRepairId(lens.id); setDraft(null); setComposing(false); setActiveId(null); }}>Repair anchor</button>}
        </div>;
      })}
    </aside>}
    <PdfPages ref={pages} pdf={loaded.pdf} scale={scale} rotation={rotation} surface={surface}
      lensesByPage={lensesByPage} activeId={highlightId ?? activeId} onSelect={selectText}
      onOpen={lens => { setActiveId(lens.id); setDraft(null); setComposing(false); }} onChange={changed} />
    {publicEnabled && createPortal(<>
      {draft && !composing && draftRect && <div className="pdf-selection-action" style={{ top: Math.min(window.innerHeight - 60, Math.max(8, draftRect.bottom + 8)), left: Math.max(8, Math.min(window.innerWidth - 260, draftRect.left)) }}>
        <button disabled={repairBusy} onClick={() => {
          if (!repairId) { setComposing(true); return; }
          setRepairBusy(true);
          void room.reanchor(repairId, draft.anchor).then(() => { setRepairId(null); setDraft(null); }).catch(err => setUiError(String(err))).finally(() => setRepairBusy(false));
        }}>{repairId ? repairBusy ? "Saving…" : "Use as anchor" : "Leave a Lens"}</button>
        <button onClick={() => setDraft(null)}>Cancel</button>
      </div>}
      {draft && composing && <Composer key={`${draft.anchor.pdf?.pageIndex}-${draft.anchor.pdf?.textPosition.start}`} draft={draft} draftScope={`pdf:${loaded.target.documentId}`} anchorGeometry={draftGeometry}
        currentRoomId={loaded.roomId} referenceLenses={room.lenses} knownLenses={allKnown} overlapLenses={overlaps}
        onContentStateChange={() => {}} onCancel={() => { setDraft(null); setComposing(false); }} onSubmit={async input => {
          const lens = await room.publish(input, draft.anchor); setDraft(null); setComposing(false); setActiveId(lens.id);
        }} />}
      {active && <LensCard key={active.id} lenses={[active, ...visible.filter(lens => lens.id !== active.id && samePassage(lens, active))]}
        clusterCount={visible.filter(lens => samePassage(lens, active)).length}
        currentRoomId={loaded.roomId} anchorGeometry={cardGeometry} knownLenses={allKnown}
        hasAnchor={id => room.lenses.some(lens => lens.id === id && surface.restore(lens.anchor) !== "unresolved")}
        onJumpToAnchor={id => { const lens = room.lenses.find(lens => lens.id === id); if (lens) jump(lens); }}
        onReact={room.react} onReport={room.report} onHighlight={setHighlightId}
        onReanchor={id => { setRepairId(id); setDraft(null); setComposing(false); setActiveId(null); }}
        resolveReference={async id => { const ref = await room.lookup(id); if (ref) setKnownRefs(current => [...current.filter(lens => lens.id !== id), ref]); return ref; }} />}
    </>, overlay)}
  </>;
}
