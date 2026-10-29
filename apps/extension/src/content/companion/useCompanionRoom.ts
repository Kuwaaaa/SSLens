import { useCallback, useEffect, useRef, useState } from "react";

import { useCompanionExpressions } from "./useCompanionExpressions";
import { allowsCompanionEffect } from "@lumen/schema";
import { expireCompanionSends, failCompanionSend, isOwnCompanionEvent, mergeCompanionMessages } from "../companion-model";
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

export function useCompanionRoom(currentUserId: string | null, readingMode = "full") {
  const [active, setActive] = useState(false);
  const [visibility, setVisibility] = useState<"lurk" | "visible">("lurk");
  const [users, setUsers] = useState<string[]>([]);
  const [occupied, setOccupied] = useState<boolean | null>(null);
  const [emojiBursts, setEmojiBursts] = useState<CompanionEmojiBurst[]>([]);
  const [announcement, setAnnouncement] = useState("");
  const lastAnnouncement = useRef(0);
  useEffect(() => {
    if (!announcement) return;
    const timer = window.setTimeout(() => setAnnouncement(""), 1500);
    return () => window.clearTimeout(timer);
  }, [announcement]);
  const [messages, setMessages] = useState<CompanionChatMessage[]>([]);
  const activeRef = useRef(false);
  const pendingEmojiRef = useRef<{ signature: string; at: number }[]>([]);
  const expressions = useCompanionExpressions(active, currentUserId);
  const receiver = useRef({ policy: expressions.policy, muted: expressions.muted });
  receiver.current = { policy: expressions.policy, muted: expressions.muted };

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => { setEmojiBursts(current => current.filter(burst => isOwnCompanionEvent(burst.userId, currentUserId) || (expressions.policy !== "off" && !expressions.muted.includes(burst.userId ?? "")))); }, [expressions.policy, expressions.muted, currentUserId]);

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
    setMessages((current) => mergeCompanionMessages(current, incoming, currentUserId));
  }, [currentUserId]);

  useEffect(() => {
    if (!currentUserId) return;
    setMessages(current => {
      if (!current.some(message => message.delivery && !message.userId)) return current;
      const identified = current.map(message => message.delivery && !message.userId ? { ...message, userId: currentUserId } : message);
      return mergeCompanionMessages(identified, identified.filter(message => !message.delivery), currentUserId);
    });
  }, [currentUserId]);

  const reset = useCallback(() => {
    activeRef.current = false;
    setActive(false);
    setVisibility("lurk");
    expressions.reset();
    setUsers([]);
    setOccupied(null);
    setEmojiBursts([]);
    pendingEmojiRef.current = [];
    setAnnouncement("");
    setMessages([]);
  }, [expressions.reset]);

  const handleBridgeClose = useCallback(() => {
    setMessages(current => failCompanionSend(current));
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
    const presence = companionUsersForEvent([], msg);
    if (presence && currentUserId) setVisibility(presence.includes(currentUserId) ? "visible" : "lurk");

    if (!activeRef.current) return;


    if (msg.type === "companion_chat_failed") {
      if (typeof msg.clientId === "string") setMessages(current => failCompanionSend(current, msg.clientId as string));
      return;
    }

    expressions.handleEvent(msg);
    const emoji = companionEmojiForEvent(msg);
    if (emoji) {
      const mine = isOwnCompanionEvent(emoji.userId, currentUserId);
      if (!mine && receiver.current.muted.includes(emoji.userId ?? "")) return;
      const signature = `${emoji.emoji}|${emoji.edge}|${emoji.y.toFixed(4)}`;
      pendingEmojiRef.current = pendingEmojiRef.current.filter(item => Date.now() - item.at < 5000);
      const pendingIndex = pendingEmojiRef.current.findIndex(item => item.signature === signature);
      if (mine && pendingIndex >= 0) {
        pendingEmojiRef.current.splice(pendingIndex, 1);
        return;
      }
      if (mine || allowsCompanionEffect(receiver.current.policy, "sticker")) {
        addEmojiBurst(emoji);
        if (!mine && readingMode === "full" && Date.now() - lastAnnouncement.current > 2000) {
          lastAnnouncement.current = Date.now();
          setAnnouncement(`@${typeof msg.handle === "string" ? msg.handle : "reader"} tossed ${emoji.emoji}`);
        }
      }
      return;
    }

    const incomingMessages = companionMessagesForEvent(msg);
    if (incomingMessages) {
      mergeHistory(incomingMessages);
    }
  }, [addEmojiBurst, mergeHistory, expressions.handleEvent, currentUserId, readingMode]);

  const join = useCallback((send: WsSend) => {
    activeRef.current = true;
    setActive(true);
    try {
      send({ type: "companion_join", visibility: "lurk" });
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
    try { send({ type: "companion_emoji", ...burst }); } catch { return; }
    const pending = { signature: `${emoji}|${edge}|${y.toFixed(4)}`, at: Date.now() };
    pendingEmojiRef.current = [...pendingEmojiRef.current.filter(item => Date.now() - item.at < 5000).slice(-39), pending];
    window.setTimeout(() => { pendingEmojiRef.current = pendingEmojiRef.current.filter(item => item !== pending); }, 5000);
    addEmojiBurst({ ...burst, userId: currentUserId ?? undefined });
  }, [addEmojiBurst, currentUserId]);

  const sendChat = useCallback((send: WsSend, connected: boolean, body: string, retryId?: string) => {
    if (!activeRef.current) return;
    // Keep the local message until a matching server echo confirms delivery.
    const trimmed = body.trim().slice(0, 280);
    if (!trimmed) return;
    const clientId = retryId ?? crypto.randomUUID();
    setMessages(current => mergeCompanionMessages(current, [{ id: clientId, clientId, userId: currentUserId ?? "", handle: "you", body: trimmed, at: Date.now(), delivery: connected ? "pending" : "failed" }]));
    if (!connected) return;
    try { send({ type: "companion_chat", body: trimmed, clientId }); }
    catch { setMessages(current => failCompanionSend(current, clientId)); }
  }, [currentUserId]);

  const hasPending = messages.some(message => message.delivery === "pending");
  useEffect(() => {
    if (!hasPending) return;
    const timer = window.setInterval(() => setMessages(current => expireCompanionSends(current, Date.now())), 1000);
    return () => window.clearInterval(timer);
  }, [hasPending]);

  return {
    expressions,
    active,
    visibility,
    users,
    emojiBursts,
    announcement: readingMode === "full" ? announcement : "",
    messages,
    count: users.length,
    occupied,
    reset,
    handleBridgeClose,
    handleBeforeBridgeDisconnect,
    handleEvent,
    join,
    leave,
    tossEmoji,
    sendChat,
  };
}
