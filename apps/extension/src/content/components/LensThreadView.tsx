import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Lens, ReactionKind } from "@lumen/schema";

import { differsFromShared, sharedPassage, toggleExpandedEntry } from "../lens-room/passage-thread";
import { LensPanel } from "./LensPanel";

const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

interface LensThreadViewProps {
  entries: Lens[];
  currentRoomId: string;
  getRange: (id: string) => Range | null;
  hasAnchor: (id: string) => boolean;
  knownLenses?: Lens[];
  unavailableLensIds?: ReadonlySet<string>;
  onLensClick?: (id: string, anchor?: HTMLElement) => void;
  onLensPeek?: (lensId: string, anchor: HTMLElement, immediate?: boolean) => void;
  onLensPeekEnd?: (lensId: string) => void;
  onReact: (id: string, kind: ReactionKind) => void | Promise<void>;
  onJumpToAnchor: (id: string) => void;
  onHighlight?: (id: string | null) => void;
  onReport?: (id: string) => void | Promise<void>;
  onReanchor?: (id: string) => void;
  initialScrollTop?: number;
  onScrollTopChange?: (scrollTop: number) => void;
  showAll?: boolean;
  onShowAllChange?: (showAll: boolean) => void;
  landingOriginLabel?: string;
  onLandingOriginClick?: () => void;
  keptIds?: ReadonlySet<string>;
  onKeepToggle?: (lens: Lens) => void | Promise<void>;
}

export function LensThreadView({ entries, getRange, onHighlight, initialScrollTop = 0, onScrollTopChange, showAll = false, onShowAllChange, landingOriginLabel, onLandingOriginClick, keptIds, onKeepToggle, ...actions }: LensThreadViewProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [scrollState, setScrollState] = useState({ top: false, bottom: false });
  const shared = sharedPassage(entries, getRange);
  const visible = showAll ? entries : entries.slice(0, 3);
  const threaded = entries.length > 1;

  useBrowserLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = initialScrollTop;
  }, [initialScrollTop, showAll]);

  function updateScroll() {
    const scroll = scrollRef.current;
    if (!scroll) return;
    const top = scroll.getBoundingClientRect().top;
    const elements = [...scroll.querySelectorAll<HTMLElement>(".thread-entry")];
    const next = { top: scroll.scrollTop > 2, bottom: scroll.scrollTop + scroll.clientHeight < scroll.scrollHeight - 2 };
    setScrollState((current) => current.top === next.top && current.bottom === next.bottom ? current : next);
  }

  useEffect(() => {
    updateScroll();
    const scroll = scrollRef.current;
    if (!scroll || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(updateScroll);
    observer.observe(scroll);
    if (scroll.firstElementChild) observer.observe(scroll.firstElementChild);
    return () => observer.disconnect();
  }, [entries.length, visible.length, expandedId, initialScrollTop]);

  useEffect(() => () => onHighlight?.(null), [onHighlight]);

  return <div className={"lens-thread-view" + (scrollState.top ? " has-scroll-top" : "") + (scrollState.bottom ? " has-scroll-bottom" : "")}>
    <header className="thread-header">
      <div className="thread-header-copy">
        {landingOriginLabel && <button type="button" className="landing-origin" onClick={onLandingOriginClick}>from {landingOriginLabel}</button>}
        {shared.quote && <button type="button" className="thread-shared-quote" onClick={() => entries[0] && actions.onJumpToAnchor(entries[0].id)}>&quot;{shared.quote}&quot;</button>}
      </div>
      {threaded && <span className="thread-position" aria-label={`${entries.length} Lenses`}>{entries.length} Lenses</span>}
    </header>
    <div className="thread-scroll-shell">
      <div ref={scrollRef} className="thread-scroll" role="region" tabIndex={0} aria-label="Passage entries; scroll to read" onScroll={(event) => { updateScroll(); onScrollTopChange?.(event.currentTarget.scrollTop); }} onKeyDown={(event) => {
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        const entry = (event.target as Element).closest<HTMLElement>(".thread-entry");
        if (!entry || !scrollRef.current) return;
        const elements = [...scrollRef.current.querySelectorAll<HTMLElement>(".thread-entry")];
        const next = elements[elements.indexOf(entry) + (event.key === "ArrowDown" ? 1 : -1)];
        if (next) {
          event.preventDefault();
          next.focus({ preventScroll: true });
          next.scrollIntoView({ block: "nearest", behavior: "instant" });
        }
      }}>
        <div className="thread-entries">
          {visible.map((lens) => {
            const range = getRange(lens.id);
            const differs = threaded && differsFromShared(lens, shared, range);
            return <LensPanel key={lens.id} lens={lens} depth={0} stackLabel="" {...actions}
              hasAnchor={actions.hasAnchor(lens.id)} external={!!lens.roomId && lens.roomId !== actions.currentRoomId}
              entryMode={threaded ? "thread" : "single"} expanded={expandedId === lens.id}
              differingQuote={differs ? range?.toString() || lens.anchor?.quote?.exact : undefined}
              onToggle={() => setExpandedId((current) => toggleExpandedEntry(current, lens.id))}
              kept={keptIds?.has(lens.id)} onKeepToggle={onKeepToggle}
              onHighlight={differs ? (active) => onHighlight?.(active ? lens.id : null) : undefined}
              onJumpToAnchor={() => actions.onJumpToAnchor(lens.id)} />;
          })}
          {!showAll && entries.length > 3 && <button type="button" className="thread-more" onClick={() => onShowAllChange?.(true)} aria-label={"Load " + (entries.length - 3) + " more entries inside this card"}>{entries.length - 3} more</button>}
        </div>
      </div>
    </div>
  </div>;
}
