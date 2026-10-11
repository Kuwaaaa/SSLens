import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { ReadingMode } from "@lumen/schema";

import { redeem } from "./shared/api";
import { API_BASE } from "./shared/config";
import {
  getSiteHidden,
  getReadingMode,
  getTheme,
  getToken,
  getUser,
  logout,
  normalizeHost,
  setReadingMode as saveReadingMode,
  setSiteHidden,
  setTheme as saveTheme,
  setToken,
  setUser,
  type StoredUser,
} from "./shared/storage";
import { DEFAULT_THEME_ID, LUMEN_THEME_IDS, LUMEN_THEMES, type LumenThemeId } from "./theme";

const MODES: ReadingMode[] = ["quiet", "thinking", "full"];

function hostForTabUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return normalizeHost(new URL(url).hostname);
  } catch {
    return null;
  }
}

function openPdfReader() {
  void chrome.tabs.create({ url: chrome.runtime.getURL("pdf.html") });
}

function Popup() {
  const [token, setTok] = useState<string | null>(null);
  const [user, setU] = useState<StoredUser | null>(null);
  const [mode, setMode] = useState<ReadingMode>("quiet");
  const [theme, setTheme] = useState<LumenThemeId>(DEFAULT_THEME_ID);
  const [currentHost, setCurrentHost] = useState<string | null>(null);
  const [siteHidden, setSiteHiddenState] = useState(false);
  const [code, setCode] = useState("");
  const [handle, setHandle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      const [nextToken, nextUser, nextMode, nextTheme, tabs] = await Promise.all([
        getToken(),
        getUser(),
        getReadingMode(),
        getTheme(),
        chrome.tabs.query({ active: true, currentWindow: true }),
      ]);
      const host = hostForTabUrl(tabs[0]?.url);
      setTok(nextToken);
      setU(nextUser);
      setMode(nextMode);
      setTheme(nextTheme);
      document.documentElement.dataset.lumenTheme = nextTheme;
      setCurrentHost(host);
      if (host) setSiteHiddenState(await getSiteHidden(host));
    }
    void load();
  }, []);

  async function onRedeem() {
    if (!handle.trim()) {
      setError("handle required");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await redeem(handle.trim(), code.trim() || undefined);
      await setToken(r.token);
      await setUser({ userId: r.userId, handle: r.handle });
      setTok(r.token);
      setU({ userId: r.userId, handle: r.handle });
      setCode("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function onLogout() {
    await logout();
    setTok(null);
    setU(null);
  }

  async function onModeChange(m: ReadingMode) {
    await saveReadingMode(m);
    setMode(m);
  }

  async function onThemeChange(nextTheme: LumenThemeId) {
    await saveTheme(nextTheme);
    setTheme(nextTheme);
    document.documentElement.dataset.lumenTheme = nextTheme;
  }

  async function onSiteHiddenChange(value: boolean) {
    if (!currentHost) return;
    await setSiteHidden(currentHost, value);
    setSiteHiddenState(value);
  }

  if (token && user) {
    return (
      <div className={`popup popup-${theme}`}>
        <div className="popup-hero">
          <h1>lumen</h1>
          <p>Logged in as <strong>{user.handle}</strong></p>
        </div>

        <div className="popup-setting">
          <span className="popup-setting-label">Reading mode</span>
          <div className="mode-buttons" role="group" aria-label="Reading mode">
            {MODES.map((m) => (
              <button
                key={m}
                className={`mode-btn ${mode === m ? "active" : ""}`}
                onClick={() => onModeChange(m)}
                aria-pressed={mode === m}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="popup-setting">
          <span className="popup-setting-label">UI skin</span>
          <div className="theme-buttons" role="group" aria-label="UI skin">
            {LUMEN_THEME_IDS.map((id) => (
              <button
                key={id}
                className={`theme-btn ${theme === id ? "active" : ""}`}
                onClick={() => onThemeChange(id)}
                aria-pressed={theme === id}
              >
                <span className="theme-swatch" aria-hidden="true" data-theme={id} />
                <span>{LUMEN_THEMES[id].label}</span>
              </button>
            ))}
          </div>
        </div>

        {currentHost && (
          <label className="site-toggle">
            <input
              type="checkbox"
              checked={siteHidden}
              onChange={(e) => void onSiteHiddenChange(e.currentTarget.checked)}
            />
            <span>Disable lumen on {currentHost}</span>
          </label>
        )}

        <button className="secondary" onClick={openPdfReader}>Open PDF reader</button>

        <div className="popup-footer">
          <a className="privacy-link" href={`${API_BASE}/privacy`} target="_blank" rel="noreferrer">Privacy</a>
          <button className="secondary" onClick={onLogout}>Log out</button>
        </div>
      </div>
    );
  }

  return (
    <div className={`popup popup-${theme}`}>
      <div className="popup-hero">
        <h1>lumen</h1>
        <p>Leave a lens on the page.</p>
      </div>
      <button className="secondary" onClick={openPdfReader}>Open PDF reader</button>
      <p className="hint">Choose a handle to start.</p>
      <label>Handle</label>
      <input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="e.g. alice" />
      <label>Invite code <span className="optional">optional</span></label>
      <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="leave blank" />
      <button onClick={onRedeem} disabled={busy}>{busy ? "Starting..." : "Start"}</button>
      <a className="privacy-link" href={`${API_BASE}/privacy`} target="_blank" rel="noreferrer">Privacy</a>
      {error && <p className="err">{error}</p>}
    </div>
  );
}

const root = document.getElementById("root");
if (root) createRoot(root).render(<Popup />);
