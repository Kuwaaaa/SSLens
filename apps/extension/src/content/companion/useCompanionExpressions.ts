import { useCallback, useEffect, useRef, useState } from "react";
import { allowsCompanionEffect, EMPTY_LISTENING, validateExpressionRecord, validateListeningState, type CompanionExpression, type CompanionExpressionRecord, type CompanionListeningState, type EffectsPolicy } from "@lumen/schema";
import type { WsRoomEvent, WsSend } from "../ws/useWsBridge";
import { COMPANION_MUTE_PREFIX, KEY_COMPANION_POLICY, parseCompanionPreferences, saveCompanionMute } from "../../shared/storage";
import { isOwnCompanionEvent } from "../companion-model";

export interface LiveExpression { event: CompanionExpressionRecord; replayId: string; expiresAt: number }
export interface CompanionPointBubble { event: Extract<CompanionExpressionRecord, { kind: "point" }>; id: string }
export interface CompanionPointSeenNotice { pointId: string; handle: string }
export function useCompanionExpressions(active: boolean, currentUserId: string | null = null) {
  const [history, setHistory] = useState<CompanionExpressionRecord[]>([]);
  const [live, setLive] = useState<LiveExpression[]>([]);
  const [policy, updatePolicy] = useState<EffectsPolicy>("all");
  const [muted, setMuted] = useState<string[]>([]);
  const [seen, setSeen] = useState<Record<string, string[]>>({});
  const [pointBubble, setPointBubble] = useState<CompanionPointBubble | null>(null);
  const [pointSeenNotice, setPointSeenNotice] = useState<CompanionPointSeenNotice | null>(null);
  const [listening, setListening] = useState<CompanionListeningState>(EMPTY_LISTENING);
  const [listeningError, setListeningError] = useState("");
  const serverOffset = useRef(0);
  const policyRef = useRef(policy); policyRef.current = policy;
  const mutedRef = useRef(muted); mutedRef.current = muted;
  const selfRef = useRef(currentUserId); selfRef.current = currentUserId;
  const historyRef = useRef(history); historyRef.current = history;
  const preferenceValues = useRef<Record<string, unknown>>({});
  const changedPreferences = useRef(new Set<string>());
  useEffect(() => {
    if (typeof chrome === "undefined" || !chrome.storage?.local) return;
    let disposed = false;
    const values = preferenceValues.current;
    const changed = changedPreferences.current;
    const apply = () => {
      const next = parseCompanionPreferences(values);
      policyRef.current = next.policy; mutedRef.current = next.muted;
      updatePolicy(next.policy); setMuted(next.muted);
    };
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== "local") return;
      let relevant = false;
      for (const [key, change] of Object.entries(changes)) {
        if (key !== KEY_COMPANION_POLICY && !key.startsWith(COMPANION_MUTE_PREFIX)) continue;
        relevant = true;
        changed.add(key); values[key] = change.newValue;
      }
      if (relevant) apply();
    };
    chrome.storage.onChanged.addListener(listener);
    void chrome.storage.local.getKeys().then(keys => chrome.storage.local.get(keys.filter(key => key === KEY_COMPANION_POLICY || key.startsWith(COMPANION_MUTE_PREFIX)))).then(stored => {
      if (disposed) return;
      for (const [key, value] of Object.entries(stored)) if (!changed.has(key)) values[key] = value;
      apply();
    }).catch(error => console.warn("[lumen] Receiver preferences unavailable", error));
    return () => { disposed = true; chrome.storage.onChanged.removeListener(listener); };
  }, []);
  const setPolicy = useCallback((next: EffectsPolicy) => {
    changedPreferences.current.add(KEY_COMPANION_POLICY);
    preferenceValues.current[KEY_COMPANION_POLICY] = next;
    updatePolicy(next); policyRef.current = next;
    if (typeof chrome !== "undefined" && chrome.storage?.local) void chrome.storage.local.set({ [KEY_COMPANION_POLICY]: next }).catch(console.warn);
  }, []);
  const remember = useCallback((events: CompanionExpressionRecord[]) => {
    setHistory(current => [...new Map([...current, ...events].map(x => [x.id, x])).values()].sort((a,b) => a.at-b.at).slice(-30));
  }, []);
  const replay = useCallback((event: CompanionExpressionRecord) => {
    if (!isOwnCompanionEvent(event.userId, selfRef.current) && (!allowsCompanionEffect(policyRef.current, event.kind) || mutedRef.current.includes(event.userId))) return;
    setLive(current => [...current.filter(x => x.event.id !== event.id).slice(-7), { event, replayId: crypto.randomUUID(), expiresAt: Date.now() + (event.kind === "point" ? 45000 : event.kind === "fx" ? event.fx.duration : 1400) }]);
    if (event.kind === "point" && !isOwnCompanionEvent(event.userId, selfRef.current)) setPointBubble({ event, id: event.id });
  }, []);
  const reset = useCallback(() => { setHistory([]); setLive([]); setSeen({}); setPointBubble(null); setPointSeenNotice(null); setListening(EMPTY_LISTENING); setListeningError(""); }, []);
  useEffect(() => {
    if (!pointSeenNotice) return;
    const timer = window.setTimeout(() => setPointSeenNotice(current => current === pointSeenNotice ? null : current), 3200);
    return () => clearTimeout(timer);
  }, [pointSeenNotice]);
  useEffect(() => {
    if (!active) { reset(); return; }
    const timer = window.setInterval(() => setLive(current => current.some(x => x.expiresAt <= Date.now()) ? current.filter(x => x.expiresAt > Date.now()) : current), 250);
    return () => clearInterval(timer);
  }, [active, reset]);
  useEffect(() => { setLive(current => current.filter(x => isOwnCompanionEvent(x.event.userId, currentUserId) || (allowsCompanionEffect(policy, x.event.kind) && !muted.includes(x.event.userId)))); }, [policy, muted, currentUserId]);
  const handleEvent = useCallback((message: WsRoomEvent) => {
    if (message.type === "companion_expression") {
      const event = validateExpressionRecord(message.event);
      if (event) { if (event.kind !== "sticker") remember([event]); replay(event); }
    } else if (message.type === "companion_expression_history" && Array.isArray(message.events)) {
      remember(message.events.map(validateExpressionRecord).filter((x): x is CompanionExpressionRecord => !!x));
    } else if (message.type === "companion_point_seen" && typeof message.pointId === "string" && typeof message.handle === "string") {
      const id = message.pointId, handle = message.handle;
      setSeen(current => ({ ...Object.fromEntries(Object.entries(current).slice(-29)), [id]: [...new Set([...(current[id] ?? []), handle])].slice(-20) }));
      const point = historyRef.current.find(event => event.id === id);
      if (point?.kind === "point" && isOwnCompanionEvent(point.userId, selfRef.current) && typeof message.userId === "string" && !isOwnCompanionEvent(message.userId, selfRef.current)) setPointSeenNotice({ pointId: id, handle });
    } else if (message.type === "companion_listening_state") {
      const state = validateListeningState(message.state);
      if (state && typeof message.serverAt === "number" && Number.isFinite(message.serverAt)) {
        serverOffset.current = message.serverAt - Date.now();
        setListening(current => state.revision >= current.revision ? state : current);
        setListeningError(typeof message.error === "string" ? message.error : "");
      }
    }
  }, [remember, replay]);
  const dismissPoint = useCallback((pointId: string) => setPointBubble(current => current?.id === pointId ? null : current), []);
  const clearPointSeenNotice = useCallback(() => setPointSeenNotice(null), []);
  const sendExpression = useCallback((send: WsSend, connected: boolean, expression: CompanionExpression) => {
    if (active && connected) {
      try { send({ type: "companion_expression", expression }); } catch { /* No local expression is created until delivery. */ }
    }
  }, [active]);
  const toggleMute = useCallback((userId: string) => {
    const next = !mutedRef.current.includes(userId);
    const key = COMPANION_MUTE_PREFIX + userId;
    changedPreferences.current.add(key);
    preferenceValues.current[key] = next;
    mutedRef.current = next ? [...mutedRef.current, userId] : mutedRef.current.filter(x => x !== userId);
    setMuted(mutedRef.current);
    if (typeof chrome !== "undefined" && chrome.storage?.local) void saveCompanionMute(userId, next).catch(console.warn);
  }, []);
  return { history, live, policy, setPolicy, muted, toggleMute, seen, pointBubble, pointSeenNotice, dismissPoint, clearPointSeenNotice, listening, listeningError, serverOffset, handleEvent, reset, replay, sendExpression };
}
