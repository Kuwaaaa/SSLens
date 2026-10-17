import type { CompanionFx } from "@lumen/schema";
import type { CompanionControls } from "../companion/companion-controls";
export function CompanionGestureHistory({ controls, currentUserId, onRemix }: { controls: CompanionControls; currentUserId: string | null; onRemix: (fx: CompanionFx) => void }) {
  if (!controls.history.length) return null;
  return <div className="companion-gesture-history" aria-label="Recent gestures">{controls.history.filter(event => !controls.muted.includes(event.userId)).slice(-8).map(event => <div className="companion-gesture-row" key={event.id}>
    <span className="small quiet">{event.userId === currentUserId ? "You" : `@${event.handle}`}</span>
    {event.kind === "point" ? <><button className="companion-point-ref" onClick={() => controls.onLocate(event)}>↗ {event.anchor.quote?.exact?.slice(0,90)}</button><button disabled={event.userId === currentUserId} onClick={() => controls.onSeen(event.id)}>seen</button>{controls.seen[event.id]?.length > 0 && <span className="small quiet">seen by {controls.seen[event.id].join(', ')}</span>}</> : event.kind === "fx" ? <><button onClick={() => controls.onReplay(event)} aria-label={`Replay ${event.fx.primitive}`}>fx · {event.fx.primitive}</button><button onClick={() => onRemix(event.fx)}>remix</button></> : null}
    {event.userId !== currentUserId && <button className="small" onClick={() => controls.toggleMute(event.userId)} aria-label={`Mute ${event.handle}`}>mute</button>}
  </div>)}</div>;
}
