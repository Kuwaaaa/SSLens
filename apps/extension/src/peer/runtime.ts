import type { IceServer, PeerFile, PeerSignal } from "@lumen/schema";
import { PeerCache } from "./cache";
import { PeerConnection, type SignalPayload } from "./connection";
import { FileReceiver, sendFile, bytesToBase64, base64ToBytes, FILE_CHUNK } from "./file-transfer";
export interface PeerRuntimeConfig {
    id: string;
    iceServers: IceServer[];
    resources: Array<{
        id: string;
        peer: PeerFile;
    }>;
}
interface Transfer {
    link: PeerConnection;
    abort: AbortController;
    resource: string;
    peer: string;
    digest: string;
    timer: ReturnType<typeof setTimeout>;
    receiver?: FileReceiver;
    channel?: RTCDataChannel;
}
export class PeerRuntime {
    readonly cache = new PeerCache();
    private config: PeerRuntimeConfig = { id: "", iceServers: [], resources: [] };
    private transfers = new Map<string, Transfer>();
    private prepared = new Map<string, number>();
    private imports = new Map<string, FileReceiver>();
    private importDeadline = 0;
    private generation = 0;
    constructor(private emit: (event: Record<string, unknown>) => void) { }
    configure(config: PeerRuntimeConfig) {
        if (this.config.id && this.config.id !== config.id)
            this.clear();
        this.config = config;
        const resources = new Set(config.resources.map(x => x.id));
        for (const [id, t] of this.transfers)
            if (!resources.has(t.resource))
                this.close(id);
        this.cache.retain(new Set([...config.resources.map(x => x.peer.digest), ...this.imports.keys(), ...this.prepared.keys()]));
    }
    private close(id: string, error?: string) {
        const t = this.transfers.get(id);
        if (!t)
            return;
        this.transfers.delete(id);
        clearTimeout(t.timer);
        t.abort.abort();
        if (t.channel) {
            t.channel.onopen = null;
            t.channel.onmessage = null;
            t.channel.onclose = null;
            t.channel.close();
        }
        t.link.close();
        t.receiver?.clear();
        if (t.receiver)
            this.cache.remove(t.digest);
        if (error)
            this.emit({ event: "error", resource: t.resource, error });
    }
    private make(id: string, remote: string, resource: string) {
        if (this.transfers.size >= 4)
            throw new Error("Too many concurrent transfers");
        const signal = (payload: SignalPayload) => this.emit({ event: "signal", signal: { target: remote, connection: id, resource, ...payload } });
        const link = new PeerConnection(this.config.iceServers, signal, e => this.close(id, e.message));
        const transfer: Transfer = { link, abort: new AbortController(), resource, peer: remote, digest: this.file(resource).digest, timer: setTimeout(() => this.close(id, "Audio transfer timed out. Retry listening."), 120000) };
        this.transfers.set(id, transfer);
        return transfer;
    }
    private file(resource: string) { const file = this.config.resources.find(x => x.id === resource)?.peer; if (!file)
        throw new Error("Audio is no longer in this room"); return file; }
    async receive(from: string, signal: PeerSignal) {
        const file = this.file(signal.resource);
        if (signal.target !== this.config.id || (from !== file.source && this.config.id !== file.source))
            throw new Error("Unauthorized peer");
        let t = this.transfers.get(signal.connection);
        if (signal.rejected) {
            if (t && t.peer === from && t.resource === signal.resource)
                this.close(signal.connection, "Audio source is unavailable or expired. Ask for the file to be shared again.");
            return;
        }
        if (!t) {
            if (signal.description?.type !== "offer" || this.config.id !== file.source)
                return;
            const blob = this.cache.get(file.digest);
            if (!blob || this.transfers.size >= 4) {
                this.emit({ event: "signal", signal: { target: from, connection: signal.connection, resource: signal.resource, rejected: true } });
                return;
            }
            t = this.make(signal.connection, from, signal.resource);
            t.link.pc.ondatachannel = e => {
                if (t!.channel || e.channel.label !== "file" || !e.channel.ordered || e.channel.maxRetransmits !== null || e.channel.maxPacketLifeTime !== null) {
                    e.channel.close();
                    this.close(signal.connection, "Invalid transfer channel");
                    return;
                }
                t!.channel = e.channel;
                e.channel.onmessage = m => { if (m.data === "received")
                    this.close(signal.connection); };
                e.channel.onopen = () => void sendFile(e.channel, blob, t!.abort.signal).catch(err => this.close(signal.connection, String(err)));
                e.channel.onclose = () => this.close(signal.connection);
            };
        }
        if (t.peer !== from || t.resource !== signal.resource)
            throw new Error("Mismatched peer session");
        try {
            await t.link.receive(signal);
        }
        catch (error) {
            this.close(signal.connection, "Invalid peer negotiation");
            this.emit({ event: "signal", signal: { target: from, connection: signal.connection, resource: signal.resource, rejected: true } });
            throw error;
        }
    }
    async fetch(resource: string) {
        const file = this.file(resource);
        if (this.cache.get(file.digest)) {
            this.emit({ event: "ready", resource });
            return;
        }
        if ([...this.transfers.values()].some(t => t.resource === resource && t.receiver))
            return;
        if (file.source === this.config.id)
            throw new Error("Your audio cache expired. Add the file again.");
        this.cache.reserve(file.digest, file.size);
        const id = crypto.randomUUID();
        let t: Transfer;
        try {
            t = this.make(id, file.source, resource);
        }
        catch (e) {
            this.cache.remove(file.digest);
            throw e;
        }
        const receiver = new FileReceiver(file.size, file.digest, file.mime);
        t.receiver = receiver;
        const channel = t.link.pc.createDataChannel("file", { ordered: true });
        t.channel = channel;
        channel.binaryType = "arraybuffer";
        let finishing = false;
        channel.onmessage = e => {
            void (async () => {
                if (finishing)
                    throw new Error("Data after end of file");
                if (e.data === "complete") {
                    finishing = true;
                    const blob = await receiver.finish();
                    if (!this.transfers.has(id))
                        return;
                    this.cache.put(file.digest, blob);
                    t.receiver = undefined;
                    channel.send("received");
                    this.emit({ event: "ready", resource });
                    // Let the acknowledgement flush before closing the connection.
                    setTimeout(() => this.close(id), 250);
                }
                else {
                    receiver.append(e.data);
                    this.emit({ event: "progress", resource, received: receiver.received, total: file.size });
                }
            })().catch(err => this.close(id, err instanceof Error ? err.message : String(err)));
        };
        channel.onclose = () => { if (this.transfers.has(id))
            this.close(id, t.receiver ? "Audio transfer interrupted. Retry listening." : undefined); };
        try {
            await t.link.offer();
        }
        catch (e) {
            this.close(id);
            throw e;
        }
    }
    async command(command: Record<string, unknown>): Promise<unknown> {
        const digest = String(command.digest ?? "");
        if (command.action === "import-start") {
            if (this.imports.size)
                throw new Error("Another audio import is in progress");
            this.cache.reserve(digest, Number(command.size));
            this.importDeadline = Date.now() + 120000;
            try {
                this.imports.set(digest, new FileReceiver(Number(command.size), digest, String(command.mime)));
            }
            catch (e) {
                this.cache.remove(digest);
                throw e;
            }
            return;
        }
        if (command.action === "import-chunk") {
            const r = this.imports.get(digest);
            if (!r)
                throw new Error("Import expired");
            r.append(base64ToBytes(String(command.data)).buffer as ArrayBuffer);
            return;
        }
        if (command.action === "import-finish") {
            const r = this.imports.get(digest);
            if (!r)
                throw new Error("Import expired");
            const generation = this.generation;
            try {
                const blob = await r.finish();
                if (generation !== this.generation || this.imports.get(digest) !== r)
                    throw new Error("Import cancelled");
                this.cache.put(digest, blob);
                this.prepared.set(digest, Date.now() + 30000);
            }
            catch (e) {
                if (this.imports.get(digest) === r) this.cache.remove(digest);
                throw e;
            }
            finally {
                if (this.imports.get(digest) === r) this.imports.delete(digest);
            }
            return;
        }
        if (command.action === "discard") {
            for (const [id, transfer] of this.transfers)
                if (transfer.digest === digest) this.close(id, "Audio was discarded");
            this.imports.get(digest)?.clear();
            this.imports.delete(digest);
            this.prepared.delete(digest);
            this.cache.remove(digest);
            return;
        }
        if (command.action === "fetch") {
            await this.fetch(String(command.resource));
            return;
        }
        if (command.action === "read") {
            const blob = this.cache.get(digest);
            if (!blob)
                throw new Error("Audio cache expired");
            const offset = Number(command.offset);
            if (!Number.isSafeInteger(offset) || offset < 0 || offset >= blob.size)
                throw new Error("Invalid offset");
            return bytesToBase64(new Uint8Array(await blob.slice(offset, offset + FILE_CHUNK).arrayBuffer()));
        }
        if (command.action === "cancel") {
            for (const [id, t] of this.transfers)
                if (t.resource === command.resource)
                    this.close(id);
            return;
        }
        throw new Error("Unknown peer command");
    }
    departed(peer: string) { for (const [id, t] of this.transfers)
        if (t.peer === peer)
            this.close(id, "Audio source left. Retry when available."); }
    prune() { if (this.importDeadline <= Date.now()) {
        for (const [id, r] of this.imports) {
            r.clear();
            this.cache.remove(id);
        }
        this.imports.clear();
    } for (const [id, until] of this.prepared)
        if (until <= Date.now())
            this.prepared.delete(id); this.cache.prune(); for (const [id, t] of this.transfers) {
        const f = this.config.resources.find(x => x.id === t.resource)?.peer;
        if (f?.source === this.config.id && !this.cache.get(f.digest))
            this.close(id, "Audio source expired");
    } }
    clear() { this.generation++; for (const id of [...this.transfers.keys()])
        this.close(id); this.cache.clear(); this.prepared.clear(); for (const r of this.imports.values())
        r.clear(); this.imports.clear(); }
}
