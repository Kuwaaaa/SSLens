import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLocale } from "../../shared/i18n";

import type { CompanionChatMessage } from "../types";

interface CompanionChatProps {
  open: boolean;
  messages: CompanionChatMessage[];
  currentUserId: string | null;
  disabled: boolean;
  onSend: (body: string) => void;
  onRetry?: (message: CompanionChatMessage) => void;
  onMute?: (userId: string) => void;
  alone?: boolean;
  visibility?: "lurk" | "visible";
}

export function CompanionChat({ open, messages, currentUserId, disabled, onSend, onRetry, onMute, alone, visibility = "visible" }: CompanionChatProps) {
  const { t } = useLocale();
  const [body, setBody] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || !listRef.current) return;
    listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages.length, open]);
  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = body.trim();
    if (!open || !trimmed || disabled) return;
    onSend(trimmed);
    setBody("");
  }
  return <div className={`companion-chat ${open ? "expanded" : "collapsed"}`} aria-hidden={!open}>
    <div ref={listRef} className="companion-chat-messages">
      {!messages.length && alone && <p className="companion-chat-empty">{t("companion.chatEmpty")}</p>}
      <div role="log" aria-label={t("companion.chatMessages")} aria-live="polite" aria-relevant="additions">
        {messages.map((message, index) => {
          const mine = (currentUserId !== null && message.userId === currentUserId) || (!!message.delivery && !message.userId);
          const previous = messages[index - 1];
          const grouped = !!previous && previous.userId === message.userId;
          return <div key={message.clientId ?? message.id} className={`companion-chat-item ${grouped ? "grouped" : ""}`}>
            <div className={`companion-chat-message ${mine ? "mine" : ""}`}>
              {!mine && <span className="companion-sr-only">@{message.handle}: </span>}
              {!mine && !grouped && <div className="companion-chat-meta"><span aria-hidden="true">@{message.handle}</span>{onMute && <button className="companion-chat-mute" type="button" onClick={() => onMute(message.userId)} aria-label={t("companion.mute", { handle: message.handle })}>{t("common.mute")}</button>}</div>}
              <div className="companion-chat-body">{message.body}</div>
              {message.delivery && <div className="companion-chat-delivery">{message.delivery === "pending" ? t("companion.sending") : <>{t("companion.notSent")} {"\u00b7"} <button type="button" disabled={disabled} onClick={() => onRetry?.(message)}>{t("companion.retry")}</button></>}</div>}
            </div>
          </div>;
        })}
      </div>
    </div>

  </div>;
}
