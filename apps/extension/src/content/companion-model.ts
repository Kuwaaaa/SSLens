import type { CompanionChatMessage } from "./types";

export function isCompanionChatMessage(input: unknown): input is CompanionChatMessage {
  if (!input || typeof input !== "object") return false;
  const message = input as Partial<CompanionChatMessage>;
  return (
    typeof message.id === "string" &&
    typeof message.userId === "string" &&
    typeof message.handle === "string" &&
    typeof message.body === "string" &&
    typeof message.at === "number"
  );
}

export function mergeCompanionMessages(
  current: CompanionChatMessage[],
  incoming: CompanionChatMessage[],
  currentUserId: string | null = null,
): CompanionChatMessage[] {
  const byId = new Map<string, CompanionChatMessage>();
  for (const message of current) byId.set(message.id, message);
  for (const message of incoming) {
    const locals = message.delivery ? [] : [...byId.values()].filter(local => local.delivery && local.id !== message.id);
    const sameUser = (local: CompanionChatMessage) => local.userId === message.userId || (!local.userId && message.userId === currentUserId);
    const local = locals.find(local => message.clientId && local.clientId === message.clientId && (sameUser(local) || !local.userId))
      ?? locals.filter(local => local.delivery === "pending" && sameUser(local) && local.body === message.body && message.at >= local.at && message.at - local.at <= 15000).sort((a, b) => a.at - b.at)[0];
    if (local) byId.delete(local.id);
    const existing = byId.get(message.id);
    byId.set(message.id, { ...message, ...(local?.clientId || existing?.clientId ? { clientId: local?.clientId ?? existing?.clientId } : {}) });
  }
  return [...byId.values()]
    .sort((a, b) => a.at - b.at)
    .filter((message, index, all) => message.delivery || index >= all.length - 40);
}

export function expireCompanionSends(messages: CompanionChatMessage[], now: number): CompanionChatMessage[] {
  if (!messages.some(message => message.delivery === "pending" && now - message.at > 10000)) return messages;
  return messages.map(message => message.delivery === "pending" && now - message.at > 10000 ? { ...message, delivery: "failed" } : message);
}

export function failCompanionSend(messages: CompanionChatMessage[], clientId?: string): CompanionChatMessage[] {
  return messages.map(message => message.delivery === "pending" && (!clientId || message.clientId === clientId)
    ? { ...message, delivery: "failed" } : message);
}

export function isOwnCompanionEvent(userId: string | undefined, currentUserId: string | null): boolean {
  return currentUserId !== null && userId === currentUserId;
}

export function companionEffectVisible(userId: string | undefined, currentUserId: string | null, readingMode: string): boolean {
  return isOwnCompanionEvent(userId, currentUserId) || readingMode === "full";
}
