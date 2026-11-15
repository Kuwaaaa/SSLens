// Imported only by the isolated peer acceptance build, never by the extension.
interface PairEvidence {
  policy: RTCIceTransportPolicy;
  localType?: string;
  remoteType?: string;
  protocol?: string;
  relayProtocol?: string;
  bytesSent: number;
  bytesReceived: number;
  closed: boolean;
}

export function installPeerProbe(forceRelay: boolean) {
  const NativeConnection = globalThis.RTCPeerConnection;
  const connections = new Map<RTCPeerConnection, PairEvidence>();
  const pending = new Set<Promise<void>>();
  async function sample(pc: RTCPeerConnection) {
    const evidence = connections.get(pc)!;
    const stats = await pc.getStats();
    const transport = [...stats.values()].find(item => item.type === "transport" && item.selectedCandidatePairId);
    const pair = transport ? stats.get(transport.selectedCandidatePairId)
      : [...stats.values()].find(item => item.type === "candidate-pair" && item.nominated && item.state === "succeeded");
    if (!pair) return;
    const local = stats.get(pair.localCandidateId), remote = stats.get(pair.remoteCandidateId);
    Object.assign(evidence, {
      localType: local?.candidateType, remoteType: remote?.candidateType,
      protocol: local?.protocol, relayProtocol: local?.relayProtocol,
      bytesSent: Math.max(evidence.bytesSent, pair.bytesSent ?? 0),
      bytesReceived: Math.max(evidence.bytesReceived, pair.bytesReceived ?? 0),
    });
  }
  function capture(pc: RTCPeerConnection) {
    const task = sample(pc).catch(() => {}).finally(() => pending.delete(task));
    pending.add(task);
    return task;
  }
  globalThis.RTCPeerConnection = class extends NativeConnection {
    constructor(config?: RTCConfiguration) {
      const policy = forceRelay ? "relay" : config?.iceTransportPolicy ?? "all";
      super({ ...config, iceTransportPolicy: policy });
      connections.set(this, {policy, bytesSent: 0, bytesReceived: 0, closed: false});
      this.addEventListener("connectionstatechange", () => {
        if (this.connectionState === "connected") void capture(this);
      });
    }
    close() {
      void capture(this);
      connections.get(this)!.closed = true;
      super.close();
    }
  };
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || sender.tab || message?.namespace !== "lumen.peer.qa") return false;
    void (async () => {
      await Promise.all([...connections].filter(([, evidence]) => !evidence.closed).map(([pc]) => capture(pc)));
      await Promise.all([...pending]);
      // Do not export addresses, SDP, usernames or credentials.
      respond([...connections.values()]);
    })();
    return true;
  });
}
