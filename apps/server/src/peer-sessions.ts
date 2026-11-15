import { createHmac } from "node:crypto";
import { validatePeerSignal, type IceServer } from "@lumen/schema";
/** Session registry is independent of Companion; callers supply resource authorization. */
export class PeerSessions<T> {
    private sessions = new Map<string, {
        scope: string;
        owner: T;
        send: (event: unknown) => void;
    }>();
    join(scope: string, owner: T, send: (event: unknown) => void) {
        const id = crypto.randomUUID();
        this.sessions.set(id, { scope, owner, send });
        return id;
    }
    leave(id: string) {
        const entry = this.sessions.get(id);
        if (!entry)
            return;
        this.sessions.delete(id);
        for (const peer of this.sessions.values())
            if (peer.scope === entry.scope)
                peer.send({ type: "peer_left", peer: id });
    }
    relay(from: string, input: unknown, authorize: (resource: string, source: string, target: string) => boolean) {
        const signal = validatePeerSignal(input);
        if (!signal || signal.target === from)
            return false;
        const a = this.sessions.get(from), b = this.sessions.get(signal.target);
        if (!a || !b || a.scope !== b.scope || !authorize(signal.resource, from, signal.target))
            return false;
        b.send({ type: "peer_signal", from, signal });
        return true;
    }
    has(id: string) { return this.sessions.has(id); }
}
export function peerIceConfig(env: Record<string, string | undefined> = process.env, now = Date.now()): {
    iceServers: IceServer[];
    relay: boolean;
    expiresAt: number;
} {
    const iceServers: IceServer[] = [];
    const urls = (env.LUMEN_STUN_URLS ?? "").split(",").map(x => x.trim()).filter(x => /^stuns?:[^\s]+$/.test(x));
    if (urls.length)
        iceServers.push({ urls });
    const turn = (env.LUMEN_TURN_URLS ?? "").split(",").map(x => x.trim()).filter(x => /^turns?:[^\s]+$/.test(x));
    const expiresAt = Math.floor(now / 1000) + 3600;
    if (turn.length && env.LUMEN_TURN_SECRET) {
        const username = `${expiresAt}:${crypto.randomUUID()}`;
        iceServers.push({ urls: turn, username, credential: createHmac("sha1", env.LUMEN_TURN_SECRET).update(username).digest("base64") });
    }
    return { iceServers, relay: !!(turn.length && env.LUMEN_TURN_SECRET), expiresAt: expiresAt * 1000 };
}
