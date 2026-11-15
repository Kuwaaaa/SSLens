import { useCallback, useEffect, useRef, useState } from "react";
import { PEER_FILE_MAX, type CompanionListeningState, type ListeningCommand } from "@lumen/schema";
import { FILE_CHUNK, FileReceiver, base64ToBytes, bytesToBase64, digestBlob } from "../../peer/file-transfer";
import { AudioPlaybackCache } from "./audio-cache";
interface Bridge {
    requestPeer: (command: Record<string, unknown>) => Promise<unknown>;
    subscribePeer: (listener: (event: Record<string, unknown>) => void) => () => void;
}
const mimeForFile = (file: File) => {
    const ext = file.name.split(".").pop()?.toLowerCase();
    return ({ mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/wav", m4a: "audio/mp4", aac: "audio/aac", webm: "audio/webm", opus: "audio/opus", flac: "audio/flac" } as Record<string, string>)[ext ?? ""];
};
export function usePeerAudio(state: CompanionListeningState, active: boolean, connected: boolean, bridge: Bridge, publish: (command: ListeningCommand) => void) {
    const [status, setStatus] = useState("");
    const [error, setError] = useState("");
    const [shareError, setShareError] = useState("");
    const [busy, setBusy] = useState(false);
    const [version, setVersion] = useState(0);
    const blobs = useRef(new AudioPlaybackCache());
    const playbackResource = useRef<string | null>(null);
    const desired = useRef<string | null>(null);
    const loading = useRef<string | null>(null);
    const generation = useRef(0);
    const importing = useRef(false);
    const current = useRef(state);
    current.current = state;
    const live = useRef(active && connected);
    live.current = active && connected;
    const { requestPeer, subscribePeer } = bridge;
    const save = useCallback((digest: string, blob: Blob) => {
        blobs.current.put(digest, blob);
        const track = current.current.current;
        if (track?.peer && playbackResource.current === track.id) blobs.current.retain(track.id, track.peer.digest);
        setVersion(x => x + 1);
    }, []);
    const reset = useCallback(() => {
        generation.current++;
        desired.current = null;
        loading.current = null;
        playbackResource.current = null;
        blobs.current.clear();
        setBusy(false);
        setStatus("");
        setError("");
        setShareError("");
        setVersion(x => x + 1);
    }, []);
    useEffect(() => {
        if (!active || !connected) reset();
    }, [active, connected, reset]);
    useEffect(() => () => {
        generation.current++;
        blobs.current.clear();
    }, []);
    useEffect(() => {
        const prune = () => {
            const hashes = new Set([current.current.current, ...current.current.queue].flatMap(track => track?.peer ? [track.peer.digest] : []));
            blobs.current.prune(hashes);
            setVersion(x => x + 1);
        };
        const timer = setInterval(prune, 10000);
        return () => clearInterval(timer);
    }, []);
    const pull = useCallback(async (resource: string) => {
        const track = [current.current.current, ...current.current.queue].find(t => t?.id === resource);
        if (!track?.peer || desired.current !== resource || loading.current === resource || blobs.current.get(track.peer.digest))
            return;
        loading.current = resource;
        const token = generation.current;
        const file = track.peer;
        try {
            const receiver = new FileReceiver(file.size, file.digest, file.mime);
            for (let offset = 0; offset < file.size; offset += FILE_CHUNK) {
                const encoded = await requestPeer({ action: "read", digest: file.digest, offset });
                if (token !== generation.current || !live.current || desired.current !== resource)
                    return;
                receiver.append(base64ToBytes(String(encoded)).buffer as ArrayBuffer);
            }
            const blob = await receiver.finish();
            if (token !== generation.current || desired.current !== resource)
                return;
            save(file.digest, blob);
            setStatus("");
            setError("");
        }
        catch (e) {
            if (token === generation.current && desired.current === resource)
                setError(e instanceof Error ? e.message : String(e));
        }
        finally {
            if (loading.current === resource)
                loading.current = null;
        }
    }, [requestPeer, save]);
    useEffect(() => subscribePeer(event => {
        if (!live.current)
            return;
        if (event.event === "reset") {
            reset();
            return;
        }
        if (event.event === "error" && (!event.resource || event.resource === desired.current)) {
            setError(String(event.error));
            setStatus("");
        }
        if (event.resource !== desired.current)
            return;
        if (event.event === "progress")
            setStatus(`${Math.floor(Number(event.received) / Number(event.total) * 100)}%`);
        if (event.event === "ready")
            void pull(String(event.resource));
    }), [subscribePeer, pull, reset]);
    const cancel = useCallback(() => { const id = desired.current; desired.current = null; loading.current = null; setStatus(""); if (id)
        void requestPeer({ action: "cancel", resource: id }).catch(() => { }); }, [requestPeer]);
    useEffect(() => { cancel(); setError(""); }, [state.current?.id, cancel]);
    const requestCurrent = useCallback(() => {
        const track = current.current.current;
        if (!track?.peer || !live.current)
            return;
        if (blobs.current.get(track.peer.digest))
            return;
        desired.current = track.id;
        setError("");
        setStatus("0%");
        void requestPeer({ action: "fetch", resource: track.id }).catch(e => { if (desired.current === track.id) {
            setError(e instanceof Error ? e.message : String(e));
            setStatus("");
        } });
    }, [requestPeer]);
    const share = useCallback(async (file: File, title: string) => {
        if (importing.current)
            return;
        const mime = mimeForFile(file);
        setShareError("");
        if (!mime || !file.size || file.size > PEER_FILE_MAX) {
            setShareError("Choose an audio file up to 20 MiB.");
            return;
        }
        if (!title.trim() || title.length > 100) {
            setShareError("Enter an audio title (up to 100 characters).");
            return;
        }
        if (!live.current)
            return;
        importing.current = true;
        setBusy(true);
        const token = generation.current;
        let digest = "";
        try {
            const session = await requestPeer({ action: "session" }) as {
                id: string;
                relay: boolean;
            };
            digest = await digestBlob(file);
            if (token !== generation.current)
                return;
            await requestPeer({ action: "import-start", digest, size: file.size, mime });
            for (let offset = 0; offset < file.size; offset += FILE_CHUNK) {
                if (token !== generation.current || !live.current)
                    throw new Error("Sharing cancelled");
                await requestPeer({ action: "import-chunk", digest, data: bytesToBase64(new Uint8Array(await file.slice(offset, offset + FILE_CHUNK).arrayBuffer())) });
            }
            await requestPeer({ action: "import-finish", digest });
            if (token !== generation.current)
                return;
            save(digest, new Blob([file], { type: mime }));
            publish({ action: "add-peer", title: title.trim(), peer: { source: session.id, digest, size: file.size, mime } });
            if (!session.relay)
                setStatus("direct-only");
        }
        catch (e) {
            if (token === generation.current) {
                setShareError(e instanceof Error ? e.message : String(e));
                if (digest)
                    void requestPeer({ action: "discard", digest }).catch(() => { });
            }
        }
        finally {
            importing.current = false;
            if (token === generation.current)
                setBusy(false);
        }
    }, [requestPeer, publish, save]);
    const retainSource = useCallback((resource: string | null) => {
        playbackResource.current = resource;
        const track = current.current.current;
        if (resource && track?.id === resource && track.peer) blobs.current.retain(resource, track.peer.digest);
        else blobs.current.release();
        setVersion(x => x + 1);
    }, []);
    void version;
    const source = state.current?.peer ? blobs.current.get(state.current.peer.digest) : undefined;
    return { share, requestCurrent, cancel, retainSource, source, busy, status, error, shareError };
}
