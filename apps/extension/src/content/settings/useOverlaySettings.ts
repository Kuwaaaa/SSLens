import { getMarkerBrushSettings, KEY_MARKER_BRUSH } from "../../shared/storage";
import { setMarkerBrushSettings } from "../../marker";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReadingMode } from "@lumen/schema";

import {
  getReadingMode,
  getMarkerStyle,
  getSiteHidden,
  getTheme,
  getToken,
  getUser,
  KEY_HIDDEN_SITES,
  KEY_READING_MODE,
  KEY_MARKER_STYLE,
  KEY_THEME,
  KEY_TOKEN,
  KEY_USER,
  DEFAULT_READING_MODE,
  normalizeReadingMode,
  normalizeHost,
  setReadingMode as saveReadingMode,
  setMarkerStyle as saveMarkerStyle,
  setTheme as saveTheme,
  type StoredUser,
} from "../../shared/storage";
import { DEFAULT_THEME_ID, normalizeMarkerStyleId, normalizeThemeId, type LumenThemeId, type MarkerStyleId } from "../../theme";
import { applyRuntimeTheme } from "../theme-host";
import { useAuthRejected } from "../../shared/useAuthRejected";

interface UseOverlaySettingsInput {
  url: string;
  canonical: string;
}

export function hostForUrl(input: string): string {
  try {
    return normalizeHost(new URL(input).hostname);
  } catch {
    return normalizeHost(window.location.hostname);
  }
}

export function useOverlaySettings({ url, canonical }: UseOverlaySettingsInput) {
  const siteHost = useMemo(() => hostForUrl(canonical || url), [canonical, url]);
  const [token, setToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<StoredUser | null>(null);
  const [readingMode, setReadingMode] = useState<ReadingMode>(DEFAULT_READING_MODE);
  const [themeId, setThemeId] = useState<LumenThemeId>(DEFAULT_THEME_ID);
  const [markerStyle, setMarkerStyleState] = useState<MarkerStyleId>("inherit");
  const [siteHidden, setSiteHiddenState] = useState(false);
  const [tabHidden, setTabHidden] = useState(false);
  const [settingsReady, setSettingsReady] = useState(false);
  const lumenHidden = siteHidden || tabHidden;
  useEffect(() => {
    let cancelled = false;
    let changed = false;
    const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== "local" || !changes[KEY_MARKER_BRUSH]) return;
      changed = true;
      setMarkerBrushSettings(changes[KEY_MARKER_BRUSH].newValue);
    };
    chrome.storage.onChanged.addListener(handler);
    void getMarkerBrushSettings().then(value => {
      if (!cancelled && !changed) setMarkerBrushSettings(value);
    }).catch(error => console.warn("[lumen] brush settings load failed:", error));
    return () => { cancelled = true; chrome.storage.onChanged.removeListener(handler); };
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getToken(), getUser(), getReadingMode(), getTheme(), getMarkerStyle(), getSiteHidden(siteHost)])
      .then(([nextToken, nextUser, nextMode, nextTheme, nextMarkerStyle, hidden]) => {
        if (cancelled) return;
        setToken(nextToken);
        setCurrentUser(nextUser);
        setReadingMode(nextMode);
        setThemeId(nextTheme);
        setMarkerStyleState(nextMarkerStyle);
        setSiteHiddenState(hidden);
      })
      .catch((err) => {
        console.warn("[lumen] settings load failed:", err);
      })
      .finally(() => {
        if (!cancelled) setSettingsReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [siteHost]);

  useEffect(() => {
    const handler = (changes: Record<string, chrome.storage.StorageChange>) => {
      const tokenChange = changes[KEY_TOKEN];
      if (tokenChange) setToken((tokenChange.newValue as string | undefined) ?? null);
      const userChange = changes[KEY_USER];
      if (userChange) setCurrentUser((userChange.newValue as StoredUser | undefined) ?? null);
      const modeChange = changes[KEY_READING_MODE];
      if (modeChange) setReadingMode(normalizeReadingMode(modeChange.newValue));
      const themeChange = changes[KEY_THEME];
      if (themeChange) setThemeId(normalizeThemeId(themeChange.newValue));
      const markerStyleChange = changes[KEY_MARKER_STYLE];
      if (markerStyleChange) setMarkerStyleState(normalizeMarkerStyleId(markerStyleChange.newValue));
      const hiddenChange = changes[KEY_HIDDEN_SITES];
      if (hiddenChange) {
        const next = (hiddenChange.newValue as Record<string, boolean> | undefined) ?? {};
        setSiteHiddenState(next[siteHost] === true);
      }
    };
    chrome.storage.onChanged.addListener(handler);
    return () => chrome.storage.onChanged.removeListener(handler);
  }, [siteHost]);

  useEffect(() => {
    applyRuntimeTheme(themeId, markerStyle, readingMode);
  }, [themeId, markerStyle, readingMode]);

  const changeReadingMode = useCallback(async (mode: ReadingMode) => {
    await saveReadingMode(mode);
    setReadingMode(mode);
  }, []);

  const changeTheme = useCallback(async (theme: LumenThemeId) => {
    await saveTheme(theme);
    setThemeId(theme);
  }, []);

  const changeMarkerStyle = useCallback(async (style: MarkerStyleId) => {
    await saveMarkerStyle(style);
    setMarkerStyleState(style);
  }, []);

  const hideTab = useCallback(() => {
    setTabHidden(true);
  }, []);

  const restoreTab = useCallback(() => {
    setTabHidden(false);
  }, []);

  const handleAuthRejected = useAuthRejected(token);

  return {
    siteHost,
    token,
    currentUser,
    readingMode,
    themeId,
    markerStyle,
    siteHidden,
    tabHidden,
    settingsReady,
    lumenHidden,
    changeReadingMode,
    changeTheme,
    changeMarkerStyle,
    hideTab,
    restoreTab,
    handleAuthRejected,
  };
}
