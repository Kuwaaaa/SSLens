import type { PendingLensLanding } from "./pending-lens-landings";

export type LensLandingRequest =
  | { namespace: "lumen.landing"; action: "openSourcePage"; url: string; lensId: string; origin?: { tabId?: number; url: string; title: string } }
  | { namespace: "lumen.landing"; action: "focusOrigin"; origin: { tabId?: number; url: string; title: string } }
  | { namespace: "lumen.landing"; action: "takePending" };

async function sendLandingMessage<Value>(message: LensLandingRequest): Promise<Value> {
  const response = await chrome.runtime.sendMessage(message) as
    | { ok: true; value: Value }
    | { ok: false; error: string }
    | undefined;
  if (!response) throw new Error("extension landing bridge did not respond");
  if (!response.ok) throw new Error(response.error);
  return response.value;
}

export async function openLensSourcePage(url: string, lensId: string, origin?: { tabId?: number; url: string; title: string }): Promise<void> {
  await sendLandingMessage({ namespace: "lumen.landing", action: "openSourcePage", url, lensId, origin });
}

export function focusLandingOrigin(origin: { tabId?: number; url: string; title: string }): Promise<void> {
  return sendLandingMessage({ namespace: "lumen.landing", action: "focusOrigin", origin });
}

export function takePendingLensLanding(): Promise<PendingLensLanding | null> {
  return sendLandingMessage({ namespace: "lumen.landing", action: "takePending" });
}
