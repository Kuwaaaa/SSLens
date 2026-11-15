import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { CompanionChatMessage } from "../types";
import { CompanionChat } from "./CompanionChat";
import { CompanionStickerShelf } from "./CompanionStickerShelf";
import { CompanionFxComposer } from "./CompanionFxComposer";
import { CompanionListening } from "./CompanionListening";
import { CompanionGestureHistory } from "./CompanionGestureHistory";
import type { CompanionControls } from "../companion/companion-controls";
import type { CompanionFx, EffectsPolicy } from "@lumen/schema";
import { useCompanionFocus } from "../companion/useCompanionFocus";
import { useLocale } from "../../shared/i18n";

interface CompanionPanelProps {
  active: boolean;
  visibility: "lurk" | "visible";
  connected: boolean;
  count: number;
  emojiChoices: readonly string[];
  reanchorTargetId: string | null;
  announcement?: string;
  messages: CompanionChatMessage[];
  currentUserId: string | null;
  onClose: () => void;
  onJoin: () => void;
  onLeave: () => void;
  onToss: (emoji: string) => void;
  onRetry: (message: CompanionChatMessage) => void;
  onSend: (body: string) => void;
  controls?: CompanionControls;
  children?: ReactNode;
}

function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function CompanionPanel({
  active, visibility, connected, count, emojiChoices, reanchorTargetId, announcement,
  messages, currentUserId, onClose, onJoin, onLeave, onToss, onRetry, onSend, controls, children,
}: CompanionPanelProps) {
  const { t } = useLocale();
  const [shelf, setShelf] = useState<"lumen" | "emoji" | "mine">("lumen");
  const [receiverOpen, setReceiverOpen] = useState(false);
  const [fallbackPolicy, setFallbackPolicy] = useState<EffectsPolicy>("all");
  const effectsPolicy = controls?.policy ?? fallbackPolicy;
  const setEffectsPolicy = controls?.setPolicy ?? setFallbackPolicy;
  const [fxDraft, setFxDraft] = useState<CompanionFx | null | undefined>(undefined);
  const [secondaryOpen, setSecondaryOpen] = useState(false);
  const [tossOpen, setTossOpen] = useState(false);
  const [audioPanelOpen, setAudioPanelOpen] = useState(false);
  const [offlineNotice, setOfflineNotice] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const receiverRef = useRef<HTMLDivElement>(null);
  const tossRef = useRef<HTMLDivElement>(null);
  const secondaryRef = useRef<HTMLDivElement>(null);
  const audioPanelRef = useRef<HTMLDivElement>(null);

  useCompanionFocus(receiverOpen, receiverRef, () => setReceiverOpen(false));
  useCompanionFocus(tossOpen, tossRef, () => setTossOpen(false), true);
  useCompanionFocus(secondaryOpen, secondaryRef, () => setSecondaryOpen(false), !reanchorTargetId, false, !reanchorTargetId);
  useCompanionFocus(audioPanelOpen, audioPanelRef, () => setAudioPanelOpen(false), true);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const target = panel.querySelector<HTMLElement>(active ? ".companion-chat-input-row input:not(:disabled)" : ".join-primary:not(:disabled)") ?? panel.querySelector<HTMLElement>("button:not(:disabled)");
    target?.focus();
    return () => {
      const root = panel.getRootNode() as Document | ShadowRoot;
      if (panel.contains(root.activeElement)) (root.querySelector<HTMLElement>(".orb"))?.focus();
    };
  }, []);

  useEffect(() => {
    setOfflineNotice(false);
    if (connected) return;
    const timer = window.setTimeout(() => setOfflineNotice(true), 5000);
    return () => window.clearTimeout(timer);
  }, [connected]);

  useEffect(() => { if (reanchorTargetId) setSecondaryOpen(true); }, [reanchorTargetId]);
  useEffect(() => {
    if (!secondaryOpen || !reanchorTargetId) return;
    const hint = secondaryRef.current?.querySelector<HTMLElement>(".reanchor-hint");
    hint?.focus(); hint?.scrollIntoView({ block: "nearest" });
  }, [secondaryOpen, reanchorTargetId]);

  const displayCount = visibility === "visible" ? Math.max(0, count - 1) : count;
  const presence = connected
    ? visibility === "visible" ? (displayCount === 0 ? t("companion.quietRoom") : t("companion.here")) : t("companion.reading")
    : offlineNotice ? t("companion.offline") : t("companion.connecting");
  const closePanel = () => { (panelRef.current?.getRootNode() as Document | ShadowRoot).querySelector<HTMLElement>(".orb")?.focus(); onClose(); };

  return <section ref={panelRef} className="info-panel companion-panel companion-open" data-lumen-overlay="" aria-label={t("companion.title")} onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); closePanel(); } }}>
    <div className="companion-sr-only" role="status" aria-live="polite" aria-atomic="true">{announcement}</div>
    <div className="companion-panel-surface"><div className="companion-panel-view">
      <div className="row spread panel-status">
        <h2>{t("companion.title")} <span className="quiet companion-presence-status"><span className={`companion-presence-glyph ${visibility === "visible" ? "is-visible" : ""}`} aria-hidden="true" />{presence}{connected && displayCount >= 2 ? ` · ${displayCount}` : ""}</span></h2>
        <div className="row">
          <div className="overflow">
            <button className="companion-tool-icon companion-header-icon overflow-trigger" onClick={() => setReceiverOpen(open => !open)} aria-label={t("companion.receiverControls")} title={t("companion.receiverControls")} aria-controls="companion-receiver-menu" aria-haspopup="dialog" aria-expanded={receiverOpen}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h.01M8 8h.01M13 8h.01" /></svg></button>
            {receiverOpen && <div ref={receiverRef} id="companion-receiver-menu" className="receiver-menu" role="dialog" aria-label={t("companion.receiverControls")}>
              <label htmlFor="companion-effects-policy">{t("companion.effects")}</label><select id="companion-effects-policy" value={effectsPolicy} onChange={event => setEffectsPolicy(event.currentTarget.value as EffectsPolicy)}><option value="all">{t("companion.all")}</option><option value="stickers">{t("companion.stickersOnly")}</option><option value="off">{t("companion.off")}</option></select>
               <button onClick={() => { setReceiverOpen(false); setFxDraft(null); }}>{t("companion.createEffect")}</button>
              {controls?.muted.map(id => <button key={id} onClick={() => controls.toggleMute(id)}>{t("companion.unmute", { handle: controls.history.find(item => item.userId === id)?.handle ?? id })}</button>)}
              <button onClick={() => { setReceiverOpen(false); setSecondaryOpen(true); }}>{t("companion.moreDetails")}</button>
            </div>}
          </div>
          {visibility === "visible" && <button className="companion-tool-icon companion-header-icon companion-leave" onClick={onLeave} aria-label={t("companion.leaveRoom")} title={t("companion.leaveRoom")}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3 3 13" /></svg></button>}
          <button className="companion-tool-icon companion-header-icon" onClick={closePanel} aria-label={t("companion.hidePanel")} title={t("companion.hidePanel")}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10" /></svg></button>
        </div>
      </div>

      {!active ? <div className="companion-idle"><p className="join-note">{t("companion.joinNote")}</p><button className="join-primary" type="button" onClick={onJoin} disabled={!connected}>{t("companion.find")}</button></div> : <div className="companion-joined">
        <section className="panel-section companion-chat-area" aria-label={t("companion.chat")}>
          <CompanionChat open messages={messages} currentUserId={currentUserId} disabled={!connected} onSend={onSend} onRetry={onRetry} onMute={id => controls?.toggleMute(id)} alone={displayCount === 0} visibility={visibility} />
          <div className="companion-chat-bottom companion-chat-form"><div className="companion-chat-input-row"><input aria-label={t("companion.chatMessage")} placeholder={!connected ? t("companion.reconnecting") : visibility === "visible" ? t("companion.saySomething") : t("companion.showAsHere")} disabled={!connected} onKeyDown={event => { if (event.key === "Enter" && event.currentTarget.value.trim()) { onSend(event.currentTarget.value); event.currentTarget.value = ""; } }} /><button type="submit" className="companion-chat-send" disabled={!connected} onClick={event => { const input = event.currentTarget.parentElement?.querySelector<HTMLInputElement>("input"); if (input?.value.trim()) { onSend(input.value); input.value = ""; } }} aria-label={t("companion.send")}>{t("companion.send")}</button></div>
            <div className="companion-quick-tools" aria-label={t("companion.tools")}>
              <button type="button" className={`companion-tool-icon ${tossOpen ? "is-active" : ""}`} disabled={!connected || !controls} onClick={() => { if (!tossOpen) setShelf("lumen"); setTossOpen(open => !open); }} aria-expanded={tossOpen} aria-controls="companion-toss-popover" aria-label={t("companion.openStickers")} title={t("companion.toss")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5.5h14v13H5z" /><path d="M8 15.5 11 12l2 2 2-2 3 3.5" /><path d="M8.5 9h.1M15.5 9h.1" /></svg></button>
              <button type="button" className="companion-tool-icon" disabled={!connected || !controls?.selection} onClick={() => controls?.selection && controls.onExpression({ kind: "point", anchor: controls.selection })} aria-label={t("companion.point")} title="Point"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 4 5 15 2.2-5.2L17 11 5 4Z" /><path d="M13.5 14.5 18 19" /></svg></button>
              <button type="button" className="companion-tool-icon" disabled={!controls} onClick={() => setAudioPanelOpen(true)} aria-expanded={audioPanelOpen} aria-controls="companion-listening-sheet" aria-label={t("companion.addTrack")} title={t("companion.addTrackTitle")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v10" /><path d="m8.5 8.5 3.5-3.5 3.5 3.5" /><path d="M5 18.5h14" /></svg></button>
              <button type="button" className={`companion-listening-indicator companion-tool-icon ${controls?.audio.playing ? "is-active" : ""}`} disabled={!controls || !connected || !controls.listening.current} onClick={() => controls && (controls.audio.enabled && !controls.audio.error && !controls.peerAudio?.error ? controls.audio.stop() : controls.audio.start())} aria-pressed={controls?.audio.enabled ?? false} aria-label={(controls?.audio.error || controls?.peerAudio?.error) ? t("companion.listeningFailed") : controls?.audio.enabled ? t("companion.listeningTogether", { time: formatTime(controls.audio.position) }) : t("companion.startListening")} title={(controls?.audio.error || controls?.peerAudio?.error) ? t("companion.listeningFailed") : controls?.audio.enabled ? t("companion.muteMusic") : t("companion.startListening")}><span className="companion-waveform" aria-hidden="true">{[3, 7, 5, 9, 4].map((height, index) => <i key={index} style={{ height: `${controls?.audio.playing ? height : 2}px` }} />)}</span></button>
            </div></div>
        </section>
        {controls && audioPanelOpen && <div ref={audioPanelRef} id="companion-listening-sheet" className="companion-secondary-sheet companion-listening-sheet" role="dialog" aria-modal="true" aria-label={t("companion.listening")} tabIndex={-1}><div className="companion-secondary-header"><div><h3 className="section-title">{t("companion.listening")}</h3><p className="section-caption">{t("companion.listeningCaption")}</p></div><button type="button" className="companion-secondary-close" onClick={() => setAudioPanelOpen(false)} aria-label={t("companion.closeListening")}>{t("companion.close")}</button></div><CompanionListening controls={controls} connected={connected} /></div>}{controls && !audioPanelOpen && controls.listening.current && <CompanionListening controls={controls} connected={connected} />}
        {fxDraft !== undefined && controls && <CompanionFxComposer initial={fxDraft ?? undefined} selection={controls.selection} disabled={!connected} onPreview={controls.onPreview} onSend={fx => controls.onExpression({ kind: "fx", fx })} onBack={() => setFxDraft(undefined)} />}
        {controls && <CompanionGestureHistory controls={controls} currentUserId={currentUserId} onRemix={fx => setFxDraft(fx)} />}
      </div>}

      {tossOpen && active && controls && <div ref={tossRef} id="companion-toss-popover" className="companion-toss-popover" role="dialog" aria-modal="true" aria-label={t("companion.toss")}><div className="companion-toss-popover-head"><div className="tabs" role="tablist" aria-label={t("companion.stickerCollection")}>{(["lumen", "emoji", "mine"] as const).map((name, index, names) => <button key={name} id={`companion-tab-${name}`} role="tab" tabIndex={shelf === name ? 0 : -1} aria-selected={shelf === name} aria-controls="companion-toss-tabpanel" onClick={() => setShelf(name)} onKeyDown={event => { const next = event.key === "Home" ? 0 : event.key === "End" ? names.length - 1 : event.key === "ArrowRight" ? (index + 1) % names.length : event.key === "ArrowLeft" ? (index + names.length - 1) % names.length : -1; if (next < 0) return; event.preventDefault(); setShelf(names[next]); const tabList = event.currentTarget.parentElement; requestAnimationFrame(() => (tabList?.querySelectorAll<HTMLElement>("[role=tab]")[next])?.focus()); }}>{name}</button>)}</div><button type="button" className="companion-secondary-close" onClick={() => setTossOpen(false)} aria-label={t("companion.closeToss")}>{t("companion.close")}</button></div><div id="companion-toss-tabpanel" role="tabpanel" aria-labelledby={`companion-tab-${shelf}`}><CompanionStickerShelf shelf={shelf} emojiChoices={emojiChoices} disabled={!connected} onToss={onToss} onSticker={sticker => { setTossOpen(false); controls.onExpression({ kind: "sticker", sticker, y: .18 + Math.random() * .64 }); }} /></div></div>}
      {secondaryOpen && <div ref={secondaryRef} className="companion-secondary-sheet" role="dialog" aria-modal={!reanchorTargetId} aria-label={t("companion.extras")} tabIndex={-1}><div className="companion-secondary-header"><div><h3 className="section-title">{t("companion.more")}</h3><p className="section-caption">{t("companion.extrasCaption")}</p></div><button type="button" className="companion-secondary-close" onClick={() => setSecondaryOpen(false)}>{t("companion.close")}</button></div>{children}</div>}
    </div></div>
  </section>;
}
