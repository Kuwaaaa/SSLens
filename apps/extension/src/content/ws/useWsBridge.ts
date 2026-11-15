import { useCallback, useEffect, useRef, useState } from "react";

import type { WsBridgeEvent } from "../types";
import { decodeWsRoomEvent } from "./ws-events";

export type WsRoomEvent = { type: string; [key: string]: unknown };
export type WsSend = (payload: unknown) => void;

interface UseWsBridgeInput {
  token: string | null;
  roomId: string;
  disabled: boolean;
  onOpen?: (send: WsSend) => void;
  onClose?: () => void;
  onBeforeDisconnect?: (send: WsSend) => void;
  onMessage: (message: WsRoomEvent) => void;
}

export function useWsBridge({
  token,
  roomId,
  disabled,
  onOpen,
  onClose,
  onBeforeDisconnect,
  onMessage,
}: UseWsBridgeInput) {
  const [connected, setConnected] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const peerEvents = useRef(new Set<(event: Record<string,unknown>)=>void>());
  const peerRequests = useRef(new Map<string,{resolve:(value:unknown)=>void;reject:(error:Error)=>void;timer:ReturnType<typeof setTimeout>}>());
  const clearPeerRequests = () => { for(const p of peerRequests.current.values()){clearTimeout(p.timer);p.reject(new Error("Peer bridge disconnected"));}peerRequests.current.clear(); };
  const portRef = useRef<chrome.runtime.Port | null>(null);
  const companionActiveRef = useRef(false);
  const companionVisibilityRef = useRef<"lurk" | "visible">("lurk");
  if (disabled || !token) companionActiveRef.current = false;
  const callbacksRef = useRef({
    onOpen,
    onClose,
    onBeforeDisconnect,
    onMessage,
  });

  useEffect(() => {
    callbacksRef.current = {
      onOpen,
      onClose,
      onBeforeDisconnect,
      onMessage,
    };
  }, [onOpen, onClose, onBeforeDisconnect, onMessage]);

  const send = useCallback<WsSend>((payload: unknown) => {
    const type = (payload as { type?: string })?.type;
    if (type === "companion_join") {
      companionActiveRef.current = true;
      companionVisibilityRef.current = (payload as { visibility?: string }).visibility === "lurk" ? "lurk" : "visible";
    }
    if (type === "companion_leave") companionActiveRef.current = false;
    if (!portRef.current) { setConnected(false); throw new Error("Companion is reconnecting"); }
    try {
      portRef.current.postMessage({ namespace: "lumen.ws", type: "send", payload });
    } catch (error) {
      portRef.current = null;
      setConnected(false);
      clearPeerRequests();
      callbacksRef.current.onClose?.();
      setRetryTick(tick => tick + 1);
      throw error;
    }
  }, []);

  useEffect(() => {
    if (!token || disabled) return;
    setConnected(false);
    const port = chrome.runtime.connect({ name: "lumen.ws" });
    let disposed = false;
    let reconnectTimer: number | null = null;
    portRef.current = port;

    const sendThroughPort: WsSend = (payload) => {
      port.postMessage({ namespace: "lumen.ws", type: "send", payload });
    };

    port.onMessage.addListener((raw: WsBridgeEvent | {namespace:string;type:"peer-response";requestId:string;ok:boolean;value?:unknown;error?:string}) => {
      if(raw.type==="peer-response"){const p=peerRequests.current.get(raw.requestId);if(p){clearTimeout(p.timer);peerRequests.current.delete(raw.requestId);if(raw.ok)p.resolve(raw.value);else p.reject(new Error(raw.error));}return;}
      const event = raw as WsBridgeEvent;
      if (!event || event.namespace !== "lumen.ws") return;
      if (event.type === "open") {
        setConnected(true);
        callbacksRef.current.onOpen?.(sendThroughPort);
        return;
      }
      if (event.type === "error") {
        console.warn(
          "[lumen] WebSocket bridge failed. If HTTP API requests work, check token validity, extension service worker logs, and reverse-proxy Upgrade headers.",
          event.error ?? "",
        );
        return;
      }
      if (event.type === "close") {
        if (event.code !== 1000) {
          console.warn("[lumen] WebSocket closed:", {
            code: event.code,
            reason: event.reason || "(no reason)",
            wasClean: event.wasClean,
          });
        }
        setConnected(false);
        callbacksRef.current.onClose?.();
        return;
      }
      if (event.type !== "message") return;
      const message = decodeWsRoomEvent(event.data);
      if (message?.type === "peer_local") { for(const listener of peerEvents.current)listener(message); return; }
      if (message) callbacksRef.current.onMessage(message);
    });

    port.onDisconnect.addListener(() => {
      if (portRef.current === port) portRef.current = null;
      setConnected(false);
      clearPeerRequests();
      callbacksRef.current.onClose?.();
      if (!disposed) {
        reconnectTimer = window.setTimeout(() => {
          setRetryTick((n) => n + 1);
        }, 1000);
      }
    });

    port.postMessage({ namespace: "lumen.ws", type: "connect", token, roomId, companionActive: companionActiveRef.current, companionVisibility: companionVisibilityRef.current });

    return () => {
      disposed = true;
      clearPeerRequests();
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      callbacksRef.current.onBeforeDisconnect?.(sendThroughPort);
      try {
        port.postMessage({ namespace: "lumen.ws", type: "disconnect" });
        port.disconnect();
      } catch {
        // The extension worker may already be gone during tab teardown.
      }
      if (portRef.current === port) portRef.current = null;
      setConnected(false);
    };
  }, [token, roomId, disabled, retryTick]);

  const requestPeer = useCallback((command:Record<string,unknown>):Promise<unknown> => new Promise((resolve,reject)=>{
    const port=portRef.current;if(!port){reject(new Error("Peer bridge disconnected"));return;}
    const requestId=crypto.randomUUID();
    const timer=setTimeout(()=>{peerRequests.current.delete(requestId);reject(new Error("Peer request timed out"));},30000);
    peerRequests.current.set(requestId,{resolve,reject,timer});
    try{port.postMessage({namespace:"lumen.ws",type:"peer-request",requestId,command});}catch(e){clearTimeout(timer);peerRequests.current.delete(requestId);reject(e);}
  }),[]);
  const subscribePeer = useCallback((listener:(event:Record<string,unknown>)=>void)=>{peerEvents.current.add(listener);return ()=>{peerEvents.current.delete(listener);};},[]);
  return {
    requestPeer, subscribePeer,
    connected,
    send,
  };
}
