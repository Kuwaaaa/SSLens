/** Bounded, acknowledged teardown. The offscreen lease remains the crash fallback. */
export async function clearPeerEndpoint(endpoint: string,
    send: (message: Record<string, unknown>) => Promise<{ ok?: boolean } | undefined>,
    timeoutMs = 2_000, attempts = 3): Promise<boolean> {
    for (let attempt = 0; attempt < attempts; attempt++) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
            const response = await Promise.race([
                send({ namespace: "lumen.peer", target: "offscreen", endpoint, action: "clear" }),
                new Promise<undefined>(resolve => { timer = setTimeout(() => resolve(undefined), timeoutMs); }),
            ]);
            if (response?.ok === true) return true;
        } catch { /* Retry a lost message or rejected acknowledgement. */ }
        finally { clearTimeout(timer); }
    }
    return false;
}
