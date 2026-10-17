import { useEffect, useState, type ReactNode } from "react";

import type { CompanionChatMessage } from "../types";
import { CompanionChat } from "./CompanionChat";
import { CompanionStickerShelf } from "./CompanionStickerShelf";
import { CompanionFxComposer } from "./CompanionFxComposer";
import { CompanionListening } from "./CompanionListening";
import { CompanionGestureHistory } from "./CompanionGestureHistory";
import type { CompanionControls } from "../companion/companion-controls";
import type { CompanionFx, EffectsPolicy } from "@lumen/schema";

interface CompanionPanelProps {
  active: boolean;
  connected: boolean;
  count: number;
  emojiChoices: readonly string[];
  chatOpen: boolean;
  messages: CompanionChatMessage[];
  currentUserId: string | null;
  onClose: () => void;
  onJoin: () => void;
  onLeave: () => void;
  onToss: (emoji: string) => void;
  onToggleChat: () => void;
  onSend: (body: string) => void;
  controls?: CompanionControls;
  children?: ReactNode;
}

function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function CompanionPanel({
  active,
  connected,
  count,
  emojiChoices,
  chatOpen,
  messages,
  currentUserId,
  onClose,
  onJoin,
  onLeave,
  onToss,
  onSend,
  children, controls,
}: CompanionPanelProps) {
  const [shelf, setShelf] = useState<"lumen" | "emoji" | "mine">("lumen");
  const [receiverOpen, setReceiverOpen] = useState(false);
  const [fallbackPolicy, setFallbackPolicy] = useState<EffectsPolicy>("all");
  const effectsPolicy = controls?.policy ?? fallbackPolicy;
  const setEffectsPolicy = controls?.setPolicy ?? setFallbackPolicy;
  const [fxDraft, setFxDraft] = useState<CompanionFx | null | undefined>(undefined);
  const [secondaryOpen, setSecondaryOpen] = useState(false);
  const [tossOpen, setTossOpen] = useState(false);
  const [audioPanelOpen, setAudioPanelOpen] = useState(false);

  useEffect(() => {
    if (!tossOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setTossOpen(false);
    };
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const path = event.composedPath();
      if (!path.some(node => node instanceof Element && node.matches(".companion-toss-popover, [aria-controls=\"companion-toss-popover\"]"))) setTossOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    window.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => {
      window.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("pointerdown", closeOnOutsidePointer);
    };
  }, [tossOpen]);


  return (
    <section className="info-panel companion-panel companion-open" data-lumen-overlay="" aria-label="Companion">
      <div className="companion-panel-surface">
        <div className="companion-panel-view">
          <div className="row spread panel-status">
            <h2>companion <span className="quiet">{connected ? `· ${Math.max(count, active ? 1 : 0)} here now` : "· offline"}</span></h2>
            <div className="row">
              {active && <button className="text-button" onClick={onLeave}>leave</button>}
              <div className="overflow">
                <button className="overflow-trigger" onClick={() => setReceiverOpen((open) => !open)} aria-label="Receiver controls" aria-expanded={receiverOpen}>...</button>
                {receiverOpen && (
                  <div className="receiver-menu">
                    <label htmlFor="companion-effects-policy">effects</label>
                    <select id="companion-effects-policy" value={effectsPolicy} onChange={(event) => setEffectsPolicy(event.currentTarget.value as EffectsPolicy)}>
                      <option value="all">all</option>
                      <option value="stickers">stickers only</option>
                      <option value="off">off</option>
                    </select>
                    <button aria-pressed={effectsPolicy === "off"} onClick={() => setEffectsPolicy(effectsPolicy === "off" ? "all" : "off")}>mute received effects</button>
                    {controls?.muted.map(id => <button key={id} onClick={() => controls.toggleMute(id)}>unmute {controls.history.find(x => x.userId === id)?.handle ?? "reader"}</button>)}
                    <button onClick={() => { setReceiverOpen(false); setSecondaryOpen(true); }}>more details</button>
                    <button onClick={onClose}>close panel</button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {!active && <>
            <p className="join-note">join to toss or talk. reading stays yours.</p>
            <button className="join-primary" type="button" onClick={onJoin} disabled={!connected}>find companion</button>
          </>}

          {active && <div className="companion-joined">
            {fxDraft !== undefined && controls ? <CompanionFxComposer key={fxDraft ? JSON.stringify(fxDraft) : "new"} initial={fxDraft ?? undefined} selection={controls.selection} disabled={!connected} onPreview={controls.onPreview} onSend={fx => controls.onExpression({kind:"fx",fx})} onBack={() => setFxDraft(undefined)} /> : <>
            <section className="panel-section" aria-labelledby="companion-chat-title">
              {controls && <CompanionGestureHistory controls={controls} currentUserId={currentUserId} onRemix={setFxDraft} />}
              <CompanionChat open messages={messages.filter(message => !controls?.muted.includes(message.userId))} currentUserId={currentUserId} disabled={!connected} onSend={onSend} />
              <div className="companion-quick-tools" aria-label="Companion tools">
                <button type="button" className="companion-tool-icon" disabled={!connected || !controls} onClick={() => { setShelf("lumen"); setTossOpen(true); }} aria-label="Open stickers" title="Sticker"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5.5h14v13H5z"/><path d="M8 15.5 11 12l2 2 2-2 3 3.5"/><path d="M8.5 9h.1M15.5 9h.1"/></svg></button>
                <button type="button" className={`companion-tool-icon ${tossOpen ? "is-active" : ""}`} disabled={!connected || !controls} onClick={() => { if (!tossOpen) setShelf("emoji"); setTossOpen(open => !open); }} aria-expanded={tossOpen} aria-controls="companion-toss-popover" aria-label="Open emoji toss" title="Toss">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5h10a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-4l-3.5 3v-3H7a2 2 0 0 1-2-2V6.5a2 2 0 0 1 2-2Z"/><path d="m9 11 2-2 2 2 2-2"/></svg>
                </button>
                <button type="button" className="companion-tool-icon" disabled={!connected || !controls} onClick={() => setFxDraft(null)} aria-label="Create effect" title="FX"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 1.7 6.3L20 11l-6.3 1.7L12 19l-1.7-6.3L4 11l6.3-1.7Z"/><path d="m18 4 .5 2 1.5.5-1.5.5-.5 2-.5-2-1.5-.5 1.5-.5Z"/></svg></button>
                <button type="button" className="companion-tool-icon" disabled={!connected || !controls?.selection} onClick={() => { if (controls?.selection) controls.onExpression({kind:"point", anchor:controls.selection}); }} aria-label="Point at selection" title="Point"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 4 5 15 2.2-5.2L17 11 5 4Z"/><path d="M13.5 14.5 18 19"/></svg></button>
                <button type="button" className="companion-tool-icon" disabled={!controls} onClick={() => { setAudioPanelOpen(true); requestAnimationFrame(() => document.querySelector<HTMLInputElement>(".companion-add-track input")?.focus()); }} aria-label="Add audio track" title="Add track"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v10"/><path d="m8.5 8.5 3.5-3.5 3.5 3.5"/><path d="M5 18.5h14"/></svg></button>
                <button type="button" className={`companion-listening-indicator companion-tool-icon ${controls?.audio.playing ? "is-active" : ""}`} disabled={!controls || !connected || !controls.listening.current} onClick={() => { if (!controls) return; controls.audio.enabled && !controls.audio.error ? controls.audio.stop() : controls.audio.start(); }} aria-pressed={controls?.audio.enabled ?? false} aria-label={controls?.audio.error ? "Listening playback failed. Click to retry." : controls?.audio.enabled ? `Listening together, ${formatTime(controls.audio.position)}` : "Listening together is off"} title={controls?.audio.error ? `${controls.audio.error} Click to retry` : controls?.audio.enabled ? "Stop listening" : "Start listening"}>
                  <span className="companion-waveform" aria-hidden="true">{[3, 7, 5, 9, 4].map((height, index) => <i key={index} style={{ height: `${controls?.audio.enabled ? height : Math.max(2, height - 2)}px` }} />)}</span>
                </button>
              </div>
            </section>
            {controls && (audioPanelOpen || controls.listening.current) && <CompanionListening controls={controls} connected={connected} />}
            </>}
          </div>}
          {tossOpen && active && controls && (
            <div id="companion-toss-popover" className="companion-toss-popover" role="dialog" aria-label="Toss stickers and emoji">
              <div className="companion-toss-popover-head"><div className="tabs" role="tablist" aria-label="Sticker collection">{(["lumen", "emoji", "mine"] as const).map(name => <button key={name} role="tab" aria-selected={shelf === name} onClick={() => setShelf(name)}>{name}</button>)}</div><button type="button" className="companion-secondary-close" onClick={() => setTossOpen(false)} aria-label="Close toss">close</button></div>
              <CompanionStickerShelf shelf={shelf} emojiChoices={emojiChoices} disabled={!connected} onToss={onToss} onSticker={sticker => controls.onExpression({ kind:"sticker", sticker, y:.18+Math.random()*.64 })} />
            </div>
          )}
          {secondaryOpen && (
            <div className="companion-secondary-sheet" role="dialog" aria-label="Companion extras">
              <div className="companion-secondary-header">
                <div><h3 className="section-title">more companion</h3><p className="section-caption">kept lenses and room details.</p></div>
                <button type="button" className="companion-secondary-close" onClick={() => setSecondaryOpen(false)}>close</button>
              </div>
              {children}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
