import { MarkerBrushControls } from "./MarkerBrushSettings";
import { DEFAULT_INTERACTION_BINDINGS, INTERACTION_MODIFIERS, type InteractionBindings } from "./shared/interaction-bindings";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { ReadingMode } from "@lumen/schema";

import { PopupPdfOpen } from "./features/pdf/PopupPdfOpen";

import { redeem } from "./shared/api";
import {
  getInteractionBindings,
  setInteractionBindings,
  getSiteHidden,
  getReadingMode,
  getMarkerStyle,
  getTheme,
  getToken,
  getUser,
  logout,
  normalizeHost,
  setReadingMode as saveReadingMode,
  setMarkerStyle as saveMarkerStyle,
  setSiteHidden,
  setTheme as saveTheme,
  setToken,
  setUser,
  type StoredUser,
} from "./shared/storage";
import { DEFAULT_THEME_ID, LUMEN_THEMES, LUMEN_THEME_IDS, type LumenThemeId, type MarkerStyleId } from "./theme";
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


function Popup() {
  const { locale, setLocale, t } = useLocale();
  const [token, setTok] = useState<string | null>(null);
  const [user, setU] = useState<StoredUser | null>(null);
  const [mode, setMode] = useState<ReadingMode>("full");
  const [bindings, setBindings] = useState<InteractionBindings>(DEFAULT_INTERACTION_BINDINGS);
  const [bindingBusy, setBindingBusy] = useState(false);
  const [bindingError, setBindingError] = useState<string | null>(null);
  const [theme, setTheme] = useState<LumenThemeId>(DEFAULT_THEME_ID);
  const [markerStyle, setMarkerStyleState] = useState<MarkerStyleId>("inherit");
  const [currentHost, setCurrentHost] = useState<string | null>(null);
  const [siteHidden, setSiteHiddenState] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<"appearance" | "interaction">("appearance");
  const settingsTrigger = useRef<HTMLButtonElement>(null);
  const settingsBack = useRef<HTMLButtonElement>(null);
  const previousSettingsOpen = useRef(false);

  useEffect(() => {
    if (settingsOpen === previousSettingsOpen.current) return;
    previousSettingsOpen.current = settingsOpen;
    (settingsOpen ? settingsBack : settingsTrigger).current?.focus();
  }, [settingsOpen]);

  const [handle, setHandle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      const [nextToken, nextUser, nextMode, nextTheme, nextMarkerStyle, nextBindings, tabs] = await Promise.all([
        getToken(),
        getUser(),
        getReadingMode(),
        getTheme(),
        getMarkerStyle(),
        getInteractionBindings(),
        chrome.tabs.query({ active: true, currentWindow: true }),
      ]);
      const host = hostForTabUrl(tabs[0]?.url);
      setTok(nextToken);
      setU(nextUser);
      setMode(nextMode);
      setTheme(nextTheme);
      setMarkerStyleState(nextMarkerStyle);
      setBindings(nextBindings);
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
      const r = await redeem(handle.trim());
      await setToken(r.token);
      await setUser({ userId: r.userId, handle: r.handle });
      setTok(r.token);
      setU({ userId: r.userId, handle: r.handle });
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

  async function onThemeChange(nextTheme: LumenThemeId) {
    await saveTheme(nextTheme);
    setTheme(nextTheme);
    document.documentElement.dataset.lumenTheme = nextTheme;
  }

  async function onMarkerStyleChange(nextStyle: MarkerStyleId) {
    await saveMarkerStyle(nextStyle);
    setMarkerStyleState(nextStyle);
  }

  async function onBindingChange(kind: keyof InteractionBindings, mask: number) {
    const next = { ...bindings, [kind]: { modifiers: INTERACTION_MODIFIERS.filter((_, index) => mask & (1 << index)) } };
    setBindingBusy(true);
    setBindingError(null);
    try { await setInteractionBindings(next); setBindings(next); }
    catch (error) { setBindingError(error instanceof Error ? error.message : String(error)); }
    finally { setBindingBusy(false); }
  }

  const signedIn = Boolean(token && user);

  return (
    <div className={`popup popup-${theme}`} onKeyDown={event => {
      if (event.key === "Escape" && settingsOpen && !event.defaultPrevented) {
        event.preventDefault();
        setSettingsOpen(false);
      }
    }}>
      <header className="popup-hero">
        {settingsOpen ? (
          <button ref={settingsBack} type="button" className="popup-back" onClick={() => setSettingsOpen(false)}>
            <span aria-hidden="true">←</span>{t("popup.back")}
          </button>
        ) : <h1>lumen</h1>}
        <p className="popup-account" title={signedIn ? user!.handle : undefined}>
          {settingsOpen ? t("popup.settings") : signedIn ? t("popup.loggedInAs", { handle: user!.handle }) : t("popup.leaveLens")}
        </p>
      </header>

      <main className="popup-home" hidden={settingsOpen}>
        {signedIn ? (
          <section className="popup-primary" aria-label={t("readingMode.label")}>
            <div className="popup-mode-setting">
              <h2>{t("readingMode.label")}</h2>
              <div className="mode-buttons" role="group" aria-label={t("readingMode.label")}>
                {MODES.map(m => (
                  <button key={m} type="button" className={`mode-btn ${mode === m ? "active" : ""}`}
                    onClick={() => void onModeChange(m)} aria-pressed={mode === m}>
                    {t(`readingMode.${m}` as "readingMode.quiet" | "readingMode.full")}
                  </button>
                ))}
              </div>
            </div>
            {currentHost && (
              <button className={`site-toggle ${siteHidden ? "is-off" : ""}`} type="button"
                aria-pressed={siteHidden} aria-label={t("popup.disableOn", { host: currentHost })}
                onClick={() => void onSiteHiddenChange(!siteHidden)}>
                <span className="popup-site-copy">
                  <span>{t("popup.currentSite")}</span>
                  <small title={currentHost}>{currentHost}</small>
                </span>
                <span className="site-toggle-state"><i aria-hidden="true" />{siteHidden ? t("popup.siteDisabled") : t("popup.siteEnabled")}</span>
              </button>
            )}
          </section>
        ) : (
          <form className="popup-registration" onSubmit={event => { event.preventDefault(); if (!busy) void onRedeem(); }}>
            <p className="hint">{t("popup.chooseHandle")}</p>
            <label htmlFor="popup-handle">{t("popup.handle")}</label>
            <input id="popup-handle" value={handle} onChange={event => setHandle(event.target.value)}
              placeholder={t("popup.handlePlaceholder")} autoComplete="username" />
            <button type="submit" disabled={busy}>{t(busy ? "popup.starting" : "popup.start")}</button>
            {error && <p className="err" role="alert">{error}</p>}
          </form>
        )}
        <div className="popup-document-entry"><PopupPdfOpen /></div>
      </main>

      <main className="settings-panel" id="popup-settings-panel" hidden={!settingsOpen} aria-label={t("popup.settings")}>
        <nav className="settings-nav" aria-label={t("popup.settings")}>
          {(["appearance", "interaction"] as const).map(section => (
            <button key={section} type="button" className={settingsSection === section ? "active" : ""}
              aria-current={settingsSection === section ? "page" : undefined} onClick={() => setSettingsSection(section)}>
              {t(`popup.${section}` as "popup.appearance" | "popup.interaction")}
            </button>
          ))}
        </nav>
        {settingsSection === "appearance" && <section className="popup-settings-group popup-settings-current" aria-labelledby="popup-appearance-heading">
          <h2 id="popup-appearance-heading">{t("popup.appearance")}</h2>
          <label className="popup-setting">
            <span className="popup-setting-label">{t("popup.theme")}</span>
            <select value={theme} onChange={event => void onThemeChange(event.target.value as LumenThemeId)}>
              {LUMEN_THEME_IDS.map(themeId => <option key={themeId} value={themeId}>{LUMEN_THEMES[themeId].label}</option>)}
            </select>
          </label>
          <label className="popup-setting">
            <span className="popup-setting-label">{t("popup.markerStyle")}</span>
            <select value={markerStyle} onChange={event => void onMarkerStyleChange(event.target.value as MarkerStyleId)}>
              <option value="inherit">{t("popup.followSkin", { theme: LUMEN_THEMES[theme].label })}</option>
              <option value="underline">{t("popup.markerUnderline")}</option>
              <option value="brush">{t("popup.markerBrush")}</option>
            </select>
          </label>
          <div className="popup-brush-disclosure">
            <h3>{t("popup.brushTuning")}</h3>
            <MarkerBrushControls theme={theme} />
          </div>
        </section>
        }
        {settingsSection === "interaction" && <section className="popup-settings-group popup-settings-current" aria-labelledby="popup-interaction-heading">
          <h2 id="popup-interaction-heading">{t("popup.interaction")}</h2>
          {(["pageInteraction", "regionSelection"] as const).map(kind => (
            <label className="popup-setting popup-setting-stacked" key={kind}>
              <span className="popup-setting-label">{t(`popup.${kind}`)}</span>
              <select disabled={bindingBusy} aria-describedby={`popup-${kind}-hint`}
                value={INTERACTION_MODIFIERS.reduce((mask, key, index) => mask | (bindings[kind].modifiers.includes(key) ? 1 << index : 0), 0)}
                onChange={event => void onBindingChange(kind, Number(event.target.value))}>
                {Array.from({ length: 16 }, (_, mask) => <option key={mask} value={mask}>
                  {[...INTERACTION_MODIFIERS.filter((_, index) => mask & (1 << index)).map(key => ({ ctrl: "Ctrl", alt: "Alt", shift: "Shift", meta: "Meta / Command" })[key]), t("popup.leftClick")].join(" + ")}
                </option>)}
              </select>
              <small id={`popup-${kind}-hint`}>{t(`popup.${kind}Hint`)}</small>
            </label>
          ))}
          {bindingError && <p className="err" role="alert">{bindingError}</p>}
        </section>}
      </main>

      <footer className="popup-footer">
        <button ref={settingsTrigger} type="button" className="popup-text-button" hidden={settingsOpen}
          aria-controls="popup-settings-panel" aria-expanded={settingsOpen} onClick={() => setSettingsOpen(true)}>
          {t("popup.settings")}<span aria-hidden="true">↗</span>
        </button>
        <label className="footer-locale">
          <span className="sr-only">{t("locale.switchLabel")}</span>
          <select value={locale} onChange={event => void setLocale(event.target.value as typeof locale)} aria-label={t("locale.switchLabel")}>
            {LOCALES.map(option => <option key={option} value={option}>{option === "zh-CN" ? t("locale.zhCN") : t("locale.en")}</option>)}
          </select>
        </label>
        {signedIn && <button type="button" className="popup-text-button" onClick={() => void onLogout()}>{t("popup.logout")}</button>}
      </footer>
    </div>
  );
}

const root = document.getElementById("root");
if (root) createRoot(root).render(<LocaleProvider><Popup /></LocaleProvider>);
