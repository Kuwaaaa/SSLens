import { useState, type FormEvent, type ReactNode } from "react";

import type { CompanionChatMessage } from "../types";
import { CompanionChat } from "./CompanionChat";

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
  children?: ReactNode;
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
  onToggleChat,
  onSend,
  children,
}: CompanionPanelProps) {
  const [shelf, setShelf] = useState<"lumen" | "emoji" | "mine">("lumen");
  const [receiverOpen, setReceiverOpen] = useState(false);
  const [effectsPolicy, setEffectsPolicy] = useState("all");
  const chatFocused = active && chatOpen;

  function onComposerSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = form.elements.namedItem("companion-panel-input");
    if (!(input instanceof HTMLInputElement)) return;
    const body = input.value.trim();
    if (!body || !active || !connected) return;
    onSend(body);
    input.value = "";
  }

  const shelfChoices = shelf === "mine" ? [] : emojiChoices;

  return (
    <section className={`info-panel companion-panel companion-open ${chatFocused ? "chat-focus" : ""}`} data-lumen-overlay="" aria-label="Companion">
      <div className="deep-field" aria-hidden="true"><i className="field-shape" /><i className="field-shape" /><i className="field-shape" /><i className="field-shape" /><i className="field-focus" /></div>
      <div className="companion-panel-surface">
        <div className="companion-panel-view">
          <div className="row spread panel-status">
            <h2>companion <span className="quiet">{connected ? `· ${Math.max(count, active ? 1 : 0)} here now` : "· offline"}</span></h2>
            <div className="row">
              {active && <button className="text-button" onClick={onLeave}>leave</button>}
              {!active && <button className="text-button" onClick={onJoin} disabled={!connected}>find companion</button>}
              <div className="overflow">
                <button className="overflow-trigger" onClick={() => setReceiverOpen((open) => !open)} aria-label="Receiver controls" aria-expanded={receiverOpen}>...</button>
                {receiverOpen && (
                  <div className="receiver-menu">
                    <label htmlFor="companion-effects-policy">effects</label>
                    <select id="companion-effects-policy" value={effectsPolicy} onChange={(event) => setEffectsPolicy(event.currentTarget.value)}>
                      <option value="all">all</option>
                      <option value="stickers">stickers only</option>
                      <option value="off">off</option>
                    </select>
                    <button aria-pressed="false" onClick={() => setReceiverOpen(false)}>mute received activity</button>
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

          {active && <>
            <section className={`panel-section toss-section ${chatFocused ? "collapsed" : ""}`} aria-labelledby="companion-toss-title">
              <div className="row spread">
                <h3 className="section-title" id="companion-toss-title">a small hello</h3>
                <div className="tabs" role="tablist" aria-label="Sticker collection">
                  {(["lumen", "emoji", "mine"] as const).map((name) => (
                    <button key={name} role="tab" aria-selected={shelf === name} onClick={() => setShelf(name)}>{name}</button>
                  ))}
                </div>
              </div>
              <p className="section-caption">a gesture from the edge, then gone.</p>
              <div className="sticker-shelf" role="tabpanel" aria-label={`${shelf} collection`}>
                {shelf === "mine" ? <span className="upload-limits">no saved gestures yet</span> : shelfChoices.map((emoji) => (
                  <button key={emoji} className="companion-emoji-button" onClick={() => onToss(emoji)} disabled={!connected} aria-label={`Toss ${emoji}`}>{emoji}</button>
                ))}
              </div>
            </section>

            <section className="panel-section" aria-labelledby="companion-chat-title">
              <div className="row spread">
                <h3 className="section-title" id="companion-chat-title">tiny chat</h3>
                <button className="chat-focus-toggle" onClick={onToggleChat} aria-expanded={chatOpen}>{chatOpen ? "close chat focus" : "focus chat"}</button>
              </div>
              <p className="section-caption">{messages.length ? "small talk; the page stays yours." : "join to see the conversation."}</p>
              <CompanionChat open={chatOpen} messages={messages} currentUserId={currentUserId} disabled={!connected || !chatOpen} onSend={onSend} />
            </section>

            <section className={`panel-section ${chatFocused ? "soft-collapsed" : ""}`} aria-label="Listening">
              <div className="listening-card collapsed">
                <div className="row spread"><span className="small"><i className="live-light" aria-hidden="true" />listening room</span><span className="small quiet">not joined</span></div>
                <div className="track-title">a window left open</div>
                <div className="source">listening is not connected</div>
                <p>nothing plays until you join. listen along, or keep your quiet.</p>
                <button className="join-listening" type="button" disabled>listen along</button>
              </div>
            </section>

            <form className="composer" onSubmit={onComposerSubmit}>
              <div className="composer-line"><input name="companion-panel-input" type="text" maxLength={280} placeholder="say something small" aria-label="Chat message" disabled={!connected} /><button type="submit" aria-label="Send message" disabled={!connected}>↵</button></div>
              <div className="composer-tools"><button type="button" disabled>sticker</button><button type="button" disabled>fx</button><button type="button" disabled>point</button><span className="composer-hint">select text to point</span></div>
            </form>
          </>}
          {children}
        </div>
      </div>
    </section>
  );
}
