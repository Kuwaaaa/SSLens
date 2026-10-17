// Typed wrappers over chrome.storage.local for token, identity, and
// reading mode. Keys are exported so listeners (content scripts, popup)
// can subscribe to changes via chrome.storage.onChanged.

import type { ReadingMode } from "@lumen/schema";
import { DEFAULT_THEME_ID, normalizeThemeId, type LumenThemeId } from "../theme";

export const KEY_TOKEN = "lumen.token";
export const KEY_USER = "lumen.user";
export const KEY_READING_MODE = "lumen.readingMode";
export const KEY_HIDDEN_SITES = "lumen.hiddenSites";
export const KEY_THEME = "lumen.theme";

export interface StoredUser {
  userId: string;
  handle: string;
}

export async function getToken(): Promise<string | null> {
  const r = await chrome.storage.local.get(KEY_TOKEN);
  return (r[KEY_TOKEN] as string | undefined) ?? null;
}

export async function setToken(token: string): Promise<void> {
  await chrome.storage.local.set({ [KEY_TOKEN]: token });
}

export async function getUser(): Promise<StoredUser | null> {
  const r = await chrome.storage.local.get(KEY_USER);
  return (r[KEY_USER] as StoredUser | undefined) ?? null;
}

export async function setUser(user: StoredUser): Promise<void> {
  await chrome.storage.local.set({ [KEY_USER]: user });
}

export async function logout(): Promise<void> {
  await chrome.storage.local.remove([KEY_TOKEN, KEY_USER]);
}

// Bind a rejected request to the account that issued it. A late 401 must not
// remove a token installed by a subsequent login.
export async function logoutIfCurrent(rejectedToken: string | null): Promise<boolean> {
  if (!rejectedToken || await getToken() !== rejectedToken) return false;
  // Chrome storage has no compare-and-swap: a login between this read and
  // removal can still be cleared. This guard only rejects already-stale tokens.
  await logout();
  return true;
}

export async function getReadingMode(): Promise<ReadingMode> {
  const r = await chrome.storage.local.get(KEY_READING_MODE);
  return (r[KEY_READING_MODE] as ReadingMode | undefined) ?? "quiet";
}

export async function setReadingMode(mode: ReadingMode): Promise<void> {
  await chrome.storage.local.set({ [KEY_READING_MODE]: mode });
}

export async function getTheme(): Promise<LumenThemeId> {
  const r = await chrome.storage.local.get(KEY_THEME);
  return normalizeThemeId(r[KEY_THEME] ?? DEFAULT_THEME_ID);
}

export async function setTheme(theme: LumenThemeId): Promise<void> {
  await chrome.storage.local.set({ [KEY_THEME]: normalizeThemeId(theme) });
}

export async function getSiteHidden(host: string): Promise<boolean> {
  const key = normalizeHost(host);
  if (!key) return false;
  const r = await chrome.storage.local.get(KEY_HIDDEN_SITES);
  const hidden = (r[KEY_HIDDEN_SITES] as Record<string, boolean> | undefined) ?? {};
  return hidden[key] === true;
}

export async function setSiteHidden(host: string, value: boolean): Promise<void> {
  const key = normalizeHost(host);
  if (!key) return;
  const r = await chrome.storage.local.get(KEY_HIDDEN_SITES);
  const hidden = { ...((r[KEY_HIDDEN_SITES] as Record<string, boolean> | undefined) ?? {}) };
  if (value) hidden[key] = true;
  else delete hidden[key];
  await chrome.storage.local.set({ [KEY_HIDDEN_SITES]: hidden });
}

export function normalizeHost(host: string): string {
  return host.trim().toLowerCase().replace(/^www\./, "");
}
