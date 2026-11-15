import { PEER_CACHE_MAX, PEER_CACHE_TTL } from "@lumen/schema";

/** Playback URLs have a separate lifetime from the expiring transport copy. */
export class AudioPlaybackCache {
    private files = new Map<string, { url: string; size: number; until: number }>();
    private retained: { resource: string; digest: string } | null = null;
    constructor(private now = () => Date.now(),
        private createUrl = (blob: Blob) => URL.createObjectURL(blob),
        private revokeUrl = (url: string) => URL.revokeObjectURL(url)) { }
    private remove(digest: string) {
        const entry = this.files.get(digest);
        if (entry) this.revokeUrl(entry.url);
        this.files.delete(digest);
    }
    get(digest: string) {
        const entry = this.files.get(digest);
        if (entry && entry.until <= this.now() && this.retained?.digest !== digest) {
            this.remove(digest);
            return undefined;
        }
        return entry?.url;
    }
    put(digest: string, blob: Blob) {
        this.prune();
        // Re-sharing identical bytes must not revoke the currently playing URL.
        if (this.get(digest)) return;
        const used = [...this.files.values()].reduce((sum, entry) => sum + entry.size, 0);
        if (used + blob.size > PEER_CACHE_MAX) throw new Error("Temporary audio cache is full (60 MiB)");
        this.files.set(digest, { url: this.createUrl(blob), size: blob.size, until: this.now() + PEER_CACHE_TTL });
    }
    retain(resource: string, digest: string) {
        if (this.retained?.resource !== resource || this.retained.digest !== digest) this.release();
        if (this.get(digest)) this.retained = { resource, digest };
    }
    release() {
        this.retained = null;
        this.prune();
    }
    prune(allowed?: Set<string>) {
        for (const [digest, entry] of this.files) {
            if (this.retained?.digest === digest) continue;
            if (entry.until <= this.now() || (allowed && !allowed.has(digest))) this.remove(digest);
        }
    }
    clear() {
        this.retained = null;
        for (const digest of this.files.keys()) this.remove(digest);
    }
}
