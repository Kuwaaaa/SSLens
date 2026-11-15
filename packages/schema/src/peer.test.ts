import { describe, expect, test } from "bun:test";
import { validateListeningCommand } from "./companion";
import { PEER_FILE_MAX, validatePeerSignal, validPeerFile } from "./peer";
const id = () => crypto.randomUUID();
const file = { digest: "a".repeat(64), size: 1024, mime: "audio/mpeg", source: id() };
describe("peer transport metadata", () => {
    test("accepts bounded audio without account or filename fields", () => {
        expect(validPeerFile(file)).toBe(true);
        for (const patch of [{ size: 0 }, { size: PEER_FILE_MAX + 1 }, { digest: "no" }, { source: "account" }, { mime: "text/html" }])
            expect(validPeerFile({ ...file, ...patch })).toBe(false);
    });
    test("strips filename and arbitrary payload fields from published metadata", () => {
        expect(validateListeningCommand({action:"add-peer",title:"tape",peer:{...file,filename:"private.mp3",data:"must not relay"}})).toEqual({action:"add-peer",title:"tape",peer:file});
    });
    test("sanitizes routing and rejects ambiguous or oversized signals", () => {
        const route = { target: id(), connection: id(), resource: id() };
        const offer = { ...route, description: { type: "offer" as const, sdp: "test" } };
        expect(validatePeerSignal({ ...offer, from: "forged" })).toEqual(offer);
        expect(validatePeerSignal({ ...route, rejected: true })).toEqual({ ...route, rejected: true });
        for (const value of [{ ...offer, rejected: true }, { ...route }, { ...offer, target: "user" }, { ...offer, description: { type: "offer", sdp: "x".repeat(16001) } }, { ...route, candidate: { candidate: "x", sdpMid: null, sdpMLineIndex: -1 } }])
            expect(validatePeerSignal(value)).toBeNull();
    });
});
