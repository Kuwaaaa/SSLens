import { PEER_FILE_MAX } from "@lumen/schema";
export const FILE_CHUNK = 16 * 1024;
export async function digestBlob(blob: Blob): Promise<string> {
    return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer())), b => b.toString(16).padStart(2, "0")).join("");
}
export class FileReceiver {
    private parts: ArrayBuffer[] = [];
    received = 0;
    constructor(readonly size: number, readonly digest: string, readonly mime: string) {
        if (!Number.isSafeInteger(size) || size <= 0 || size > PEER_FILE_MAX || !/^[a-f0-9]{64}$/.test(digest))
            throw new Error("Invalid file size or digest");
    }
    append(data: unknown) {
        if (!(data instanceof ArrayBuffer) || !data.byteLength || data.byteLength > FILE_CHUNK || this.received + data.byteLength > this.size)
            throw new Error("Invalid file chunk");
        this.parts.push(data);
        this.received += data.byteLength;
    }
    async finish() {
        if (this.received !== this.size)
            throw new Error("Incomplete file");
        const blob = new Blob(this.parts, { type: this.mime });
        this.parts = [];
        if (await digestBlob(blob) !== this.digest)
            throw new Error("Audio integrity check failed");
        return blob;
    }
    clear() { this.parts = []; this.received = 0; }
}
function waitDrain(channel: RTCDataChannel, signal: AbortSignal) {
    if (channel.bufferedAmount <= 256 * 1024)
        return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
        const done = () => { cleanup(); resolve(); };
        const fail = () => { cleanup(); reject(new Error("Transfer cancelled or disconnected")); };
        const timer = setTimeout(fail, 15000);
        const cleanup = () => { clearTimeout(timer); channel.removeEventListener("bufferedamountlow", done); channel.removeEventListener("close", fail); signal.removeEventListener("abort", fail); };
        channel.addEventListener("bufferedamountlow", done, { once: true });
        channel.addEventListener("close", fail, { once: true });
        signal.addEventListener("abort", fail, { once: true });
        if (signal.aborted || channel.readyState !== "open")
            fail();
        else if (channel.bufferedAmount <= channel.bufferedAmountLowThreshold)
            done();
    });
}
export async function sendFile(channel: RTCDataChannel, blob: Blob, signal: AbortSignal) {
    if (!blob.size || blob.size > PEER_FILE_MAX)
        throw new Error("File too large");
    channel.bufferedAmountLowThreshold = 128 * 1024;
    for (let offset = 0; offset < blob.size; offset += FILE_CHUNK) {
        await waitDrain(channel, signal);
        const data = await blob.slice(offset, offset + FILE_CHUNK).arrayBuffer();
        if (signal.aborted || channel.readyState !== "open")
            throw new Error("Transfer cancelled");
        channel.send(data);
    }
    channel.send("complete");
}
export function bytesToBase64(bytes: Uint8Array) { let text = ""; for (const byte of bytes)
    text += String.fromCharCode(byte); return btoa(text); }
export function base64ToBytes(value: string) { if (value.length > FILE_CHUNK * 2)
    throw new Error("Bridge chunk too large"); const text = atob(value); return Uint8Array.from(text, c => c.charCodeAt(0)); }
