import { useCallback, useEffect, useRef, useState } from "react";

import { useCompanionExpressions } from "./useCompanionExpressions";
import { allowsCompanionEffect } from "@lumen/schema";
import { mergeCompanionMessages } from "../companion-model";
import type { CompanionChatMessage, CompanionEmojiBurst } from "../types";
import type { WsRoomEvent, WsSend } from "../ws/useWsBridge";
import {
  companionEmojiForEvent,
  companionMessagesForEvent,
  companionOccupancyForEvent,
  companionUsersForEvent,
} from "./companion-events";

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function useCompanionRoom() {
  const [active, setActive] = useState(false);
  const [users, setUsers] = useState<string[]>([]);
  const [occupied, setOccupied] = useState<boolean | null>(null);
  const [emojiBursts, setEmojiBursts] = useState<CompanionEmojiBurst[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [messages, setMessages] = useState<CompanionChatMessage[]>([]);
  const activeRef = useRef(false);
  const pendingEmojiRef = useRef<string[]>([]);
  const expressions = useCompanionExpressions(active);
  const receiver = useRef({ policy: expressions.policy, muted: expressions.muted });
  receiver.current = { policy: expressions.policy, muted: expressions.muted };

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => { if (expressions.policy === "off") setEmojiBursts([]); }, [expressions.policy]);

  const addEmojiBurst = useCallback((input: Omit<CompanionEmojiBurst, "id">) => {
    const id = `ce-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setEmojiBursts((bursts) => [
      ...bursts.slice(-10),
      {
        ...input,
        id,
        y: clamp(input.y, 0.12, 0.88),
      },
    ]);
    window.setTimeout(() => {
      setEmojiBursts((bursts) => bursts.filter((burst) => burst.id !== id));
    }, 1250);
  }, []);

  const mergeHistory = useCallback((incoming: CompanionChatMessage[]) => {
    setMessages((current) => mergeCompanionMessages(current, incoming));
  }, []);

  const reset = useCallback(() => {
    activeRef.current = false;
    setActive(false);
    expressions.reset();
    setUsers([]);
    setOccupied(null);
    setEmojiBursts([]);
    pendingEmojiRef.current = [];
    setChatOpen(false);
    setMessages([]);
  }, [expressions.reset]);

  const handleBridgeOpen = useCallback((send: WsSend) => {
    if (activeRef.current) {
      send({ type: "companion_join" });
    }
  }, []);

  const handleBridgeClose = useCallback(() => {
    setUsers([]);
    setOccupied(null);
    setEmojiBursts([]);
  }, []);

  const handleBeforeBridgeDisconnect = useCallback((send: WsSend) => {
    if (!activeRef.current) return;
    try {
      send({ type: "companion_leave" });
    } catch {
      // Socket is already gone; server close handling clears presence.
    }
  }, []);

  const handleEvent = useCallback((msg: WsRoomEvent) => {
    const nextOccupancy = companionOccupancyForEvent(msg);
    if (nextOccupancy !== null) setOccupied(nextOccupancy);
    setUsers((current) => companionUsersForEvent(current, msg) ?? current);

    if (!activeRef.current) return;

    expressions.handleEvent(msg);
    if (typeof msg.userId === "string" && receiver.current.muted.includes(msg.userId)) return;
    const emoji = companionEmojiForEvent(msg);
    if (emoji) {
      const signature = `${emoji.emoji}|${emoji.edge}|${emoji.y.toFixed(4)}`;
      const pendingIndex = pendingEmojiRef.current.indexOf(signature);
      if (pendingIndex >= 0) {
        pendingEmojiRef.current.splice(pendingIndex, 1);
        return;
      }
      if (allowsCompanionEffect(receiver.current.policy, "sticker")) {
        addEmojiBurst(emoji);
      }
      return;
    }

    const incomingMessages = companionMessagesForEvent(msg);
    if (incomingMessages) {
      mergeHistory(incomingMessages);
    }
  }, [addEmojiBurst, mergeHistory, expressions.handleEvent]);

  const join = useCallback((send: WsSend) => {
    activeRef.current = true;
    setActive(true);
    try {
      send({ type: "companion_join" });
    } catch {
      // The bridge will join on the next open event while active is true.
    }
  }, []);

  const leave = useCallback((send: WsSend) => {
    reset();
    try {
      send({ type: "companion_leave" });
    } catch {
      // Socket close handling on the server also clears companion presence.
    }
  }, [reset]);

  const tossEmoji = useCallback((send: WsSend, connected: boolean, emoji: string) => {
    if (!activeRef.current || !connected) return;
    // Toss is an explicit companion action; keep the sender optimistic so the gesture is visible immediately.
    const edge: "left" | "right" = Math.random() > 0.5 ? "right" : "left";
    const y = 0.18 + Math.random() * 0.64;
    const burst = { emoji, edge, y };
    // Show the sender's gesture immediately; the server echo is consumed by the
    // pending signature above so it does not render twice.
    pendingEmojiRef.current.push(`${emoji}|${edge}|${y.toFixed(4)}`);
    addEmojiBurst(burst);
    send({ type: "companion_emoji", ...burst });
  }, [addEmojiBurst]);

  const sendChat = useCallback((send: WsSend, connected: boolean, body: string) => {
    if (!activeRef.current || !connected) return;
    // Toss is an explicit companion action; keep the sender optimistic so the gesture is visible immediately.
    const trimmed = body.trim().slice(0, 280);
    if (!trimmed) return;
    send({ type: "companion_chat", body: trimmed });
  }, []);

  const toggleChat = useCallback(() => {
    setChatOpen((open) => !open);
  }, []);

  return {
    expressions,
    active,
    users,
    emojiBursts,
    chatOpen,
    messages,
    count: users.length,
    occupied,
    reset,
    handleBridgeOpen,
    handleBridgeClose,
    handleBeforeBridgeDisconnect,
    handleEvent,
    join,
    leave,
    tossEmoji,
    sendChat,
    toggleChat,
  };
}
