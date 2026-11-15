import { createPortal } from "react-dom";
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { useLocale } from "../../shared/i18n";
import { REACTION_KINDS, type Lens, type ReactionKind } from "@lumen/schema";
import { writeClipboardText } from "../browser/clipboard";
import { relativeLensTime } from "../lens-room/passage-thread";
import { openLensSourcePage } from "../../shared/lens-landing-proxy";
import { RenderBody } from "../../refs";
import { LensBody } from "./LensBody";

interface LensPanelProps {
  lens: Lens; depth: number; stackLabel: string; hasAnchor: boolean; external?: boolean;
  knownLenses?: Lens[]; currentRoomId?: string; unavailableLensIds?: ReadonlySet<string>;
  onLensClick?: (id: string, anchor?: HTMLElement) => void; onReact: (id: string, kind: ReactionKind) => void | Promise<void>;
  onJumpToAnchor: () => void; entryMode?: "single" | "thread"; expanded?: boolean; differingQuote?: string;
  onToggle?: () => void; onHighlight?: (active: boolean) => void; onReport?: (id: string) => void | Promise<void>;
  onReanchor?: (id: string) => void; onLensPeek?: (id: string, anchor: HTMLElement, immediate?: boolean) => void;
  onLensPeekEnd?: (id: string) => void; origin?: { tabId?: number; url: string; title: string };
  kept?: boolean; onKeepToggle?: (lens: Lens) => void | Promise<void>;
  showActions?: boolean;
  sourceView?: boolean;
}

export function LensPanel({ lens, depth, stackLabel, hasAnchor, external, knownLenses, currentRoomId, unavailableLensIds, onLensClick, onReact, onJumpToAnchor, entryMode, expanded = false, differingQuote, onToggle, onHighlight, onReport, onReanchor, onLensPeek, onLensPeekEnd, origin, kept = false, onKeepToggle, sourceView = false }: LensPanelProps) {
  const { t } = useLocale();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerPosition, setPickerPosition] = useState<{ left: number; top: number } | null>(null);
  const [contextMenu, setContextMenu] = useState<{ left: number; top: number } | null>(null);
  const [copyState, setCopyState] = useState(false);
  const [recentKinds, setRecentKinds] = useState<ReactionKind[]>(readRecentReactionKinds);
  const entryRef = useRef<HTMLElement>(null);
  const longPressTimer = useRef<number | null>(null);
  const threaded = entryMode === "thread";
  const author = lens.anonymous ? "Anonymous" : lens.author?.handle ?? "unknown";
  const showSourceContext = Boolean(external && (sourceView || entryMode === undefined));
  const references = { knownLenses, currentRoomId, unavailableLensIds, onLensClick, onLensPeek, onLensPeekEnd };
  const visibleReactions = REACTION_KINDS.filter((kind) => (lens.reactions?.[kind] ?? 0) > 0);
  const bodyId = "lens-entry-body-" + lens.id;
  const toggleReaction = async (kind: ReactionKind) => { await onReact(lens.id, kind); const next = [kind, ...recentKinds.filter((value) => value !== kind)].slice(0, 3); setRecentKinds(next); localStorage.setItem("lumen.recentReactionKinds", JSON.stringify(next)); };
  const openMenu = (left: number, top: number) => { setPickerOpen(false); setPickerPosition(null); setContextMenu(clampViewport(left, top, 170, 190)); };
  const portal = (node: ReactNode) => { const root = entryRef.current?.getRootNode(); return root instanceof ShadowRoot ? createPortal(node, root) : node; };
  const openReactionPicker = (button: HTMLButtonElement) => {
    const rect = button.getBoundingClientRect();
    const width = 8 * 28 + 10;
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.right - width));
    const top = rect.bottom + 6 + 190 <= window.innerHeight - 8 ? rect.bottom + 6 : Math.max(8, rect.top - 196);
    setContextMenu(null);
    setPickerPosition({ left, top });
    setPickerOpen(true);
  };
  const canExpand = () => { const body = entryRef.current?.querySelector<HTMLElement>(".entry-body"); return !body || body.scrollHeight > body.clientHeight + 1; };
  const toggleIfClamped = () => { if (canExpand()) onToggle?.(); };
  const handleKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => { if (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)) { event.preventDefault(); const rect = entryRef.current?.getBoundingClientRect(); openMenu(rect?.left ?? 8, rect?.bottom ?? 8); } else if (threaded && event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); toggleIfClamped(); } };
  return <article ref={entryRef} className={entryMode ? `lens-panel thread-entry${expanded ? " is-expanded" : ""}${entryMode === "single" ? " single-entry" : ""}` : `lens-panel${depth > 0 ? " ref-panel" : ""}`} tabIndex={entryMode ? 0 : undefined} aria-label={entryMode ? `${t("common.currentLens")} @${author}` : undefined} data-entry-id={entryMode ? lens.id : undefined} data-has-keep-handler={String(!!onKeepToggle)} onMouseEnter={() => onHighlight?.(true)} onMouseLeave={() => onHighlight?.(false)} onFocus={() => onHighlight?.(true)} onBlur={() => onHighlight?.(false)} onKeyDown={handleKeyDown} onPointerDown={(event) => { if (event.pointerType === "touch") longPressTimer.current = window.setTimeout(() => { const rect = entryRef.current?.getBoundingClientRect(); openMenu(rect?.left ?? 8, rect?.bottom ?? 8); }, 500); }} onPointerUp={() => { if (longPressTimer.current !== null) window.clearTimeout(longPressTimer.current); }} onPointerCancel={() => { if (longPressTimer.current !== null) window.clearTimeout(longPressTimer.current); }} onContextMenu={(event) => { event.preventDefault(); openMenu(event.clientX, event.clientY); }} onClick={threaded ? (event) => { if (!(event.target as Element).closest("button, a, [role='button'], input")) toggleIfClamped(); } : undefined}>
    {!entryMode && depth > 0 && <div className="stack-label">{stackLabel}</div>}
    <div className="meta entry-meta">{threaded ? <button type="button" className="entry-toggle" aria-expanded={expanded} aria-controls={bodyId} onClick={onToggle}>@{author} 路 {relativeLensTime(lens.createdAt)}</button> : <span>@{author} 路 {relativeLensTime(lens.createdAt)}</span>}{kept && !onKeepToggle && <KeptGlyph />}{onKeepToggle && <button type="button" className={`entry-keep-button${kept ? " is-kept" : ""}`} aria-label={kept ? t("common.removeFromKept") : t("common.keep")} aria-pressed={kept} title={kept ? t("common.removeFromKept") : t("common.keep")} onClick={() => void onKeepToggle(lens)}><KeptGlyph /></button>}</div>
    {!entryMode && lens.anchor?.quote?.exact && <div className="quote">"{lens.anchor.quote.exact.slice(0, 160)}"</div>}{differingQuote && <button type="button" className="entry-own-anchor" title={differingQuote} onClick={onJumpToAnchor}>{`on "${differingQuote.slice(0, 100)}"`}</button>}{!hasAnchor && !external && entryMode && <div className="entry-own-anchor">Anchor unavailable</div>}{showSourceContext && lens.url && <div className="lens-source-context">on {lens.pageTitle ? `${lens.pageTitle} 路 ` : ""}{safeHost(lens.url)}</div>}{threaded ? <div className="entry-body" id={bodyId}><RenderBody body={lens.body} {...references} /></div> : <LensBody body={lens.body} {...references} />}<div className={`entry-reaction-row${visibleReactions.length === 0 ? " is-empty" : ""}`} aria-label={t("common.react")}>{visibleReactions.map((kind) => <button type="button" key={kind} className={`entry-reaction-count${lens.myReactions?.includes(kind) ? " is-selected" : ""}`} aria-label={`${kind} ${lens.reactions![kind]}; toggle reaction`} onClick={() => void toggleReaction(kind)}>{kind} {lens.reactions![kind]}</button>)}<button type="button" className="entry-react-button" aria-label={t("common.react")} title={t("common.react")} onClick={(event) => openReactionPicker(event.currentTarget)}><ReactIcon /></button></div>{showSourceContext && lens.url && <a className="lens-source-link" href={lens.url} target="_blank" rel="noopener noreferrer" onClick={(event) => { if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return; event.preventDefault(); void openLensSourcePage(lens.url!, lens.id, origin); }}>{t("common.openOnPage")}</a>}
    {contextMenu && portal(<EntryContextMenu t={t} kept={kept} left={contextMenu.left} top={contextMenu.top} onClose={() => setContextMenu(null)} onKeep={() => { setContextMenu(null); void onKeepToggle?.(lens); }} onCopy={() => { setContextMenu(null); void copyReference(lens.id).then(() => { setCopyState(true); window.setTimeout(() => setCopyState(false), 1400); }); }} onReport={onReport ? () => { setContextMenu(null); void onReport(lens.id); } : undefined} onReanchor={!external && !hasAnchor && lens.canEditAnchor && onReanchor ? () => { setContextMenu(null); onReanchor(lens.id); } : undefined} />)}{pickerOpen && pickerPosition && portal(<ReactionPicker position={pickerPosition} recentKinds={recentKinds} onPick={(kind) => { setPickerOpen(false); setPickerPosition(null); void toggleReaction(kind); }} />)}{copyState && <span className="entry-copy-feedback" role="status">{t("common.copied")}</span>}
  </article>;
}

async function copyReference(id: string) { await writeClipboardText(`[[lens:${id}]]`); }
function safeHost(url: string) { try { return new URL(url).hostname; } catch { return url; } }
function ReactIcon() { return <svg className="entry-react-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8a5 5 0 1 0 10 0A5 5 0 0 0 3 8Zm3 1.5c.7.8 1.3.8 2 0m-3-3h.01m3.99 0H9m4-5v3m-1.5-1.5h3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>; }
function KeptGlyph() { return <svg className="kept-glyph" viewBox="0 0 12 14" role="img" aria-label="Kept"><path d="M2 1.5h8v10.5l-4-2-4 2Z" fill="currentColor" fillOpacity=".18" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" /></svg>; }
function clampViewport(left: number, top: number, width: number, height: number) { return { left: Math.max(8, Math.min(window.innerWidth - width - 8, left)), top: Math.max(8, Math.min(window.innerHeight - height - 8, top)) }; }
function ReactionPicker({ position, recentKinds, onPick }: { position: { left: number; top: number }; recentKinds: ReactionKind[]; onPick: (kind: ReactionKind) => void }) { const all = [...recentKinds, ...REACTION_KINDS.filter((kind) => !recentKinds.includes(kind))]; return <div className="entry-reaction-picker" role="menu" style={{ left: position.left, top: position.top }}>{all.map((kind, index) => <span key={kind} className={index === recentKinds.length ? "reaction-picker-rule" : ""}>{index === recentKinds.length && <i aria-hidden="true" /> }<button type="button" role="menuitem" onClick={() => onPick(kind)}>{kind}</button></span>)}</div>; }
function readRecentReactionKinds(): ReactionKind[] { try { const value = JSON.parse(localStorage.getItem("lumen.recentReactionKinds") ?? "[]"); return Array.isArray(value) ? value.filter((kind): kind is ReactionKind => REACTION_KINDS.includes(kind)) : []; } catch { return []; } }
function EntryContextMenu({ t, kept, left, top, onClose, onKeep, onCopy, onReport, onReanchor }: { t: (key: import("../../shared/i18n").MessageKey, params?: import("../../shared/i18n").MessageParams) => string; kept: boolean; left: number; top: number; onClose: () => void; onKeep: () => void; onCopy: () => void; onReport?: () => void; onReanchor?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const close = (event: MouseEvent) => { const path = event.composedPath(); if (!ref.current || !path.includes(ref.current)) onClose(); }; const key = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); onClose(); } }; document.addEventListener("mousedown", close, true); document.addEventListener("keydown", key, true); ref.current?.querySelector<HTMLElement>("button")?.focus(); return () => { document.removeEventListener("mousedown", close, true); document.removeEventListener("keydown", key, true); }; }, [onClose]);
  return <div ref={ref} className="entry-context-menu" role="menu" style={{ left, top }} onKeyDown={(event) => { if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return; const items = [...(ref.current?.querySelectorAll<HTMLElement>("[role='menuitem']") ?? [])]; const index = items.indexOf(document.activeElement as HTMLElement); const next = items[(index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]; next?.focus(); event.preventDefault(); }}><button role="menuitem" onClick={onKeep}>{kept ? t("common.removeFromKept") : t("common.keep")}</button><button role="menuitem" onClick={onCopy}>{t("common.copyRef")}</button><div className="context-separator" role="separator" />{onReport && <button role="menuitem" onClick={onReport}>{t("common.report")}</button>}{onReanchor && <button role="menuitem" onClick={onReanchor}>{t("common.reanchor")}</button>}</div>;
}
