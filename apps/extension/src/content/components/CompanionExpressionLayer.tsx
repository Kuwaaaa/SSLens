import { useEffect, useMemo, useState } from "react";
import { restoreAnchor } from "@lumen/anchoring";
import type { CompanionExpressionRecord, CompanionFx } from "@lumen/schema";
import type { CompanionPointBubble, CompanionPointSeenNotice, LiveExpression } from "../companion/useCompanionExpressions";
import { StickerArtwork } from "./CompanionStickerShelf";
import { FxArtwork } from "./CompanionFxComposer";

function FxGesture({ fx }: { fx: CompanionFx }) {
  const point = useMemo(() => {
    const range = fx.anchor ? restoreAnchor(fx.anchor) : null;
    const box = range?.getBoundingClientRect();
    return box && box.bottom > 0 && box.top < innerHeight ? { x: Math.max(0, Math.min(innerWidth, box.left + box.width/2)), y: Math.max(0, Math.min(innerHeight, box.top + box.height/2)) } : null;
  }, [fx]);
  // Each effect is bounded to 15% of the viewport area, including on narrow screens.
  const size = Math.min(fx.size, Math.sqrt(innerWidth * innerHeight * .15), innerWidth * .6, innerHeight * .6);
  return <span className={`companion-page-fx companion-fx-art fx-${fx.primitive.replace(' ','-')}`} style={{ width: size, height: size, left: point ? point.x-size/2 : undefined, right: point ? undefined : 58, top: point ? point.y-size/2 : "45%", animationDuration:`${fx.duration}ms`, opacity:fx.intensity/100 }}><FxArtwork fx={fx} /></span>;
}
function PointGesture({ event, onLocate, onSeen }: { event: Extract<CompanionExpressionRecord, {kind:"point"}>; onLocate: (event: CompanionExpressionRecord) => void; onSeen: (id: string) => void }) {
  const range = useMemo(() => restoreAnchor(event.anchor), [event.anchor]);
  const [rects, setRects] = useState<DOMRect[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [finished, setFinished] = useState(false);
  useEffect(() => {
    let frame = 0;
    const update = () => { frame = 0; const next = range ? Array.from(range.getClientRects()).filter(r => r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth).slice(0,40) : []; setRects(next); if (next.length) setRevealed(true); };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    update(); window.addEventListener('scroll', schedule, true); window.addEventListener('resize', schedule);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', schedule, true); window.removeEventListener('resize', schedule); };
  }, [range]);
  useEffect(() => { if (!revealed) return; const timer = window.setTimeout(() => setFinished(true), 2500); return () => clearTimeout(timer); }, [revealed]);
  if (finished) return null;
  if (!rects.length) return <button className="companion-pending-point" onClick={() => onLocate(event)} aria-label={`Locate point from ${event.handle}`}>↗ {range ? "point outside view" : "point text unavailable"}</button>;
  const last = rects[rects.length-1];
  return <><svg className="companion-point-contour" aria-hidden="true">{rects.map((r,i) => <rect key={i} x={r.left-2} y={r.top-2} width={r.width+4} height={r.height+4} rx="2" />)}</svg><button className="companion-point-star" aria-label={`Acknowledge point from ${event.handle}`} onClick={() => onSeen(event.id)} style={{ left: Math.max(0,Math.min(innerWidth-24,last.right+3)), top: Math.max(0,Math.min(innerHeight-24,last.top)) }}><svg viewBox="0 0 28 28" fill="none" stroke="currentColor"><path d="m14 3 2 8 9 3-9 2-2 9-3-9-8-2 8-3Z" /></svg></button></>;
}
function PointBubble({ bubble, onLocate, onSeen, onClose, returnAvailable, onReturn }: { bubble: CompanionPointBubble; onLocate: (event: CompanionExpressionRecord) => void; onSeen: (id: string) => void; onClose: () => void; returnAvailable: boolean; onReturn: () => void }) {
  const quote = bubble.event.anchor.quote?.exact?.trim() ?? "";
  const summary = quote.length > 120 ? `${quote.slice(0, 117)}…` : quote;
  return <aside className="companion-point-bubble" role="status" aria-label={`Point from ${bubble.event.handle}`}>
    <button type="button" className="companion-point-bubble-main" onClick={() => { onSeen(bubble.id); onLocate(bubble.event); }}><span className="companion-point-bubble-author">@{bubble.event.handle}</span><span className="companion-point-bubble-quote">“{summary}”</span><span className="companion-point-bubble-action">view passage</span></button>
    <div className="companion-point-bubble-actions"><button type="button" onClick={onClose} aria-label="Close point">×</button>{returnAvailable && <button type="button" onClick={onReturn} aria-label="Return to reading position">return</button>}</div>
  </aside>;
}
function PointSeenNotice({ notice, onClose }: { notice: CompanionPointSeenNotice; onClose: () => void }) {
  return <div className="companion-point-seen-notice" role="status"><span>@{notice.handle} saw your point</span><button type="button" onClick={onClose} aria-label="Close point acknowledgement">×</button></div>;
}
export function CompanionExpressionLayer({ live, pointBubble, pointSeenNotice, onLocate, onSeen, onDismissPoint, onCloseSeenNotice, returnAvailable, onReturn }: { live: LiveExpression[]; pointBubble: CompanionPointBubble | null; pointSeenNotice: CompanionPointSeenNotice | null; onLocate: (event: CompanionExpressionRecord) => void; onSeen: (id: string) => void; onDismissPoint: (id: string) => void; onCloseSeenNotice: () => void; returnAvailable: boolean; onReturn: () => void }) {
  if (!live.length && !pointBubble && !pointSeenNotice) return null;
  return <div className="companion-expression-layer" data-lumen-overlay="">{live.map(({event, replayId}) => event.kind === "sticker" ? <span key={replayId} className="companion-sticker-toss" style={{top:`${event.y*100}%`}} aria-hidden="true"><StickerArtwork sticker={event.sticker} /></span> : event.kind === "fx" ? <FxGesture key={replayId} fx={event.fx} /> : <PointGesture key={replayId} event={event} onLocate={onLocate} onSeen={onSeen} />)}{pointBubble && <PointBubble bubble={pointBubble} onLocate={onLocate} onSeen={onSeen} onClose={() => onDismissPoint(pointBubble.id)} returnAvailable={returnAvailable} onReturn={onReturn} />}{pointSeenNotice && <PointSeenNotice notice={pointSeenNotice} onClose={onCloseSeenNotice} />}</div>;
}
