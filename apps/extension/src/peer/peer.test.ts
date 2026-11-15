import { expect, test } from "bun:test";
import { PEER_CACHE_TTL, PEER_FILE_MAX } from "@lumen/schema";
import { PeerCache } from "./cache";
import { FileReceiver, digestBlob, FILE_CHUNK, sendFile, bytesToBase64, base64ToBytes } from "./file-transfer";
test("verifies exact file length and digest, rejecting corruption and overflow", async () => {
    const blob = new Blob([new Uint8Array(FILE_CHUNK + 2).fill(42)]), digest = await digestBlob(blob);
    const receiver = new FileReceiver(blob.size, digest, "audio/wav");
    receiver.append(await blob.slice(0, FILE_CHUNK).arrayBuffer());
    await expect(receiver.finish()).rejects.toThrow("Incomplete");
    receiver.append(await blob.slice(FILE_CHUNK).arrayBuffer());
    expect(await (await receiver.finish()).arrayBuffer()).toEqual(await blob.arrayBuffer());
    expect(() => receiver.append(new ArrayBuffer(1))).toThrow();
    const corrupt = new FileReceiver(1, digest, "audio/wav");
    corrupt.append(new ArrayBuffer(1));
    await expect(corrupt.finish()).rejects.toThrow("integrity");
    expect(() => new FileReceiver(PEER_FILE_MAX + 1, digest, "audio/wav")).toThrow();
    expect(() => new FileReceiver(1, digest, "audio/wav").append(new ArrayBuffer(FILE_CHUNK + 1))).toThrow();
    const bytes = new Uint8Array([0, 128, 255]);
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
});
test("bounds reservations and expires memory without extending reads", () => {
    let now = 0;
    const cache = new PeerCache(() => now), blob = new Blob([new Uint8Array(PEER_FILE_MAX)]);
    for (const id of ["a", "b", "c"]) {
        cache.reserve(id, blob.size);
        cache.put(id, blob);
    }
    expect(() => cache.reserve("d", 1)).toThrow("full");
    cache.reserve("a", blob.size);
    cache.put("a", blob);
    expect(cache.get("a")).toBe(blob);
    now = PEER_CACHE_TTL - 1;
    expect(cache.get("a")).toBe(blob);
    now++;
    expect(cache.get("a")).toBeUndefined();
    cache.reserve("pending", 1);
    expect(() => cache.reserve("pending", 1)).toThrow();
    cache.clear();
    cache.reserve("pending", 1);
    cache.put("pending", new Blob(["x"]));
    cache.retain(new Set());
    expect(cache.get("pending")).toBeUndefined();
});
test("cancels a sender blocked by channel backpressure", async () => {
    class Channel extends EventTarget {
        bufferedAmount = 300000;
        bufferedAmountLowThreshold = 0;
        readyState = "open";
        send() { throw new Error("must not send"); }
    }
    const abort = new AbortController();
    const pending = sendFile(new Channel() as unknown as RTCDataChannel, new Blob(["hello"]), abort.signal);
    abort.abort();
    await expect(pending).rejects.toThrow("cancelled");
});
test("expired sources explicitly reject requests and cannot authorize other resources", async () => {
    const { PeerRuntime } = await import("./runtime");
    const events: Array<Record<string, unknown>> = [];
    const runtime = new PeerRuntime(event => events.push(event));
    const source = crypto.randomUUID(), listener = crypto.randomUUID(), resource = crypto.randomUUID(), connection = crypto.randomUUID();
    runtime.configure({ id: source, iceServers: [], resources: [{ id: resource, peer: { source, digest: "a".repeat(64), size: 10, mime: "audio/mpeg" } }] });
    await runtime.receive(listener, { target: source, connection, resource, description: { type: "offer", sdp: "test" } });
    expect(events).toEqual([{ event: "signal", signal: { target: listener, connection, resource, rejected: true } }]);
    await expect(runtime.receive(listener, { target: source, connection, resource: crypto.randomUUID(), description: { type: "offer", sdp: "test" } })).rejects.toThrow("no longer");
    runtime.clear();
});
test("removing a queued resource releases the receiver's memory reservation", async () => {
    const { PeerRuntime } = await import("./runtime");
    const original = globalThis.RTCPeerConnection;
    class Connection {
        localDescription: unknown;
        createDataChannel() { return { binaryType: "arraybuffer", close() { } }; }
        async createOffer() { return { type: "offer", sdp: "test" }; }
        async setLocalDescription(d: unknown) { this.localDescription = d; }
        close() { }
    }
    globalThis.RTCPeerConnection = Connection as unknown as typeof RTCPeerConnection;
    const runtime = new PeerRuntime(() => { }), id = crypto.randomUUID(), resource = crypto.randomUUID();
    try {
        runtime.configure({ id, iceServers: [], resources: [{ id: resource, peer: { source: crypto.randomUUID(), digest: "a".repeat(64), size: 1, mime: "audio/mpeg" } }] });
        await runtime.fetch(resource);
        runtime.configure({ id, iceServers: [], resources: [] });
        for (const key of ["first", "second", "third"])
            runtime.cache.reserve(key, PEER_FILE_MAX);
    }
    finally {
        runtime.clear();
        globalThis.RTCPeerConnection = original;
    }
});
