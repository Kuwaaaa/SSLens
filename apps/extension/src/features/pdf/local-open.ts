/** A short-lived, same-extension File handoff. No byte buffers or persistent copies. */
const PREFIX = "lumen-pdf-open:";
const TIMEOUT = 30_000;

export async function openLocalPdfReader(file: File): Promise<void> {
  const id = crypto.randomUUID();
  const channel = new BroadcastChannel(PREFIX + id);
  let tabId: number | undefined;
  let timer: ReturnType<typeof setTimeout>;
  let rejectHandoff: (error: Error) => void = () => {};
  const received = new Promise<void>((resolve, reject) => {
    rejectHandoff = reject;
    timer = setTimeout(() => reject(new Error("PDF reader did not receive the file. Please try again.")), TIMEOUT);
    channel.onmessage = ({ data }) => {
      if (data === "ready") channel.postMessage(file);
      if (data === "received") resolve();
    };
  });
  // Observe failures immediately, including while tabs.create is still pending.
  void received.catch(() => {});
  const onRemoved = (id: number) => {
    if (id === tabId) rejectHandoff(new Error("PDF reader was closed before receiving the file."));
  };
  chrome.tabs.onRemoved.addListener(onRemoved);
  try {
    const tab = await chrome.tabs.create({
      url: chrome.runtime.getURL(`pdf.html#local=${id}`), active: false,
    });
    tabId = tab.id;
    await received;
  } catch (error) {
    if (tabId !== undefined) await chrome.tabs.remove(tabId).catch(() => {});
    throw error;
  } finally {
    clearTimeout(timer!);
    channel.close();
    chrome.tabs.onRemoved.removeListener(onRemoved);
  }
}

/** Reader owns the File before activation can dismiss the action popup. */
export function receiveLocalPdf(
  onFile: (file: File) => void,
  onError: (error: Error) => void,
): () => void {
  const id = new URLSearchParams(location.hash.slice(1)).get("local");
  if (!id) return () => {};
  const channel = new BroadcastChannel(PREFIX + id);
  const close = () => {
    clearTimeout(timer); channel.close();
    history.replaceState(null, "", location.pathname + location.search);
  };
  const timer = setTimeout(() => {
    close();
    onError(new Error("The selected PDF is no longer available. Please select it again."));
  }, TIMEOUT);
  channel.onmessage = ({ data }) => {
    if (!(data instanceof File)) return;
    channel.postMessage("received");
    close();
    onFile(data);
    void chrome.tabs.getCurrent().then(tab => {
      if (tab?.id !== undefined) return chrome.tabs.update(tab.id, { active: true });
    }).catch(() => {});
  };
  channel.postMessage("ready");
  return close;
}
