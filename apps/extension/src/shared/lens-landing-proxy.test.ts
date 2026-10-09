import { describe, expect, test } from "bun:test";

import { focusLandingOrigin, openLensSourcePage, takePendingLensLanding, type LensLandingRequest } from "./lens-landing-proxy";

async function withBridge(sendMessage: (message: LensLandingRequest) => Promise<unknown>, run: () => Promise<void>) {
  const originalChrome = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  try {
    Object.defineProperty(globalThis, "chrome", { configurable: true, value: { runtime: { sendMessage } } });
    await run();
  } finally {
    if (originalChrome) Object.defineProperty(globalThis, "chrome", originalChrome);
    else Reflect.deleteProperty(globalThis, "chrome");
  }
}

describe("Lens landing message bridge", () => {
  test("sends the source URL unchanged and asks for the sender's tab without supplying a tab id", async () => {
    const messages: LensLandingRequest[] = [];
    const pending = { tabId: 42, lensId: "target", expiresAt: 61_000 };
    await withBridge(async (message) => {
      messages.push(message);
      return { ok: true, value: message.action === "takePending" ? pending : 42 };
    }, async () => {
      await openLensSourcePage("https://example.com/#/route", "target");
      expect(await takePendingLensLanding()).toEqual(pending);
    });
    expect(messages).toEqual([
      { namespace: "lumen.landing", action: "openSourcePage", url: "https://example.com/#/route", lensId: "target" },
      { namespace: "lumen.landing", action: "takePending" },
    ]);
  });

  test("reports missing or failed worker responses", async () => {
    await withBridge(async () => undefined, async () => {
      await expect(takePendingLensLanding()).rejects.toThrow("bridge did not respond");
    });
    await withBridge(async () => ({ ok: false, error: "could not open tab" }), async () => {
      await expect(openLensSourcePage("https://example.com/", "target")).rejects.toThrow("could not open tab");
    });
  });

  test("sends origin context on leave and can focus it from the landing card", async () => {
    const messages: LensLandingRequest[] = [];
    const origin = { tabId: 9, url: "https://origin.example/", title: "Origin" };
    await withBridge(async (message) => { messages.push(message); return { ok: true, value: undefined }; }, async () => {
      await openLensSourcePage("https://source.example/", "target", origin);
      await focusLandingOrigin(origin);
    });
    expect(messages).toEqual([
      { namespace: "lumen.landing", action: "openSourcePage", url: "https://source.example/", lensId: "target", origin },
      { namespace: "lumen.landing", action: "focusOrigin", origin },
    ]);
  });
});
