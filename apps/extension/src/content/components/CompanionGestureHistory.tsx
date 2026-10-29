import type { CompanionFx } from "@lumen/schema";
import type { CompanionControls } from "../companion/companion-controls";
import { useLocale } from "../../shared/i18n";
export function CompanionGestureHistory({ controls, currentUserId, onRemix }: { controls: CompanionControls; currentUserId: string | null; onRemix: (fx: CompanionFx) => void }) {
  const { t } = useLocale();
  const rows = controls.history.filter(event => !controls.muted.includes(event.userId)).slice(-8);
  if (!rows.length) return null;
  return <div className="companion-gesture-history" role="group" aria-label={t("companion.recentGestures")}>{rows.map(event => <div className="companion-gesture-row" key={event.id}>
    <span className="small quiet">{event.userId === currentUserId ? t("companion.you") : `@${event.handle}`}</span>
    {event.kind === "point" ? <><button className="companion-point-ref" onClick={() => controls.onLocate(event)}>↗ {event.anchor.quote?.exact?.slice(0,90)}</button><button disabled={event.userId === currentUserId} onClick={() => controls.onSeen(event.id)}>{t("companion.seen")}</button>{controls.seen[event.id]?.length > 0 && <span className="small quiet">{t("companion.seenBy", { users: controls.seen[event.id].join(", ") })}</span>}</> : event.kind === "fx" ? <><button onClick={() => controls.onReplay(event)} aria-label={t("companion.replay", { primitive: event.fx.primitive })}>fx · {event.fx.primitive}</button><button onClick={() => onRemix(event.fx)}>{t("companion.remix")}</button></> : null}
    {event.userId !== currentUserId && <button className="small" onClick={() => controls.toggleMute(event.userId)} aria-label={t("companion.mute", { handle: event.handle })}>{t("companion.muteButton")}</button>}
  </div>)}</div>;
}
