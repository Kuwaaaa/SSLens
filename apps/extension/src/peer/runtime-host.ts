import { PeerRuntime, type PeerRuntimeConfig } from "./runtime";

export const PEER_LEASE_MS = 90_000;
export const PEER_SWEEP_MS = 30_000;
interface Entry {
    runtime: PeerRuntime;
    until: number;
    queue: Promise<unknown>;
}

/** Own endpoint lifetimes independently of the service worker's lifetime. */
export class PeerRuntimeHost {
    private entries = new Map<string, Entry>();
    constructor(private emit: (endpoint: string, event: Record<string, unknown>) => void,
        private now = () => Date.now(),
        private create = (emit: (event: Record<string, unknown>) => void) => new PeerRuntime(emit)) { }

    private remove(endpoint: string, entry: Entry) {
        if (this.entries.get(endpoint) !== entry) return;
        this.entries.delete(endpoint);
        entry.runtime.clear();
    }

    command(endpoint: string, action: string, input: Record<string, unknown> = {}): Promise<unknown> {
        this.prune();
        let entry = this.entries.get(endpoint);
        // Cleanup bypasses queued work, so hashing or a stalled negotiation cannot delay it.
        if (action === "clear") {
            if (entry) this.remove(endpoint, entry);
            return Promise.resolve();
        }
        if (!entry) {
            if (action !== "configure") return Promise.reject(new Error("Peer session unavailable"));
            const created: Entry = { runtime: this.create(event => {
                if (this.entries.get(endpoint) === created) this.emit(endpoint, event);
            }), until: this.now() + PEER_LEASE_MS, queue: Promise.resolve() };
            entry = created;
            this.entries.set(endpoint, entry);
        }
        const owner = entry;
        const work = owner.queue.catch(() => {}).then(async () => {
            if (this.entries.get(endpoint) !== owner) throw new Error("Peer session ended");
            let value: unknown;
            if (action === "configure") owner.runtime.configure(input.config as PeerRuntimeConfig);
            else if (action === "signal") await owner.runtime.receive(String(input.from), input.signal as Parameters<PeerRuntime["receive"]>[1]);
            else if (action === "left") owner.runtime.departed(String(input.peer));
            else value = await owner.runtime.command(input.command as Record<string, unknown>);
            if (this.entries.get(endpoint) !== owner) throw new Error("Peer session ended");
            return value;
        });
        owner.queue = work;
        return work;
    }

    renew(endpoints: string[]) {
        // Never revive an expired runtime, even after a delayed heartbeat response.
        this.prune();
        for (const endpoint of endpoints) {
            const entry = this.entries.get(endpoint);
            if (entry) entry.until = this.now() + PEER_LEASE_MS;
        }
    }

    prune() {
        for (const [endpoint, entry] of this.entries) {
            if (entry.until <= this.now()) {
                this.remove(endpoint, entry);
                this.emit(endpoint, { event: "expired" });
            }
            else entry.runtime.prune();
        }
    }
}
