import { EMPTY_LISTENING, listeningPosition, type CompanionExpressionRecord, type CompanionListeningState, type ListeningCommand } from "@lumen/schema";

// Ephemeral state belongs to the existing page Companion session, not a music room.
const expressions = new Map<string, CompanionExpressionRecord[]>();
const listening = new Map<string, CompanionListeningState>();
const MAX_AGE = 30 * 60 * 1000;
export function expressionHistory(roomId: string, now = Date.now()): CompanionExpressionRecord[] {
  const history = (expressions.get(roomId) ?? []).filter(x => now - x.at < MAX_AGE).slice(-30);
  if (history.length) expressions.set(roomId, history); else expressions.delete(roomId);
  return history;
}
export function rememberExpression(roomId: string, event: CompanionExpressionRecord): void {
  if (event.kind === "sticker") return;
  expressions.set(roomId, [...expressionHistory(roomId, event.at), event].slice(-30));
}
export function listeningState(roomId: string): CompanionListeningState { return listening.get(roomId) ?? { ...EMPTY_LISTENING, queue: [] }; }
export function changeListening(roomId: string, command: ListeningCommand, handle: string, now = Date.now()): CompanionListeningState | null {
  const state = listeningState(roomId);
  if (command.action === "add") {
    if (state.queue.length >= 20) return null;
    const track = { id: crypto.randomUUID(), url: command.url, title: command.title, handle };
    const next = state.current ? { ...state, queue: [...state.queue, track] } : { ...state, current: track, position: 0, playing: false, updatedAt: now };
    next.revision++; listening.set(roomId, next); return next;
  }
  if (command.revision !== state.revision) return null;
  let next: CompanionListeningState;
  if (command.action === "skip") {
    const [current, ...queue] = state.queue;
    next = { ...state, current: current ?? null, queue, position: 0, updatedAt: now, playing: !!current && state.playing };
  } else {
    if (!state.current) return null;
    next = { ...state, position: listeningPosition(state, now), updatedAt: now, playing: command.action === "play" };
  }
  next.revision++; listening.set(roomId, next); return next;
}
export function clearCompanionSession(roomId: string): void { expressions.delete(roomId); listening.delete(roomId); }
export function pruneExpressions(now = Date.now()): void { for (const id of expressions.keys()) expressionHistory(id, now); }
