import type { IceServer, PeerSignal } from "@lumen/schema";
export type SignalPayload = Pick<PeerSignal, "description" | "candidate">;
/** One bounded connection per transfer. No room, identity, file or UI rules here. */
export class PeerConnection {
    readonly pc: RTCPeerConnection;
    private candidates: RTCIceCandidateInit[] = [];
    private closed = false;
    private localSignaled = false;
    private localCandidates: SignalPayload[] = [];
    private timer: ReturnType<typeof setTimeout>;
    constructor(iceServers: IceServer[], private signal: (payload: SignalPayload) => void, readonly failed: (error: Error) => void) {
        this.pc = new RTCPeerConnection({ iceServers });
        this.timer = setTimeout(() => this.abort(new Error("Peer connection timed out")), 30000);
        this.pc.onicecandidate = e => { if (e.candidate && !this.closed) {
            const payload = { candidate: { candidate: e.candidate.candidate, sdpMid: e.candidate.sdpMid, sdpMLineIndex: e.candidate.sdpMLineIndex } };
            if (this.localSignaled)
                this.signal(payload);
            else
                this.localCandidates.push(payload);
        } };
        this.pc.onconnectionstatechange = () => {
            if (this.pc.connectionState === "connected")
                clearTimeout(this.timer);
            if (["failed", "disconnected"].includes(this.pc.connectionState))
                this.abort(new Error("Peer disconnected. Retry the transfer."));
        };
    }
    async offer() { const offer = await this.pc.createOffer(); if (this.closed) return; await this.pc.setLocalDescription(offer); this.publishDescription(); }
    private publishDescription() { if (this.closed) return; const d = this.pc.localDescription!; this.signal({ description: { type: d.type as "offer" | "answer", sdp: d.sdp } }); this.localSignaled = true; for (const c of this.localCandidates.splice(0))
        this.signal(c); }
    async receive(signal: SignalPayload): Promise<void> {
        if (this.closed)
            return;
        if (signal.description) {
            await this.pc.setRemoteDescription(signal.description);
            if (this.closed) return;
            for (const c of this.candidates.splice(0))
                await this.pc.addIceCandidate(c);
            if (signal.description.type === "offer") {
                const answer = await this.pc.createAnswer();
                if (this.closed) return;
                await this.pc.setLocalDescription(answer);
                this.publishDescription();
            }
        }
        else if (signal.candidate) {
            if (this.pc.remoteDescription)
                await this.pc.addIceCandidate(signal.candidate);
            else if (this.candidates.length < 128)
                this.candidates.push(signal.candidate);
            else
                throw new Error("Too many ICE candidates");
        }
    }
    private abort(error: Error) { if (this.closed)
        return; this.close(); this.failed(error); }
    close() { this.closed = true; clearTimeout(this.timer); this.candidates = []; this.localCandidates = []; this.pc.onicecandidate = null; this.pc.onconnectionstatechange = null; this.pc.ondatachannel = null; this.pc.close(); }
}
