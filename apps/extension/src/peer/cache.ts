import { PEER_CACHE_MAX, PEER_CACHE_TTL, PEER_FILE_MAX } from "@lumen/schema";
/** Memory-only cache with explicit reservation for in-flight transfers. */
export class PeerCache {
    private files = new Map<string, {
        blob: Blob;
        until: number;
    }>();
    private reservations = new Map<string, number>();
    constructor(private now = () => Date.now()) { }
    prune() { for (const [id, item] of this.files)
        if (item.until <= this.now())
            this.files.delete(id); }
    reserve(id: string, size: number) {
        this.prune();
        if (this.reservations.has(id))
            throw new Error("Transfer already in progress");
        if (!Number.isSafeInteger(size) || size <= 0 || size > PEER_FILE_MAX)
            throw new Error("Audio exceeds the 20 MiB limit");
        const used = [...this.files.values()].reduce((n, x) => n + x.blob.size, 0) + [...this.reservations.values()].reduce((a, b) => a + b, 0);
        if (used - (this.files.get(id)?.blob.size ?? 0) + size > PEER_CACHE_MAX)
            throw new Error("Temporary audio cache is full (60 MiB)");
        this.reservations.set(id, size);
    }
    put(id: string, blob: Blob) { if (this.reservations.get(id) !== blob.size)
        throw new Error("Unreserved file"); this.reservations.delete(id); this.files.set(id, { blob, until: this.now() + PEER_CACHE_TTL }); }
    get(id: string) { this.prune(); return this.files.get(id)?.blob; }
    remove(id: string) { this.files.delete(id); this.reservations.delete(id); }
    retain(ids: Set<string>) { for (const id of this.files.keys())
        if (!ids.has(id))
            this.remove(id); }
    clear() { this.files.clear(); this.reservations.clear(); }
}
