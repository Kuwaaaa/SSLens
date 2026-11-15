import { expect, spyOn, test } from "bun:test";
import { PEER_FILE_MAX } from "@lumen/schema";
import { clearPeerEndpoint } from "./cleanup";
import { PeerRuntime } from "./runtime";
import { PeerRuntimeHost, PEER_LEASE_MS } from "./runtime-host";
import { FileReceiver } from "./file-transfer";
import { PeerConnection } from "./connection";

function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>(done => { resolve = done; });
    return { promise, resolve };
}
const config = { id: "session", iceServers: [], resources: [] };

test("acknowledged cleanup retries errors, negative and missing responses", async () => {
    const messages: Record<string, unknown>[] = [];
    const result = await clearPeerEndpoint("old", async message => {
        messages.push(message);
        if (messages.length === 1) throw new Error("worker stopped");
        if (messages.length === 2) return { ok: false };
        return { ok: true };
    }, 5);
    expect(result).toBe(true);
    expect(messages).toHaveLength(3);
    expect(messages.every(m => m.endpoint === "old" && m.action === "clear")).toBe(true);
    let attempts = 0;
    expect(await clearPeerEndpoint("old", () => { attempts++; return new Promise(() => {}); }, 2)).toBe(false);
    expect(attempts).toBe(3);
    expect(await clearPeerEndpoint("old", async () => undefined, 2)).toBe(false);
});

test("lease expiry clears bytes and reservations, and delayed renewal cannot revive", async () => {
    let now = 0;
    const events: Record<string, unknown>[] = [];
    const runtimes: PeerRuntime[] = [];
    const host = new PeerRuntimeHost((endpoint, event) => events.push({ endpoint, ...event }), () => now, emit => {
        const runtime = new PeerRuntime(emit); runtimes.push(runtime); return runtime;
    });
    await host.command("old", "configure", { config });
    const runtime = runtimes[0]!;
    runtime.cache.reserve("file", 1); runtime.cache.put("file", new Blob(["x"]));
    await host.command("old", "command", { command: { action: "import-start", digest: "a".repeat(64), size: 1, mime: "audio/wav" } });
    now = PEER_LEASE_MS - 1; host.renew(["old"]);
    now += PEER_LEASE_MS - 1; host.prune();
    expect(runtime.cache.get("file")).toBeDefined();
    now++; host.renew(["old"]);
    expect(runtime.cache.get("file")).toBeUndefined();
    expect(events).toEqual([{ endpoint: "old", event: "expired" }]);
    await expect(host.command("old", "command", { command: { action: "read" } })).rejects.toThrow("unavailable");
    for (const id of ["a", "b", "c"]) runtime.cache.reserve(id, PEER_FILE_MAX);
    runtime.clear();
    await host.command("new", "configure", { config });
    await host.command("new", "clear");
    expect(runtimes).toHaveLength(2);
});

test("clear bypasses stalled work and prevents queued commands from recreating state", async () => {
    const gate = deferred<void>();
    const runtime = new PeerRuntime(() => {});
    const command = spyOn(runtime, "command").mockImplementation(async () => { await gate.promise; return "late"; });
    const configure = spyOn(runtime, "configure");
    const clear = spyOn(runtime, "clear");
    const host = new PeerRuntimeHost(() => {}, () => 0, () => runtime);
    await host.command("old", "configure", { config });
    const work = host.command("old", "command", { command: {} }).catch(error => error.message);
    await Promise.resolve(); await Promise.resolve();
    const queued = host.command("old", "configure", { config }).catch(error => error.message);
    await host.command("old", "clear");
    expect(clear).toHaveBeenCalledTimes(1);
    gate.resolve();
    expect(await work).toBe("Peer session ended");
    expect(await queued).toBe("Peer session ended");
    expect(configure).toHaveBeenCalledTimes(1);
    expect(command).toHaveBeenCalledTimes(1);
});

test("disposed runtimes cannot emit late events into a replacement endpoint", async () => {
    const emitters: Array<(event: Record<string, unknown>) => void> = [];
    const events: Record<string, unknown>[] = [];
    const host = new PeerRuntimeHost((_, event) => events.push(event), () => 0, emit => {
        emitters.push(emit); return new PeerRuntime(emit);
    });
    await host.command("same", "configure", { config });
    await host.command("same", "clear");
    await host.command("same", "configure", { config });
    emitters[0]!({ event: "ready", resource: "old" });
    emitters[1]!({ event: "ready", resource: "new" });
    expect(events).toEqual([{ event: "ready", resource: "new" }]);
    await host.command("same", "clear");
});

test("closing during offer creation prevents late negotiation and signaling", async () => {
    const gate = deferred<RTCSessionDescriptionInit>();
    const original = globalThis.RTCPeerConnection;
    let descriptions = 0;
    class Connection {
        createOffer() { return gate.promise; }
        async setLocalDescription() { descriptions++; }
        close() {}
    }
    globalThis.RTCPeerConnection = Connection as unknown as typeof RTCPeerConnection;
    const signals: unknown[] = [];
    const link = new PeerConnection([], signal => signals.push(signal), () => {});
    try {
        const offer = link.offer(); link.close();
        gate.resolve({ type: "offer", sdp: "late" }); await offer;
        expect(descriptions).toBe(0);
        expect(signals).toEqual([]);
    } finally { link.close(); globalThis.RTCPeerConnection = original; }
});

for (const action of ["clear", "discard"] as const) test(`${action} during hashing cannot restore bytes or delete a fresh import`, async () => {
    const gate = deferred<Blob>();
    const finish = spyOn(FileReceiver.prototype, "finish").mockImplementationOnce(() => gate.promise);
    const runtime = new PeerRuntime(() => {}), digest = "a".repeat(64);
    const start = () => runtime.command({ action: "import-start", digest, size: 1, mime: "audio/wav" });
    try {
        await start();
        const pending = runtime.command({ action: "import-finish", digest }).catch(error => error.message);
        if (action === "clear") runtime.clear();
        else await runtime.command({ action, digest });
        await start();
        gate.resolve(new Blob(["x"]));
        expect(await pending).toBe("Import cancelled");
        expect(runtime.cache.get(digest)).toBeUndefined();
        // A fresh receiver and its reservation remain usable after the old finally block.
        await runtime.command({ action: "import-chunk", digest, data: "eA==" });
        expect(() => runtime.cache.reserve(digest, 1)).toThrow("already");
    } finally { finish.mockRestore(); runtime.clear(); }
});
