import { WorkerPeerBridge } from "./peer/worker";
// MV3 service worker.
//
// API calls and the room WebSocket live here so HTTPS content pages do not
// directly request the temporary insecure HTTP/WS backend during the no-domain
// beta. Content scripts talk to this worker through chrome.runtime messaging.

import { WebSocket as ReconnectingWS } from "partysocket";
import {
  createLens,
  deleteLens,
  fetchLensesForRoom,
  fetchLensById,
  reportLens,
  toggleReaction,
  updateLensAnchor,
  type CreateLensInput,
} from "./shared/api";
import { WS_BASE } from "./shared/config";
import type { LensAnchor, ReactionKind } from "@lumen/schema";
import { createPendingLensLandingStore, type PendingLensLanding } from "./shared/pending-lens-landings";
import type { LensLandingRequest } from "./shared/lens-landing-proxy";
import { hasItem, keepItem, KEPT_STORE_KEY, parseKeptStore, removeItem, type KeptItem } from "./shared/kept-store";

chrome.runtime.onInstalled.addListener((details) => {
  console.log("[lumen] installed:", details.reason);
});

type ApiRequest =
  | { namespace: "lumen.api"; action: "fetchLensesForRoom"; roomId: string; token: string }
  | { namespace: "lumen.api"; action: "fetchLensById"; lensId: string; token: string }
  | { namespace: "lumen.api"; action: "createLens"; input: CreateLensInput; token: string }
  | { namespace: "lumen.api"; action: "updateLensAnchor"; lensId: string; anchor: LensAnchor; token: string }
  | { namespace: "lumen.api"; action: "deleteLens"; lensId: string; token: string }
  | { namespace: "lumen.api"; action: "toggleReaction"; lensId: string; kind: ReactionKind; token: string }
  | { namespace: "lumen.api"; action: "reportLens"; lensId: string; token: string };

type ApiResponse =
  | { ok: true; value: unknown }
  | { ok: false; error: string };

const landingStorageKey = (tabId: number) => `lumen.pendingLensLanding.${tabId}`;
const pendingLandings = createPendingLensLandingStore({
  async openTab(url) {
    const tab = await chrome.tabs.create({ url });
    if (tab.id === undefined) throw new Error("source tab has no id");
    return tab.id;
  },
  async load(tabId) {
    const key = landingStorageKey(tabId);
    const stored = await chrome.storage.session.get(key);
    return (stored[key] as PendingLensLanding | undefined) ?? null;
  },
  save: (landing) => chrome.storage.session.set({ [landingStorageKey(landing.tabId)]: landing }),
  remove: (tabId) => chrome.storage.session.remove(landingStorageKey(tabId)),
});

chrome.runtime.onMessage.addListener((message: LensLandingRequest, sender, sendResponse: (response: ApiResponse) => void) => {
  if (!message || message.namespace !== "lumen.landing") return false;
  void (async () => {
    try {
      if (sender.tab?.id === undefined || sender.frameId !== 0) throw new Error("landing requests require a top-level tab");
      if (message.action === "openSourcePage") {
        if (typeof message.url !== "string" || typeof message.lensId !== "string" || !message.lensId.trim()) {
          throw new Error("invalid source Lens request");
        }
        const protocol = new URL(message.url).protocol;
        if (protocol !== "http:" && protocol !== "https:") throw new Error("source pages must use HTTP or HTTPS");
        sendResponse({ ok: true, value: await pendingLandings.open(message.url, message.lensId, message.origin ? { ...message.origin, tabId: sender.tab.id, url: sender.tab.url ?? message.origin.url, title: sender.tab.title ?? message.origin.title } : undefined) });
      } else if (message.action === "focusOrigin") {
        if (message.origin.tabId !== undefined) {
          try {
            await chrome.tabs.update(message.origin.tabId, { active: true });
            const tab = await chrome.tabs.get(message.origin.tabId);
            if (tab.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true });
          } catch {
            await chrome.tabs.create({ url: message.origin.url });
          }
        } else {
          await chrome.tabs.create({ url: message.origin.url });
        }
        sendResponse({ ok: true, value: undefined });
      } else if (message.action === "takePending") {
        sendResponse({ ok: true, value: await pendingLandings.take(sender.tab.id) });
      } else {
        throw new Error("unknown landing action");
      }
    } catch (error) {
      sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) });
    }
  })();
  return true;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void pendingLandings.discard(tabId).catch((error) => console.warn("[lumen] landing cleanup failed:", error));
});

chrome.runtime.onMessage.addListener((message: { namespace?: string; action?: string; item?: KeptItem; lensId?: string }, _sender, sendResponse: (response: ApiResponse) => void) => {
  if (message?.namespace !== "lumen.shelf") return false;
  void (async () => {
    try {
      const stored = await chrome.storage.local.get(KEPT_STORE_KEY);
      let shelf = parseKeptStore(stored[KEPT_STORE_KEY]);
      if (message.action === "list") {
        sendResponse({ ok: true, value: shelf });
        return;
      }
      if (message.action === "keep" && message.item) shelf = keepItem(shelf, message.item);
      else if (message.action === "remove" && message.lensId) shelf = removeItem(shelf, message.lensId);
      else if (message.action === "has" && message.lensId) {
        sendResponse({ ok: true, value: hasItem(shelf, message.lensId) });
        return;
      } else throw new Error("invalid kept shelf request");
      await chrome.storage.local.set({ [KEPT_STORE_KEY]: shelf });
      sendResponse({ ok: true, value: shelf });
    } catch (error) {
      sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) });
    }
  })();
  return true;
});

chrome.runtime.onMessage.addListener((message: ApiRequest, _sender, sendResponse: (response: ApiResponse) => void) => {
  if (!message || message.namespace !== "lumen.api") return false;

  void (async () => {
    try {
      switch (message.action) {
        case "fetchLensesForRoom":
          sendResponse({ ok: true, value: await fetchLensesForRoom(message.roomId, message.token) });
          break;
        case "fetchLensById":
          sendResponse({ ok: true, value: await fetchLensById(message.lensId, message.token) });
          break;
        case "createLens":
          sendResponse({ ok: true, value: await createLens(message.input, message.token) });
          break;
        case "updateLensAnchor":
          sendResponse({
            ok: true,
            value: await updateLensAnchor(message.lensId, message.anchor, message.token),
          });
          break;
        case "deleteLens":
          sendResponse({ ok: true, value: await deleteLens(message.lensId, message.token) });
          break;
        case "toggleReaction":
          sendResponse({
            ok: true,
            value: await toggleReaction(message.lensId, message.kind, message.token),
          });
          break;
        case "reportLens":
          sendResponse({ ok: true, value: await reportLens(message.lensId, message.token) });
          break;
        default:
          sendResponse({ ok: false, error: "unknown action" });
      }
    } catch (err) {
      sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  })();

  return true;
});

type WsBridgeRequest =
  | { namespace: "lumen.ws"; type: "connect"; token: string; roomId: string; companionActive?: boolean; companionVisibility?: "lurk" | "visible" }
  | { namespace: "lumen.ws"; type: "send"; payload: unknown }
  | { namespace: "lumen.ws"; type: "disconnect" }
  | { namespace: "lumen.ws"; type: "peer-request"; requestId: string; command: Record<string,unknown> };

type WsBridgeEvent =
  | { namespace: "lumen.ws"; type: "open" }
  | { namespace: "lumen.ws"; type: "close"; code?: number; reason?: string; wasClean?: boolean }
  | { namespace: "lumen.ws"; type: "error"; error?: string }
  | { namespace: "lumen.ws"; type: "message"; data: string }
  | { namespace: "lumen.ws"; type: "peer-response"; requestId: string; ok: boolean; value?: unknown; error?: string };

function isObject(input: unknown): input is Record<string, unknown> {
  return !!input && typeof input === "object";
}

function isValidRoomId(roomId: string): boolean {
  return /^[a-f0-9]{64}$/.test(roomId);
}

function sendPort(port: chrome.runtime.Port, event: WsBridgeEvent) {
  try {
    port.postMessage(event);
  } catch {
    // The tab may have navigated away while an async WS callback was queued.
  }
}

function tokenSubprotocol(token: string): string {
  return `lumen-token.${token}`;
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "lumen.ws") return;

  let ws: ReconnectingWS | null = null;
  let heartbeatId: number | null = null;
  let roomId: string | null = null;
  let companionActive = false;
  let companionVisibility: "lurk" | "visible" = "lurk";

  const peer = new WorkerPeerBridge(sendPayload, event => sendPort(port,{namespace:"lumen.ws",type:"message",data:JSON.stringify({type:"peer_local",...event})}));

  function clearHeartbeat() {
    if (heartbeatId !== null) {
      clearInterval(heartbeatId);
      heartbeatId = null;
    }
  }

  function closeSocket(code = 1000) {
    clearHeartbeat();
    peer.reset();
    if (!ws) return;
    try {
      ws.close(code);
    } catch {
      // Already closed.
    }
    ws = null;
  }

  function sendPayload(payload: unknown) {
    if (!isObject(payload) || typeof payload.type !== "string") return;
    if (payload.type === "companion_join") {
      companionActive = true;
      companionVisibility = payload.visibility === "lurk" ? "lurk" : "visible";
    }
    if (payload.type === "companion_leave") { companionActive = false; peer.reset(); }
    if (!ws || ws.readyState !== 1) {
      if (payload.type === "companion_chat") sendPort(port, { namespace: "lumen.ws", type: "message", data: JSON.stringify({ type: "companion_chat_failed", clientId: payload.clientId }) });
      return;
    }
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      if (payload.type === "companion_chat") {
        sendPort(port, { namespace: "lumen.ws", type: "message", data: JSON.stringify({ type: "companion_chat_failed", clientId: payload.clientId }) });
      }
    }
  }

  function connect(token: string, nextRoomId: string, joined = false, visibility: "lurk" | "visible" = "lurk") {
    if (!token || !isValidRoomId(nextRoomId)) {
      sendPort(port, { namespace: "lumen.ws", type: "error", error: "invalid connect request" });
      return;
    }

    closeSocket();
    roomId = nextRoomId;
    companionActive = joined;
    companionVisibility = visibility;
    ws = new ReconnectingWS(`${WS_BASE}/ws`, [tokenSubprotocol(token), "lumen.v1"]);

    ws.addEventListener("open", () => {
      sendPort(port, { namespace: "lumen.ws", type: "open" });
      sendPayload({ type: "subscribe", roomId });
      if (companionActive) sendPayload({ type: "companion_join", visibility: companionVisibility });
      clearHeartbeat();
      heartbeatId = setInterval(() => {
        sendPayload({ type: "ping" });
      }, 20000) as unknown as number;
    });

    ws.addEventListener("message", (event: MessageEvent) => {
      const data = typeof event.data === "string" ? event.data : "";
      if (data) { try { peer.handle(JSON.parse(data)); } catch { /* Invalid server payload is ignored by peer runtime. */ } }
      if (data) sendPort(port, { namespace: "lumen.ws", type: "message", data });
    });

    ws.addEventListener("error", () => {
      sendPort(port, { namespace: "lumen.ws", type: "error", error: "socket error" });
    });

    ws.addEventListener("close", (event: CloseEvent) => {
      clearHeartbeat();
      peer.reset();
      sendPort(port, {
        namespace: "lumen.ws",
        type: "close",
        code: event.code,
        reason: event.reason,
        wasClean: event.wasClean,
      });
    });
  }

  port.onMessage.addListener((message: WsBridgeRequest) => {
    if (!message || message.namespace !== "lumen.ws") return;
    if (message.type === "connect") {
      connect(message.token, message.roomId, message.companionActive, message.companionVisibility);
    } else if (message.type === "send") {
      sendPayload(message.payload);
    } else if (message.type === "peer-request") {
      void peer.request(message.command).then(value=>sendPort(port,{namespace:"lumen.ws",type:"peer-response",requestId:message.requestId,ok:true,value}),error=>sendPort(port,{namespace:"lumen.ws",type:"peer-response",requestId:message.requestId,ok:false,error:String(error)}));
    } else if (message.type === "disconnect") {
      closeSocket();
    }
  });

  port.onDisconnect.addListener(() => {
    closeSocket();
    peer.dispose();
  });
});
