import { useCallback, useEffect, useRef, useState } from "react";
import { allowsCompanionEffect, EMPTY_LISTENING, validateExpressionRecord, validateListeningState, type CompanionExpression, type CompanionExpressionRecord, type CompanionListeningState, type EffectsPolicy } from "@lumen/schema";
import type { WsRoomEvent, WsSend } from "../ws/useWsBridge";

export interface LiveExpression { event: CompanionExpressionRecord; replayId: string; expiresAt: number }
export function useCompanionExpressions(active: boolean) {
  const [history, setHistory] = useState<CompanionExpressionRecord[]>([]);
  const [live, setLive] = useState<LiveExpression[]>([]);
  const [policy, setPolicy] = useState<EffectsPolicy>("all");
  const [muted, setMuted] = useState<string[]>([]);
  const [seen, setSeen] = useState<Record<string, string[]>>({});
  const [listening, setListening] = useState<CompanionListeningState>(EMPTY_LISTENING);
  const [listeningError, setListeningError] = useState("");
  const serverOffset = useRef(0);
  const policyRef = useRef(policy); policyRef.current = policy;
  const mutedRef = useRef(muted); mutedRef.current = muted;
  const remember = useCallback((events: CompanionExpressionRecord[]) => {
    setHistory(current => [...new Map([...current, ...events].map(x => [x.id, x])).values()].sort((a,b) => a.at-b.at).slice(-30));
  }, []);
  const replay = useCallback((event: CompanionExpressionRecord) => {
    if (!allowsCompanionEffect(policyRef.current, event.kind) || mutedRef.current.includes(event.userId)) return;
    setLive(current => [...current.filter(x => x.event.id !== event.id).slice(-7), { event, replayId: crypto.randomUUID(), expiresAt: Date.now() + (event.kind === "point" ? 45000 : event.kind === "fx" ? event.fx.duration : 1400) }]);
  }, []);
  const reset = useCallback(() => { setHistory([]); setLive([]); setSeen({}); setListening(EMPTY_LISTENING); setListeningError(""); }, []);
  useEffect(() => {
    if (!active) { reset(); return; }
    const timer = window.setInterval(() => setLive(current => current.some(x => x.expiresAt <= Date.now()) ? current.filter(x => x.expiresAt > Date.now()) : current), 250);
    return () => clearInterval(timer);
  }, [active, reset]);
  useEffect(() => { setLive(current => current.filter(x => allowsCompanionEffect(policy, x.event.kind) && !muted.includes(x.event.userId))); }, [policy, muted]);
  const handleEvent = useCallback((message: WsRoomEvent) => {
    if (message.type === "companion_expression") {
      const event = validateExpressionRecord(message.event);
      if (event) { if (event.kind !== "sticker") remember([event]); replay(event); }
    } else if (message.type === "companion_expression_history" && Array.isArray(message.events)) {
      remember(message.events.map(validateExpressionRecord).filter((x): x is CompanionExpressionRecord => !!x));
    } else if (message.type === "companion_point_seen" && typeof message.pointId === "string" && typeof message.handle === "string") {
      const id = message.pointId, handle = message.handle;
      setSeen(current => ({ ...Object.fromEntries(Object.entries(current).slice(-29)), [id]: [...new Set([...(current[id] ?? []), handle])].slice(-20) }));
    } else if (message.type === "companion_listening_state") {
      const state = validateListeningState(message.state);
      if (state && typeof message.serverAt === "number" && Number.isFinite(message.serverAt)) {
        serverOffset.current = message.serverAt - Date.now();
        setListening(current => state.revision >= current.revision ? state : current);
        setListeningError(typeof message.error === "string" ? message.error : "");
      }
    }
  }, [remember, replay]);
  const sendExpression = useCallback((send: WsSend, connected: boolean, expression: CompanionExpression) => {
    if (active && connected) send({ type: "companion_expression", expression });
  }, [active]);
  const toggleMute = useCallback((userId: string) => setMuted(current => current.includes(userId) ? current.filter(x => x !== userId) : [...current, userId]), []);
  return { history, live, policy, setPolicy, muted, toggleMute, seen, listening, listeningError, serverOffset, handleEvent, reset, replay, sendExpression };
}
