// Typed wrappers over chrome.storage.local for token, identity, and
// reading mode. Keys are exported so listeners (content scripts, popup)
// can subscribe to changes via chrome.storage.onChanged.

import type { EffectsPolicy, ReadingMode } from "@lumen/schema";
import { DEFAULT_THEME_ID, normalizeThemeId, type LumenThemeId } from "../theme";

export const KEY_TOKEN = "lumen.token";
export const KEY_USER = "lumen.user";
export const KEY_READING_MODE = "lumen.readingMode";
export const DEFAULT_READING_MODE: ReadingMode = "full";
export const KEY_HIDDEN_SITES = "lumen.hiddenSites";
export const KEY_THEME = "lumen.theme";
export const KEY_LOCALE = "lumen.locale";
export const KEY_COMPANION_POLICY = "lumen.companion.effectsPolicy";
export const COMPANION_MUTE_PREFIX = "lumen.companion.muted.";

export function parseCompanionPreferences(values: Record<string, unknown>): { policy: EffectsPolicy; muted: string[] } {
  const policy = values[KEY_COMPANION_POLICY];
  return {
    policy: policy === "off" || policy === "stickers" ? policy : "all",
    muted: Object.keys(values).filter(key => key.startsWith(COMPANION_MUTE_PREFIX) && values[key] === true).map(key => key.slice(COMPANION_MUTE_PREFIX.length)),
  };
}

export async function saveCompanionMute(userId: string, muted: boolean): Promise<void> {
  await chrome.storage.local.set({ [COMPANION_MUTE_PREFIX + userId]: muted });
}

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

export function normalizeReadingMode(value: unknown): ReadingMode {
  return value === "quiet" || value === "full" ? value : DEFAULT_READING_MODE;
}

export async function getReadingMode(): Promise<ReadingMode> {
  const r = await chrome.storage.local.get(KEY_READING_MODE);
  return normalizeReadingMode(r[KEY_READING_MODE]);
}

export async function setReadingMode(mode: ReadingMode): Promise<void> {
  await chrome.storage.local.set({ [KEY_READING_MODE]: normalizeReadingMode(mode) });
}

export type LumenLocale = "zh-CN" | "en";

export function normalizeLocale(value: unknown): LumenLocale {
  return value === "zh-CN" || value === "en" ? value : "en";
}

export function browserLocale(): LumenLocale {
  const languages = typeof navigator !== "undefined" ? navigator.languages ?? [navigator.language] : [];
  return languages.some(language => language.toLowerCase().startsWith("zh")) ? "zh-CN" : "en";
}

export async function getLocale(): Promise<LumenLocale> {
  const r = await chrome.storage.local.get(KEY_LOCALE);
  if (r[KEY_LOCALE] !== undefined) return normalizeLocale(r[KEY_LOCALE]);
  const next = browserLocale();
  await chrome.storage.local.set({ [KEY_LOCALE]: next });
  return next;
}

export async function setLocale(locale: LumenLocale): Promise<void> {
  await chrome.storage.local.set({ [KEY_LOCALE]: normalizeLocale(locale) });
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
