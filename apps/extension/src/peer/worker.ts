import { validPeerFile, type PeerFile, type IceServer } from "@lumen/schema";
import type { PeerRuntimeConfig } from "./runtime";
import { clearPeerEndpoint } from "./cleanup";
let creating: Promise<void> | undefined;
async function ensureOffscreen() {
    if (creating)
        return creating;
    creating = (async () => {
        const contexts = await chrome.runtime.getContexts({ contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT] });
        if (!contexts.length)
            await chrome.offscreen.createDocument({ url: "offscreen.html", reasons: [chrome.offscreen.Reason.WEB_RTC, chrome.offscreen.Reason.BLOBS], justification: "Transfer temporary user-selected audio between opted-in page companions" });
    })().finally(() => { creating = undefined; });
    return creating;
}
const bridges = new Map<string, WorkerPeerBridge>();
chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (message?.namespace !== "lumen.peer" || message.target !== "worker" || sender.url !== chrome.runtime.getURL("offscreen.html"))
        return false;
    if (message.action === "leases") {
        respond({ endpoints: [...bridges].filter(([, bridge]) => bridge.ownsRuntime()).map(([id]) => id) });
        return false;
    }
    bridges.get(message.endpoint)?.runtimeEvent(message.event);
    respond({ ok: true });
    return false;
});
export class WorkerPeerBridge {
    private endpoint = crypto.randomUUID();
    private config: PeerRuntimeConfig = { id: "", iceServers: [], resources: [] };
    private live = false;
    private generation = 0;
    private relay = false;
    private expiresAt = 0;
    private refreshTimer?: ReturnType<typeof setTimeout>;
    constructor(private sendSocket: (payload: unknown) => void, private emit: (event: Record<string, unknown>) => void) { bridges.set(this.endpoint, this); }
    ownsRuntime() { return this.live && !!this.config.id; }
    private clearEndpoint(endpoint: string) {
        void clearPeerEndpoint(endpoint, message => chrome.runtime.sendMessage(message)).then(cleared => {
            if (!cleared) console.warn("[lumen] Peer cleanup was not acknowledged; the offscreen lease will expire.");
        });
    }
    private async call(action: string, extra: Record<string, unknown> = {}) {
        const generation = this.generation, endpoint = this.endpoint;
        await ensureOffscreen();
        if (generation !== this.generation)
            throw new Error("Peer session ended");
        const response = await chrome.runtime.sendMessage({ namespace: "lumen.peer", target: "offscreen", endpoint, action, ...extra });
        if (generation !== this.generation) {
            this.clearEndpoint(endpoint);
            throw new Error("Peer session ended");
        }
        if (!response?.ok)
            throw new Error(response?.error ?? "Peer runtime unavailable");
        return response.value;
    }
    async request(command: Record<string, unknown>) {
        if (!this.config.id)
            throw new Error("Join Companion before sharing audio");
        if (this.expiresAt <= Date.now() + 60000)
            this.sendSocket({ type: "peer_refresh" });
        if (command.action === "session")
            return { id: this.config.id, relay: this.relay };
        if (!this.live) {
            await this.call("configure", { config: this.config });
            this.live = true;
        }
        return this.call("command", { command });
    }
    handle(event: Record<string, unknown>) {
        if (event.type === "peer_session") {
            if (this.config.id && this.config.id !== event.id)
                this.reset();
            this.config = { ...this.config, id: String(event.id), iceServers: event.iceServers as IceServer[] };
            this.relay = event.relay === true;
            this.expiresAt = Number(event.expiresAt);
            clearTimeout(this.refreshTimer);
            if (Number.isFinite(this.expiresAt))
                this.refreshTimer = setTimeout(() => this.sendSocket({ type: "peer_refresh" }), Math.max(10000, this.expiresAt - Date.now() - 60000));
            if (this.live)
                void this.call("configure", { config: this.config }).catch(e => this.error(e));
        }
        else if (event.type === "companion_listening_state") {
            const state = event.state as {
                current?: {
                    id: string;
                    peer?: PeerFile;
                };
                queue?: Array<{
                    id: string;
                    peer?: PeerFile;
                }>;
            };
            this.config.resources = [state?.current, ...(state?.queue ?? [])].filter((x): x is {
                id: string;
                peer: PeerFile;
            } => !!x && validPeerFile(x.peer));
            if (this.live)
                void this.call("configure", { config: this.config }).catch(e => this.error(e));
        }
        else if (event.type === "peer_signal") {
            void (async () => {
                if (!this.config.id) return;
                if (!this.live) {
                await this.call("configure", { config: this.config });
                this.live = true;
            }
                await this.call("signal", { from: event.from, signal: event.signal });
            })().catch(e => this.error(e, (event.signal as {
                resource?: unknown;
            })?.resource));
        }
        else if (event.type === "peer_left") {
            if (this.live)
                void this.call("left", { peer: event.peer }).catch(e => this.error(e));
            this.emit({ event: "left", peer: event.peer });
        }
        else if (event.type === "peer_unavailable") {
            if (this.live)
                void this.call("command", { command: { action: "cancel", resource: event.resource } }).catch(() => { });
            this.emit({ event: "error", resource: event.resource, error: "Audio source is unavailable. Ask for the file to be shared again." });
        }
    }
    private error(e: unknown, resource?: unknown) { this.emit({ event: "error", resource, error: e instanceof Error ? e.message : String(e) }); }
    runtimeEvent(event: Record<string, unknown>) {
        if (!this.config.id)
            return;
        if (event.event === "expired") {
            this.live = false;
            this.emit({ event: "reset" });
            this.emit({ event: "error", error: "Audio session expired. Click listening to retry." });
            return;
        }
        if (event.event === "signal")
            this.sendSocket({ type: "peer_signal", signal: event.signal });
        else
            this.emit(event);
    }
    reset() {
        clearTimeout(this.refreshTimer);
        this.expiresAt = 0;
        this.generation++;
        const endpoint = this.endpoint;
        bridges.delete(endpoint);
        this.endpoint = crypto.randomUUID();
        bridges.set(this.endpoint, this);
        this.clearEndpoint(endpoint);
        this.live = false;
        this.config = { id: "", iceServers: [], resources: [] };
        this.emit({ event: "reset" });
    }
    dispose() {
        this.reset();
        bridges.delete(this.endpoint);
    }
}
