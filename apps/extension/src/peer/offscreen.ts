import { PeerRuntimeHost, PEER_SWEEP_MS } from "./runtime-host";
const host = new PeerRuntimeHost((endpoint, event) => {
    void chrome.runtime.sendMessage({ namespace: "lumen.peer", target: "worker", endpoint, event }).catch(() => {});
});
chrome.runtime.onMessage.addListener((message, _sender, respond) => {
    if (_sender.id !== chrome.runtime.id || _sender.tab || message?.namespace !== "lumen.peer" || message.target !== "offscreen")
        return false;
    const endpoint = String(message.endpoint);
    void host.command(endpoint, message.action, message).then(
        value => respond({ ok: true, value }),
        error => respond({ ok: false, error: error instanceof Error ? error.message : String(error) }));
    return true;
});
let checking = false;
setInterval(() => {
    host.prune();
    if (checking) return;
    checking = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
        const response = await Promise.race([
            chrome.runtime.sendMessage({ namespace: "lumen.peer", target: "worker", action: "leases" }),
            new Promise<undefined>(resolve => { timer = setTimeout(() => resolve(undefined), 5_000); }),
        ]);
        if (Array.isArray(response?.endpoints)) host.renew(response.endpoints.filter((id: unknown): id is string => typeof id === "string"));
    })().catch(() => {}).finally(() => { clearTimeout(timer); checking = false; });
}, PEER_SWEEP_MS);
