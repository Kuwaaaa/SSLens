export interface KeptItem {
  lensId: string;
  label: string;
  pageTitle: string;
  url: string;
  roomId: string;
  keptAt: number;
}

export interface KeptStore {
  v: 1;
  items: KeptItem[];
}

export const KEPT_STORE_VERSION = 1 as const;
export const KEPT_STORE_KEY = "lumen.keptShelf";
export const KEPT_STORE_CAP = 500;

export function emptyKeptStore(): KeptStore {
  return { v: KEPT_STORE_VERSION, items: [] };
}

export function parseKeptStore(value: unknown): KeptStore {
  if (!value || typeof value !== "object") return emptyKeptStore();
  const candidate = value as { v?: unknown; items?: unknown };
  if (candidate.v !== KEPT_STORE_VERSION || !Array.isArray(candidate.items)) return emptyKeptStore();
  const items = candidate.items.filter(isKeptItem).sort((left, right) => right.keptAt - left.keptAt).slice(0, KEPT_STORE_CAP);
  return { v: KEPT_STORE_VERSION, items };
}

export function keepItem(store: KeptStore, item: KeptItem): KeptStore {
  const next = store.items.filter((current) => current.lensId !== item.lensId);
  next.unshift({ ...item });
  return { v: KEPT_STORE_VERSION, items: next.slice(0, KEPT_STORE_CAP) };
}

export function removeItem(store: KeptStore, lensId: string): KeptStore {
  return { v: KEPT_STORE_VERSION, items: store.items.filter((item) => item.lensId !== lensId) };
}

export function hasItem(store: KeptStore, lensId: string): boolean {
  return store.items.some((item) => item.lensId === lensId);
}

function isKeptItem(value: unknown): value is KeptItem {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.lensId === "string" && typeof item.label === "string"
    && typeof item.pageTitle === "string" && typeof item.url === "string"
    && typeof item.roomId === "string" && typeof item.keptAt === "number" && Number.isFinite(item.keptAt);
}
