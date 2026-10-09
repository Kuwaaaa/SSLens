import { useEffect, useState } from "react";
import type { Lens } from "@lumen/schema";
import { LensReferenceGlyph, lensReferenceDisplayLabel } from "../../reference-token";
import { RenderBody } from "../../refs";

interface LensPeekProps {
  peek: { lensId: string; anchor: HTMLElement; lens: Lens | null; loading: boolean };
  currentRoomId: string;
  onEnter: () => void;
  onLeave: () => void;
  onDismiss: () => void;
  onPush: () => void;
}

export function LensPeek({ peek, currentRoomId, onEnter, onLeave, onDismiss, onPush }: LensPeekProps) {
  const [position, setPosition] = useState({ top: 0, left: 0 });
  useEffect(() => {
    const update = () => {
      const rect = peek.anchor.getBoundingClientRect();
      const width = Math.min(320, window.innerWidth - 16);
      const height = 170;
      const below = rect.bottom + 8;
      const top = below + height <= window.innerHeight - 8 || rect.top < height + 16 ? below : rect.top - height - 8;
      setPosition({ top: Math.max(8, Math.min(window.innerHeight - height - 8, top)), left: Math.max(8, Math.min(window.innerWidth - width - 8, rect.left)) });
    };
    update();
    window.addEventListener("scroll", onDismiss, true);
    window.addEventListener("resize", update);
    return () => { window.removeEventListener("scroll", onDismiss, true); window.removeEventListener("resize", update); };
  }, [peek.anchor, onDismiss]);
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      onDismiss();
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [onDismiss]);
  const scope = peek.lens?.roomId && peek.lens.roomId !== currentRoomId ? `${peek.lens.pageTitle || "source page"} · ${peek.lens.url ? new URL(peek.lens.url).hostname : ""}` : "on this page";
  return <aside className="lens-peek" style={position} role="dialog" aria-label="Lens preview" onMouseEnter={onEnter} onMouseLeave={onLeave}>
    <div className="lens-peek-label"><LensReferenceGlyph /> {peek.lens ? lensReferenceDisplayLabel(peek.lens) : "Referenced Lens"}</div>
    {peek.loading ? <div className="lens-peek-loading">Loading referenced Lens...</div> : peek.lens ? <>
      <div className="lens-peek-meta">@{peek.lens.anonymous ? "Anonymous" : peek.lens.author?.handle ?? "unknown"} · {scope}</div>
      <div className="lens-peek-body"><RenderBody body={peek.lens.body} knownLenses={[peek.lens]} currentRoomId={currentRoomId} /></div>
      <button type="button" className="lens-peek-open" onClick={onPush}>Open in card</button>
    </> : <div className="lens-peek-loading">No longer available</div>}
  </aside>;
}
