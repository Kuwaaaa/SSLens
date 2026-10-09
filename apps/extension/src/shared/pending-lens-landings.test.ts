import { describe, expect, test } from "bun:test";

import { createPendingLensLandingStore, type PendingLensLanding } from "./pending-lens-landings";

function fixture() {
  const saved = new Map<number, PendingLensLanding>();
  const opened: string[] = [];
  let nextTabId = 10;
  let time = 1_000;
  const platform = {
    async openTab(url: string) { opened.push(url); return nextTabId++; },
    async load(tabId: number) { return saved.get(tabId) ?? null; },
    async save(landing: PendingLensLanding) { saved.set(landing.tabId, landing); },
    async remove(tabId: number) { saved.delete(tabId); },
  };
  const clock = () => time;
  return { saved, opened, platform, clock, store: createPendingLensLandingStore(platform, clock), setTime: (next: number) => { time = next; } };
}

describe("pending Lens landings", () => {
  test("opens hash routes and fragment anchors completely unchanged", async () => {
    const { store, opened, saved } = fixture();
    const urls = ["https://example.com/#/route?view=reading", "https://example.com/article#chapter"];
    for (const url of urls) {
      const tabId = await store.open(url, "target");
      expect(saved.get(tabId)).toEqual({ tabId, lensId: "target", expiresAt: 61_000 });
    }
    expect(opened).toEqual(urls);
  });

  test("returns the landing once and only for its own tab", async () => {
    const { store, saved } = fixture();
    const first = await store.open("https://example.com/first", "first-lens");
    const second = await store.open("https://example.com/second", "second-lens");
    expect(await store.take(99)).toBeNull();
    expect((await store.take(first))?.lensId).toBe("first-lens");
    expect(await store.take(first)).toBeNull();
    expect(saved.has(second)).toBe(true);
    expect((await store.take(second))?.lensId).toBe("second-lens");
    expect(saved.size).toBe(0);
  });

  test("round-trips origin context with the one-shot landing", async () => {
    const { store } = fixture();
    const origin = { tabId: 7, url: "https://origin.example/article", title: "Origin article" };
    const tabId = await store.open("https://source.example/article", "target", origin);
    expect(await store.take(tabId)).toEqual({ tabId, lensId: "target", expiresAt: 61_000, origin });
    expect(await store.take(tabId)).toBeNull();
  });

  test("clears expired landings and closed tabs", async () => {
    const { store, saved, setTime } = fixture();
    const tabId = await store.open("https://example.com/", "target");
    setTime(61_000);
    expect(await store.take(tabId)).toBeNull();
    expect(saved.size).toBe(0);
    const closed = await store.open("https://example.com/", "target");
    await store.discard(closed);
    expect(await store.take(closed)).toBeNull();
  });

  test("survives a worker restart through the persisted store", async () => {
    const { store, platform, clock } = fixture();
    const tabId = await store.open("https://example.com/#chapter", "target");
    const restarted = createPendingLensLandingStore(platform, clock);
    expect((await restarted.take(tabId))?.lensId).toBe("target");
    expect(await restarted.take(tabId)).toBeNull();
  });

  test("concurrent consumers cannot claim the same landing twice", async () => {
    const { store } = fixture();
    const tabId = await store.open("https://example.com/", "target");
    const results = await Promise.all([store.take(tabId), store.take(tabId)]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  test("a fast content script waits for the opening tab record to be saved", async () => {
    const { platform, clock } = fixture();
    let finishOpening: (tabId: number) => void = () => undefined;
    let startedOpening: () => void = () => undefined;
    const openingTab = new Promise<number>((resolve) => { finishOpening = resolve; });
    const started = new Promise<void>((resolve) => { startedOpening = resolve; });
    platform.openTab = async () => { startedOpening(); return openingTab; };
    const store = createPendingLensLandingStore(platform, clock);
    const opening = store.open("https://example.com/", "target");
    await started;
    const claiming = store.take(42);
    finishOpening(42);
    await opening;
    expect((await claiming)?.lensId).toBe("target");
  });

  test("a failed operation does not poison later requests", async () => {
    const { store, platform } = fixture();
    const originalOpen = platform.openTab;
    platform.openTab = async () => { throw new Error("tab could not open"); };
    await expect(store.open("https://example.com/", "target")).rejects.toThrow("tab could not open");
    platform.openTab = originalOpen;
    const tabId = await store.open("https://example.com/", "target");
    expect((await store.take(tabId))?.lensId).toBe("target");
  });
});
