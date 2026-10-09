import type { KeptItem, KeptStore } from "./kept-store";

type ShelfResponse<T> = { ok: true; value: T } | { ok: false; error: string };

async function shelfMessage<T>(action: string, item?: KeptItem, lensId?: string): Promise<T> {
  const response = await chrome.runtime.sendMessage({ namespace: "lumen.shelf", action, item, lensId }) as ShelfResponse<T>;
  if (!response?.ok) throw new Error(response?.error ?? "kept shelf bridge did not respond");
  return response.value;
}

export const listKept = () => shelfMessage<KeptStore>("list");
export const keepLens = (item: KeptItem) => shelfMessage<KeptStore>("keep", item);
export const removeKept = (lensId: string) => shelfMessage<KeptStore>("remove", undefined, lensId);
export const hasKept = (lensId: string) => shelfMessage<boolean>("has", undefined, lensId);
