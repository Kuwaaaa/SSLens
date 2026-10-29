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
  setToken,
  setUser,
  type StoredUser,
} from "./shared/storage";
import { DEFAULT_THEME_ID, type LumenThemeId } from "./theme";
import { LOCALES, LocaleProvider, useLocale } from "./shared/i18n";

const MODES: ReadingMode[] = ["quiet", "full"];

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
  const { locale, setLocale, t } = useLocale();
  const [token, setTok] = useState<string | null>(null);
  const [user, setU] = useState<StoredUser | null>(null);
  const [mode, setMode] = useState<ReadingMode>("full");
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
      setError(t("popup.handleRequired"));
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
          <p>{t("popup.loggedInAs", { handle: user.handle })}</p>
        </div>

        <div className="popup-setting">
          <span className="popup-setting-label">{t("readingMode.label")}</span>
          <div className="mode-buttons" role="group" aria-label={t("readingMode.label")}>
            {MODES.map((m) => (
              <button
                key={m}
                className={`mode-btn ${mode === m ? "active" : ""}`}
                onClick={() => onModeChange(m)}
                aria-pressed={mode === m}
              >
                {t(`readingMode.${m}` as "readingMode.quiet" | "readingMode.full")}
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
            <span>{t("popup.disableOn", { host: currentHost })}</span>
          </label>
        )}

        <label className="popup-setting">
          <span className="popup-setting-label">{t("locale.switchLabel")}</span>
          <select
            className="popup-select"
            value={locale}
            onChange={event => void setLocale(event.target.value as typeof locale)}
            aria-label={t("locale.switchLabel")}
          >
            {LOCALES.map(option => (
              <option key={option} value={option}>
                {option === "zh-CN" ? t("locale.zhCN") : t("locale.en")}
              </option>
            ))}
          </select>
        </label>

        <button className="secondary" onClick={openPdfReader}>{t("popup.openPdf")}</button>

        <div className="popup-footer">
          <a className="privacy-link" href={`${API_BASE}/privacy`} target="_blank" rel="noreferrer">{t("popup.privacy")}</a>
          <button className="secondary" onClick={onLogout}>{t("popup.logout")}</button>
        </div>
      </div>
    );
  }

  return (
    <div className={`popup popup-${theme}`}>
      <div className="popup-hero">
        <h1>lumen</h1>
        <p>{t("popup.leaveLens")}</p>
      </div>
      <button className="secondary" onClick={openPdfReader}>{t("popup.openPdf")}</button>
      <p className="hint">{t("popup.chooseHandle")}</p>
      <label>{t("popup.handle")}</label>
      <input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder={t("popup.handlePlaceholder")} />
      <label>{t("popup.inviteCode")} <span className="optional">{t("popup.optional")}</span></label>
      <input value={code} onChange={(e) => setCode(e.target.value)} placeholder={t("popup.invitePlaceholder")} />
      <button onClick={onRedeem} disabled={busy}>{busy ? t("popup.starting") : t("popup.start")}</button>
      <a className="privacy-link" href={`${API_BASE}/privacy`} target="_blank" rel="noreferrer">{t("popup.privacy")}</a>
      {error && <p className="err">{error}</p>}
    </div>
  );
}

const root = document.getElementById("root");
if (root) createRoot(root).render(<LocaleProvider><Popup /></LocaleProvider>);
