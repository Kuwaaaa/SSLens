import { expect, test } from "bun:test";
import { PEER_CACHE_TTL, PEER_FILE_MAX } from "@lumen/schema";
import { AudioPlaybackCache } from "./audio-cache";

function fixture() {
    let now = 0, serial = 0;
    const revoked: string[] = [];
    const cache = new AudioPlaybackCache(() => now, () => `blob:${++serial}`, url => revoked.push(url));
    return { cache, revoked, expire: () => { now += PEER_CACHE_TTL; } };
}

test("current opted-in audio survives expiry and queue pruning until released", () => {
    const { cache, revoked, expire } = fixture();
    cache.put("a", new Blob(["audio"]));
    const url = cache.get("a");
    cache.retain("track", "a");
    expire(); cache.prune(new Set());
    expect(cache.get("a")).toBe(url);
    expect(revoked).toEqual([]);
    cache.release();
    expect(cache.get("a")).toBeUndefined();
    expect(revoked).toEqual([url!]);
    cache.clear(); cache.release();
    expect(revoked).toHaveLength(1);
});

test("switching resources releases expired audio and cannot repin expired copies", () => {
    const { cache, revoked, expire } = fixture();
    cache.put("a", new Blob(["a"])); cache.put("b", new Blob(["b"]));
    cache.retain("first", "a"); expire();
    cache.retain("second", "b");
    expect(cache.get("a")).toBeUndefined();
    expect(cache.get("b")).toBeUndefined();
    expect(revoked).toHaveLength(2);
});

test("identical imports preserve URL and TTL, and clear revokes retained audio", () => {
    const { cache, revoked, expire } = fixture();
    cache.put("a", new Blob(["a"])); const url = cache.get("a");
    cache.retain("track", "a"); expire();
    cache.put("a", new Blob(["a"]));
    expect(cache.get("a")).toBe(url);
    expect(revoked).toHaveLength(0);
    cache.clear(); cache.clear();
    expect(revoked).toEqual([url!]);
});

test("retained audio still counts against the page memory budget", () => {
    const { cache, expire } = fixture();
    const blob = new Blob([new Uint8Array(PEER_FILE_MAX)]);
    cache.put("a", blob); cache.retain("track", "a"); expire();
    cache.put("b", blob); cache.put("c", blob);
    expect(() => cache.put("d", new Blob(["x"]))).toThrow("full");
    cache.release(); cache.put("d", new Blob(["x"]));
    expect(cache.get("d")).toBeDefined();
    cache.clear();
});
