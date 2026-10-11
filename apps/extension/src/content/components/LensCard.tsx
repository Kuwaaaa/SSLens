import { useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Lens, ReactionKind } from "@lumen/schema";

import { LensReferenceGlyph, lensReferenceDisplayLabel } from "../../reference-token";
import { rangeIntersectsViewport } from "../surface/viewport";
import { LensPeek } from "./LensPeek";
import { LensPanel } from "./LensPanel";
import { LensThreadView } from "./LensThreadView";
import { createViewStack, hiddenCrumbs, reduceViewStack, stackCrumbs, truncateCrumbLabel, type LensCardViewKind } from "../lens-room/view-stack";
import type { AnchorGeometry } from "../surface/geometry";
import type { CardPosition } from "../types";
import { focusLandingOrigin } from "../../shared/lens-landing-proxy";

const CARD_WIDTH = 340;
const VIEWPORT_GUTTER = 8;

interface LensCardProps {
  lenses: Lens[];
  clusterCount: number;
  currentRoomId: string;
  rootAnchorRange?: Range | null;
  anchorGeometry?: AnchorGeometry;
  hasAnchor: (id: string) => boolean;
  onJumpToAnchor: (id: string) => void;
  knownLenses?: Lens[];
  unavailableLensIds?: ReadonlySet<string>;
  onReact: (id: string, kind: ReactionKind) => void | Promise<void>;
  getRange?: (id: string) => Range | null;
  onHighlight?: (id: string | null) => void;
  onReport?: (id: string) => void | Promise<void>;
  onReanchor?: (id: string) => void;
  resolveReference?: (id: string) => Promise<Lens | null>;
  onFlashLens?: (id: string) => void;
  origin?: { tabId?: number; url: string; title: string };
  landingOrigin?: { tabId?: number; url: string; title: string };
  onMount?: (rect: DOMRect) => void;
  keptIds?: ReadonlySet<string>;
  onKeepToggle?: (lens: Lens) => void | Promise<void>;
}

export function landingOriginDisplay(origin: { url: string; title: string }): string {
  const title = origin.title.trim();
  if (title) return title;
  try { return new URL(origin.url).hostname || origin.url; } catch { return origin.url; }
}

function clamp(value: number, min: number, max: number): number { return Math.max(min, Math.min(max, value)); }

function positionCardNear(anchorRect: DOMRect | null | undefined, cardRect?: DOMRect | null): CardPosition {
  if (!anchorRect) return { top: 96, left: 24 };
  const width = Math.min(CARD_WIDTH, Math.max(160, window.innerWidth - 32));
  const height = Math.min(cardRect?.height ?? 280, Math.max(80, window.innerHeight - VIEWPORT_GUTTER * 2));
  const maxLeft = Math.max(VIEWPORT_GUTTER, window.innerWidth - width - VIEWPORT_GUTTER);
  const below = anchorRect.bottom + 8;
  const above = anchorRect.top - height - 8;
  const top = below + height <= window.innerHeight - VIEWPORT_GUTTER || above < VIEWPORT_GUTTER ? below : above;
  return { top: clamp(top, VIEWPORT_GUTTER, Math.max(VIEWPORT_GUTTER, window.innerHeight - height - VIEWPORT_GUTTER)), left: clamp(anchorRect.left, VIEWPORT_GUTTER, maxLeft) };
}

export function LensCard({
  lenses, clusterCount, currentRoomId, rootAnchorRange, anchorGeometry, hasAnchor, onJumpToAnchor,
  knownLenses = lenses, unavailableLensIds, onReact, getRange = () => null,
  onHighlight, onReport, onReanchor, resolveReference, onFlashLens, origin, landingOrigin, onMount, keptIds, onKeepToggle,
}: LensCardProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [stack, dispatch] = useReducer(reduceViewStack, createViewStack(lenses[0]?.anchor?.quote?.exact ?? "Passage"));
  const [position, setPosition] = useState<CardPosition>(() => positionCardNear(anchorGeometry ? anchorGeometry.getRect() : rootAnchorRange?.getBoundingClientRect()));
  const [anchorVisible, setAnchorVisible] = useState(() => anchorGeometry ? anchorGeometry.isVisible() : rootAnchorRange ? rangeIntersectsViewport(rootAnchorRange) : true);
  const [crumbMenuOpen, setCrumbMenuOpen] = useState(false);
  const [threadShowAll, setThreadShowAll] = useState(false);
  const [peek, setPeek] = useState<{ lensId: string; anchor: HTMLElement; lens: Lens | null; loading: boolean } | null>(null);
  const peekTimer = useRef<number | null>(null);
  const peekCloseTimer = useRef<number | null>(null);
  const pushTriggers = useRef(new Map<string, HTMLElement>());
  const pendingFocusElement = useRef<HTMLElement | null>(null);
  const mountedBloom = useRef(false);
  const resolve = resolveReference ?? (async () => null);
  const entries = lenses.slice(0, Math.max(1, clusterCount));
  const activeIndex = stack.views.length - 1;
  const activeView = stack.views[activeIndex];
  const currentLens = activeView.kind === "lens" ? knownLenses.find((lens) => lens.id === activeView.lensId) ?? null : null;
  const crumbs = useMemo(() => stackCrumbs(stack), [stack]);

  useEffect(() => {
    if (mountedBloom.current || !onMount || landingOrigin) return;
    mountedBloom.current = true;
    if (sectionRef.current) onMount(sectionRef.current.getBoundingClientRect());
  }, [landingOrigin, onMount]);

  useEffect(() => {
    let frame: number | null = null;
    const update = () => {
      frame = null;
      const visible = anchorGeometry ? anchorGeometry.isVisible() : rootAnchorRange ? rangeIntersectsViewport(rootAnchorRange) : true;
      setAnchorVisible((previous) => previous === visible ? previous : visible);
      const next = positionCardNear(anchorGeometry ? anchorGeometry.getRect() : rootAnchorRange?.getBoundingClientRect(), sectionRef.current?.getBoundingClientRect());
      setPosition((previous) => previous.top === next.top && previous.left === next.left ? previous : next);
    };
    const schedule = () => { if (frame === null) frame = window.requestAnimationFrame(update); };
    update();
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    return () => { if (frame !== null) window.cancelAnimationFrame(frame); window.removeEventListener("resize", schedule); window.removeEventListener("scroll", schedule, true); };
  }, [rootAnchorRange, anchorGeometry, stack.views.length]);
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    element.scrollTop = activeView.scrollTop;
    const onScroll = () => dispatch({ type: "scroll", index: activeIndex, scrollTop: element.scrollTop });
    element.addEventListener("scroll", onScroll, { passive: true });
    return () => element.removeEventListener("scroll", onScroll);
  }, [activeIndex, activeView.id]);
  useEffect(() => () => { if (peekTimer.current !== null) window.clearTimeout(peekTimer.current); if (peekCloseTimer.current !== null) window.clearTimeout(peekCloseTimer.current); }, []);

  function dismissPeek() {
    if (peekTimer.current !== null) window.clearTimeout(peekTimer.current);
    if (peekCloseTimer.current !== null) window.clearTimeout(peekCloseTimer.current);
    peekCloseTimer.current = window.setTimeout(() => setPeek(null), 120);
  }
  function showPeek(lensId: string, anchor: HTMLElement) {
    const lens = knownLenses.find((item) => item.id === lensId) ?? null;
    setPeek({ lensId, anchor, lens, loading: !lens && !unavailableLensIds?.has(lensId) });
    if (!lens && !unavailableLensIds?.has(lensId)) void resolve(lensId).then((resolved) => setPeek((current) => current?.lensId === lensId ? { ...current, lens: resolved, loading: false } : current));
  }
  function startPeek(lensId: string, anchor: HTMLElement, immediate = false) {
    if (window.matchMedia("(hover: none), (pointer: coarse)").matches) return;
    if (peekCloseTimer.current !== null) window.clearTimeout(peekCloseTimer.current);
    if (peekTimer.current !== null) window.clearTimeout(peekTimer.current);
    if (immediate) showPeek(lensId, anchor);
    else peekTimer.current = window.setTimeout(() => showPeek(lensId, anchor), 350);
  }
  function pushLens(lensId: string, trigger?: HTMLElement) {
    if (trigger) pushTriggers.current.set(lensId, trigger);
    const target = knownLenses.find((lens) => lens.id === lensId);
    dispatch({ type: "push-lens", lensId, label: target ? lensReferenceDisplayLabel(target) : "Referenced Lens" });
    if (target?.roomId === currentRoomId && hasAnchor(target.id)) window.requestAnimationFrame(() => onFlashLens?.(target.id));
    void resolve(lensId).then((lens) => {
      if (!lens) return;
      dispatch({ type: "push-lens", lensId, label: lensReferenceDisplayLabel(lens) });
      if (!target && lens.roomId === currentRoomId && hasAnchor(lens.id)) window.requestAnimationFrame(() => onFlashLens?.(lens.id));
    });
    setPeek(null);
  }
  function popView() {
    if (activeView.kind === "lens") pendingFocusElement.current = pushTriggers.current.get(activeView.lensId) ?? null;
    dispatch({ type: "pop" });
  }
  function popTo(index: number) { dispatch({ type: "pop-to", index }); setCrumbMenuOpen(false); }

  const threadContext = { knownLenses, currentRoomId, unavailableLensIds, onLensClick: pushLens, onLensPeek: startPeek, onLensPeekEnd: dismissPeek };
  const panelProps = { knownLenses, currentRoomId, unavailableLensIds, onLensClick: pushLens, onReact, onReport, onReanchor, onLensPeek: startPeek, onLensPeekEnd: dismissPeek, onKeepToggle };

  useEffect(() => {
    if (activeIndex === 0) return;
    sectionRef.current?.querySelector<HTMLElement>(activeView.kind === "lens" ? ".view-scroll" : ".thread-scroll")?.focus({ preventScroll: true });
  }, [activeIndex, activeView.id]);
  useEffect(() => {
    pendingFocusElement.current?.focus({ preventScroll: true });
    pendingFocusElement.current = null;
  }, [activeIndex]);

  const renderers: Record<LensCardViewKind, () => ReactNode> = {
    thread: () => <LensThreadView entries={entries} {...threadContext} getRange={getRange} hasAnchor={hasAnchor} onJumpToAnchor={onJumpToAnchor} onHighlight={onHighlight} onReact={onReact} onReport={onReport} onReanchor={onReanchor}
      initialScrollTop={activeView.kind === "thread" ? activeView.scrollTop : 0}
      onScrollTopChange={(scrollTop) => dispatch({ type: "scroll", index: 0, scrollTop })} keptIds={keptIds} onKeepToggle={onKeepToggle}
      showAll={threadShowAll} onShowAllChange={setThreadShowAll}
      landingOriginLabel={landingOrigin ? landingOriginDisplay(landingOrigin) : undefined}
      onLandingOriginClick={landingOrigin ? () => void focusLandingOrigin(landingOrigin) : undefined} />,
    lens: () => activeView.kind === "lens" && currentLens
      ? <div ref={scrollRef} className="view-scroll" tabIndex={-1} aria-live="polite"><LensPanel lens={currentLens} depth={0} stackLabel="" entryMode="single" expanded sourceView kept={keptIds?.has(currentLens.id)} {...panelProps} external={!!currentLens.roomId && currentLens.roomId !== currentRoomId} hasAnchor={hasAnchor(currentLens.id)} onJumpToAnchor={() => onJumpToAnchor(currentLens.id)} origin={origin} /></div>
      : <div className="view-loading" role="status">Loading referenced Lens...</div>,
  };
  const root = sectionRef.current?.getRootNode();
  const peekPortal = peek && typeof ShadowRoot !== "undefined" && root instanceof ShadowRoot
    ? createPortal(<LensPeek peek={peek} currentRoomId={currentRoomId} onEnter={() => { if (peekCloseTimer.current !== null) window.clearTimeout(peekCloseTimer.current); }} onLeave={dismissPeek} onDismiss={() => setPeek(null)} onPush={() => pushLens(peek.lensId)} />, root)
    : null;

  return <section ref={sectionRef} className="card card-stack passage-card" style={{ ...position, visibility: anchorVisible ? "visible" : "hidden", pointerEvents: anchorVisible ? "auto" : "none" }} aria-hidden={!anchorVisible} data-lumen-overlay="" onKeyDown={(event) => {
    if (event.key === "Escape" && stack.views.length > 1) {
      event.preventDefault();
      event.stopPropagation();
      popView();
    }
  }}>
    {stack.views.length > 1 && <header className="view-header is-lens">
      <button type="button" className="view-back" aria-label="Back" onClick={popView}>←</button>
      <nav className="view-crumbs" aria-label="Lens view trail">
        {crumbs.map((crumb) => crumb.collapsed ? <button key="collapsed" type="button" className="view-crumb view-crumb-collapse" onClick={() => setCrumbMenuOpen((open) => !open)} aria-expanded={crumbMenuOpen} aria-label="Show hidden Lens views">{"\u2026"}</button> : <button key={crumb.index} type="button" className={crumb.index === activeIndex ? "view-crumb active" : "view-crumb"} onClick={() => popTo(crumb.index)}>{truncateCrumbLabel(crumb.label, 34)}</button>)}
      </nav>
      {crumbMenuOpen && <div className="view-crumb-menu">{hiddenCrumbs(stack).map((crumb) => <button key={crumb.index} type="button" onClick={() => popTo(crumb.index)} title={crumb.label}><LensReferenceGlyph /><span>{truncateCrumbLabel(crumb.label, 42)}</span></button>)}</div>}
    </header>}
    <div key={activeView.id} className="card-view">{renderers[activeView.kind]()}</div>
    {peekPortal}
  </section>;
}
