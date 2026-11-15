/** Transport metadata never contains account identity or file names. */
export const PEER_FILE_MAX = 20 * 1024 * 1024;
export const PEER_CACHE_MAX = 60 * 1024 * 1024;
export const PEER_CACHE_TTL = 30 * 60 * 1000;
export interface PeerFile {
    digest: string;
    size: number;
    mime: string;
    source: string;
}
export interface IceServer {
    urls: string | string[];
    username?: string;
    credential?: string;
}
export type PeerSignal = {
    target: string;
    connection: string;
    resource: string;
    rejected?: true;
    description?: {
        type: "offer" | "answer";
        sdp: string;
    };
    candidate?: {
        candidate: string;
        sdpMid: string | null;
        sdpMLineIndex: number | null;
    };
};
export function validPeerFile(x: unknown): x is PeerFile {
    if (!x || typeof x !== "object")
        return false;
    const v = x as PeerFile;
    return /^[a-f0-9]{64}$/.test(v.digest) && Number.isSafeInteger(v.size) && v.size > 0 && v.size <= PEER_FILE_MAX &&
        ["audio/mpeg", "audio/ogg", "audio/wav", "audio/mp4", "audio/aac", "audio/webm", "audio/opus", "audio/flac"].includes(v.mime) && typeof v.source === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v.source);
}
export function validatePeerSignal(x: unknown): PeerSignal | null {
    if (!x || typeof x !== "object")
        return null;
    const v = x as PeerSignal;
    if (![v.target, v.connection, v.resource].every(s => typeof s === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(s)))
        return null;
    if ([v.description, v.candidate, v.rejected].filter(Boolean).length !== 1)
        return null;
    if (v.rejected !== undefined)
        return v.rejected === true ? { target: v.target, connection: v.connection, resource: v.resource, rejected: true } : null;
    if (v.description) {
        const d = v.description;
        return ["offer", "answer"].includes(d.type) && typeof d.sdp === "string" && d.sdp.length <= 16000 ? { target: v.target, connection: v.connection, resource: v.resource, description: { type: d.type, sdp: d.sdp } } : null;
    }
    const c = v.candidate!;
    return typeof c.candidate === "string" && c.candidate.length <= 2048 && (c.sdpMid === null || typeof c.sdpMid === "string" && c.sdpMid.length <= 64) && (c.sdpMLineIndex === null || Number.isInteger(c.sdpMLineIndex) && c.sdpMLineIndex >= 0 && c.sdpMLineIndex < 32) ? { target: v.target, connection: v.connection, resource: v.resource, candidate: { candidate: c.candidate, sdpMid: c.sdpMid, sdpMLineIndex: c.sdpMLineIndex } } : null;
}
