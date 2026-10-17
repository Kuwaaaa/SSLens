import { validateCompanionExpression, validateListeningCommand } from "@lumen/schema";
import { expressionHistory, rememberExpression, listeningState, changeListening, clearCompanionSession, pruneExpressions } from "./companion-session";
import type { Server, ServerWebSocket } from "bun";
import { verifyToken, type TokenPayload } from "./auth.ts";
import { db } from "./db.ts";

export interface WSData {
  user: TokenPayload;
  roomId: string | null;
  companionRoomId: string | null;
}

let serverRef: Server<WSData> | null = null;
let wsConnectionCount = 0;
export function setServerRef(s: Server<WSData>) {
  serverRef = s;
}

// roomId -> userId -> open connection count (server-local presence map)
const presence = new Map<string, Map<string, number>>();
const companionPresence = new Map<string, Map<string, number>>();
const companionChatHistory = new Map<string, CompanionChatRecord[]>();
const wsRateBuckets = new Map<string, { count: number; resetAt: number }>();
const COMPANION_CHAT_HISTORY_LIMIT = 30;
const COMPANION_CHAT_HISTORY_MAX_AGE_MS = 30 * 60 * 1000;
const WS_RATE_RULES = {
  companion_chat: { limit: 10, windowMs: 1000 },
  companion_emoji: { limit: 5, windowMs: 1000 },
  companion_expression: { limit: 3, windowMs: 1000 },
  companion_point_seen: { limit: 5, windowMs: 1000 },
  companion_listening: { limit: 5, windowMs: 1000 },
} as const;
const COMPANION_EMOJI_CHOICES = new Set([
  "\u{1F44B}",
  "\u{1F440}",
  "\u{1F602}",
  "\u{1F525}",
  "\u{1F914}",
  "\u{1F4AF}",
]);
const findUserHandle = db.query<{ handle: string }, [string]>("SELECT handle FROM users WHERE id = ?");

interface CompanionChatRecord {
  id: string;
  userId: string;
  handle: string;
  body: string;
  at: number;
}

function presenceJoin(roomId: string, userId: string): boolean {
  let room = presence.get(roomId);
  if (!room) {
    room = new Map();
    presence.set(roomId, room);
  }
  const current = room.get(userId) ?? 0;
  room.set(userId, current + 1);
  return current === 0;
}

function presenceLeave(roomId: string, userId: string): boolean {
  const room = presence.get(roomId);
  if (!room) return false;
  const current = room.get(userId) ?? 0;
  if (current <= 1) {
    room.delete(userId);
    if (room.size === 0) presence.delete(roomId);
    return current === 1;
  }
  room.set(userId, current - 1);
  return false;
}

function presenceList(roomId: string): string[] {
  return [...(presence.get(roomId)?.keys() ?? [])];
}

function companionJoin(roomId: string, userId: string): boolean {
  let room = companionPresence.get(roomId);
  if (!room) {
    room = new Map();
    companionPresence.set(roomId, room);
  }
  const current = room.get(userId) ?? 0;
  room.set(userId, current + 1);
  return current === 0;
}

function companionLeave(roomId: string, userId: string): boolean {
  const room = companionPresence.get(roomId);
  if (!room) return false;
  const current = room.get(userId) ?? 0;
  if (current <= 1) {
    room.delete(userId);
    if (room.size === 0) companionPresence.delete(roomId);
    return current === 1;
  }
  room.set(userId, current - 1);
  return false;
}

function companionList(roomId: string): string[] {
  return [...(companionPresence.get(roomId)?.keys() ?? [])];
}

function companionTopic(roomId: string): string {
  return `companion:${roomId}`;
}

function publishCompanionStatus(roomId: string): void {
  serverRef?.publish(roomId, JSON.stringify({
    type: "companion_status",
    occupied: companionList(roomId).length > 0,
  }));
}

function pruneCompanionChatHistory(roomId: string, now = Date.now()): CompanionChatRecord[] {
  const fresh = (companionChatHistory.get(roomId) ?? [])
    .filter((message) => now - message.at <= COMPANION_CHAT_HISTORY_MAX_AGE_MS)
    .slice(-COMPANION_CHAT_HISTORY_LIMIT);
  if (fresh.length > 0) companionChatHistory.set(roomId, fresh);
  else companionChatHistory.delete(roomId);
  return fresh;
}

function rememberCompanionChat(roomId: string, message: CompanionChatRecord) {
  const messages = [...pruneCompanionChatHistory(roomId, message.at), message]
    .slice(-COMPANION_CHAT_HISTORY_LIMIT);
  companionChatHistory.set(roomId, messages);
}

function checkWsRateLimit(
  action: keyof typeof WS_RATE_RULES,
  roomId: string,
  userId: string,
  now = Date.now(),
): boolean {
  const rule = WS_RATE_RULES[action];
  const key = `${action}:${roomId}:${userId}`;
  const current = wsRateBuckets.get(key);
  if (!current || current.resetAt <= now) {
    wsRateBuckets.set(key, { count: 1, resetAt: now + rule.windowMs });
    return true;
  }
  current.count += 1;
  return current.count <= rule.limit;
}

export function pruneWsMemory(now = Date.now()) {
  pruneExpressions(now);
  for (const roomId of [...companionChatHistory.keys()]) {
    pruneCompanionChatHistory(roomId, now);
  }
  for (const [key, bucket] of wsRateBuckets) {
    if (bucket.resetAt <= now) wsRateBuckets.delete(key);
  }
}

export function wsStats() {
  let largestRoomSize = 0;
  for (const room of presence.values()) {
    largestRoomSize = Math.max(largestRoomSize, room.size);
  }
  return {
    connectionCount: wsConnectionCount,
    roomCount: presence.size,
    largestRoomSize,
    companionRoomCount: companionPresence.size,
    companionHistoryRoomCount: companionChatHistory.size,
  };
}

function websocketProtocols(req: Request): string[] {
  return (req.headers.get("sec-websocket-protocol") ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

function tokenFromWebSocketRequest(req: Request): string | null {
  const protocols = websocketProtocols(req);
  const tokenProtocol = protocols.find((protocol) => protocol.startsWith("lumen-token."));
  if (tokenProtocol) return tokenProtocol.slice("lumen-token.".length);

  const url = new URL(req.url);
  return url.searchParams.get("token");
}

function isCompanionEmoji(input: unknown): input is string {
  return typeof input === "string" && COMPANION_EMOJI_CHOICES.has(input);
}

function companionHandle(userId: string): string {
  return findUserHandle.get(userId)?.handle ?? "unknown";
}

function leaveCompanion(ws: ServerWebSocket<WSData>, connectionOpen = true) {
  if (!ws.data.companionRoomId) return;
  const roomId = ws.data.companionRoomId;
  ws.data.companionRoomId = null;
  if (connectionOpen) ws.unsubscribe(companionTopic(roomId));
  if (companionLeave(roomId, ws.data.user.sub) && serverRef) {
    const users = companionList(roomId);
    if (users.length === 0) { pruneCompanionChatHistory(roomId); clearCompanionSession(roomId); }
    serverRef.publish(companionTopic(roomId), JSON.stringify({
      type: "companion_left",
      userId: ws.data.user.sub,
      users,
    }));
    publishCompanionStatus(roomId);
  }
}

export async function handleUpgrade(req: Request, server: Server<WSData>): Promise<Response | undefined> {
  const token = tokenFromWebSocketRequest(req);
  if (!token) return new Response("missing token", { status: 401 });
  const user = await verifyToken(token);
  if (!user) return new Response("invalid token", { status: 401 });

  const protocols = websocketProtocols(req);
  const upgraded = server.upgrade(req, {
    data: { user, roomId: null, companionRoomId: null },
    headers: protocols.includes("lumen.v1") ? { "Sec-WebSocket-Protocol": "lumen.v1" } : undefined,
  });
  if (!upgraded) return new Response("upgrade failed", { status: 500 });
  return undefined;
}

export const websocket = {
  open(_ws: ServerWebSocket<WSData>) {
    wsConnectionCount += 1;
    // Wait for client to send subscribe.
  },

  message(ws: ServerWebSocket<WSData>, raw: string | Buffer) {
    if (raw.length > 145000) return;
    let msg: Record<string, unknown>;
    try {
      const input: unknown = JSON.parse(typeof raw === "string" ? raw : raw.toString());
      if (!input || typeof input !== "object" || Array.isArray(input)) return;
      msg = input as Record<string, unknown>;
    } catch {
      return;
    }

    if (msg.type === "subscribe" && typeof msg.roomId === "string" && /^[a-f0-9]{64}$/.test(msg.roomId)) {
      if (ws.data.roomId === msg.roomId) return;

      // Leave previous room
      if (ws.data.roomId) {
        const prev = ws.data.roomId;
        if (ws.data.companionRoomId === prev) leaveCompanion(ws);
        ws.unsubscribe(prev);
        if (presenceLeave(prev, ws.data.user.sub)) {
          ws.publish(prev, JSON.stringify({ type: "presence_leave", userId: ws.data.user.sub }));
        }
      }

      ws.data.roomId = msg.roomId;
      ws.subscribe(msg.roomId);
      const newToRoom = presenceJoin(msg.roomId, ws.data.user.sub);

      ws.send(JSON.stringify({
        type: "subscribed",
        roomId: msg.roomId,
        presence: presenceList(msg.roomId),
      }));
      ws.send(JSON.stringify({
        type: "companion_status",
        occupied: companionList(msg.roomId).length > 0,
      }));

      if (newToRoom) {
        ws.publish(msg.roomId, JSON.stringify({ type: "presence_join", userId: ws.data.user.sub }));
      }
      return;
    }

    if (msg.type === "companion_join") {
      if (!ws.data.roomId) return;
      const roomId = ws.data.roomId;
      const sendSession = () => {
        ws.send(JSON.stringify({ type: "companion_expression_history", events: expressionHistory(roomId) }));
        ws.send(JSON.stringify({ type: "companion_listening_state", state: listeningState(roomId), serverAt: Date.now() }));
      };
      if (ws.data.companionRoomId === roomId) {
        ws.send(JSON.stringify({
          type: "companion_presence",
          users: companionList(roomId),
        }));
        ws.send(JSON.stringify({
          type: "companion_chat_history",
          messages: pruneCompanionChatHistory(roomId),
        }));
        sendSession();
        return;
      }
      if (ws.data.companionRoomId) leaveCompanion(ws);
      ws.data.companionRoomId = roomId;
      ws.subscribe(companionTopic(roomId));
      const newToCompanion = companionJoin(roomId, ws.data.user.sub);
      const users = companionList(roomId);
      ws.send(JSON.stringify({ type: "companion_presence", users }));
      ws.send(JSON.stringify({
        type: "companion_chat_history",
        messages: pruneCompanionChatHistory(roomId),
      }));
      sendSession();
      if (newToCompanion) {
        ws.publish(companionTopic(roomId), JSON.stringify({
          type: "companion_joined",
          userId: ws.data.user.sub,
          users,
        }));
        publishCompanionStatus(roomId);
      }
      ws.send(JSON.stringify({ type: "companion_status", occupied: true }));
      return;
    }

    if (msg.type === "companion_leave") {
      const roomId = ws.data.companionRoomId;
      leaveCompanion(ws);
      if (roomId) {
        ws.send(JSON.stringify({ type: "companion_status", occupied: companionList(roomId).length > 0 }));
      }
      return;
    }

    if (["companion_expression", "companion_point_seen", "companion_listening"].includes(String(msg.type))) {
      const roomId = ws.data.companionRoomId;
      if (!roomId || roomId !== ws.data.roomId) return;
      const action = msg.type as "companion_expression" | "companion_point_seen" | "companion_listening";
      if (!checkWsRateLimit(action, roomId, ws.data.user.sub)) return;
      const broadcast = (event: unknown) => { const payload = JSON.stringify(event); ws.send(payload); ws.publish(companionTopic(roomId), payload); };
      if (action === "companion_expression") {
        const expression = validateCompanionExpression(msg.expression);
        if (!expression) return;
        const event = { ...expression, id: crypto.randomUUID(), userId: ws.data.user.sub, handle: companionHandle(ws.data.user.sub), at: Date.now() };
        rememberExpression(roomId, event);
        broadcast({ type: "companion_expression", event });
      } else if (action === "companion_point_seen") {
        if (typeof msg.pointId !== "string" || !expressionHistory(roomId).some(x => x.id === msg.pointId && x.kind === "point")) return;
        broadcast({ type: "companion_point_seen", pointId: msg.pointId, userId: ws.data.user.sub, handle: companionHandle(ws.data.user.sub) });
      } else {
        const command = validateListeningCommand(msg.command);
        if (!command) return;
        const state = changeListening(roomId, command, companionHandle(ws.data.user.sub));
        if (!state) { ws.send(JSON.stringify({ type: "companion_listening_state", state: listeningState(roomId), serverAt: Date.now(), error: "Queue full or state changed. Try again." })); return; }
        broadcast({ type: "companion_listening_state", state, serverAt: Date.now() });
      }
      return;
    }

    if (msg.type === "companion_emoji") {
      const roomId = ws.data.companionRoomId;
      if (!roomId || roomId !== ws.data.roomId) return;
      if (!checkWsRateLimit("companion_emoji", roomId, ws.data.user.sub)) return;
      if (!isCompanionEmoji(msg.emoji)) return;
      const edge = msg.edge === "left" || msg.edge === "right" ? msg.edge : null;
      if (!edge) return;
      const y = typeof msg.y === "number" && Number.isFinite(msg.y)
        ? Math.max(0.12, Math.min(0.88, msg.y))
        : 0.5;
      const payload = JSON.stringify({
        type: "companion_emoji",
        userId: ws.data.user.sub,
        emoji: msg.emoji,
        edge,
        y,
        at: Date.now(),
      });
      ws.send(payload);
      ws.publish(companionTopic(roomId), payload);
      return;
    }

    if (msg.type === "companion_chat") {
      const roomId = ws.data.companionRoomId;
      if (!roomId || roomId !== ws.data.roomId) return;
      if (!checkWsRateLimit("companion_chat", roomId, ws.data.user.sub)) return;
      const body = typeof msg.body === "string" ? msg.body.trim().slice(0, 280) : "";
      if (!body) return;
      const message = {
        id: `chat-${Date.now()}-${crypto.randomUUID()}`,
        userId: ws.data.user.sub,
        handle: companionHandle(ws.data.user.sub),
        body,
        at: Date.now(),
      };
      rememberCompanionChat(roomId, message);
      const payload = JSON.stringify({ type: "companion_chat", ...message });
      ws.send(payload);
      ws.publish(companionTopic(roomId), payload);
      return;
    }

    if (msg.type === "ping") {
      ws.send(JSON.stringify({ type: "pong", at: Date.now() }));
      return;
    }
  },

  close(ws: ServerWebSocket<WSData>) {
    wsConnectionCount = Math.max(0, wsConnectionCount - 1);
    leaveCompanion(ws, false);
    if (!ws.data.roomId) return;
    const roomId = ws.data.roomId;
    if (presenceLeave(roomId, ws.data.user.sub) && serverRef) {
      // ws.publish doesn't work on closed sockets; route through the server.
      serverRef.publish(roomId, JSON.stringify({ type: "presence_leave", userId: ws.data.user.sub }));
    }
    ws.data.roomId = null;
  },
};
