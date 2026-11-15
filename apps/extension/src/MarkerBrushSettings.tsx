import { useEffect, useRef, useState } from "react";
import { DEFAULT_MARKER_BRUSH_SETTINGS, FORK_CONTROLS, INK_CONTROLS, normalizeMarkerBrushSettings, type MarkerBrushSettings } from "./marker-brush";
import { getMarkerBrushSettings, setMarkerBrushSettings } from "./shared/storage";
import { useLocale } from "./shared/i18n";
import { drawFork } from "./marker-brush-fork";
import { drawInk } from "./marker-brush-ink";
import { resolveMarkerSkin } from "./marker-skins";
import { resolveMarkerPalette, type LumenThemeId } from "./theme";

export function MarkerBrushControls({ theme }: { theme: LumenThemeId }): JSX.Element {
  const { locale, t } = useLocale();
  const zh = locale === "zh-CN";
  const [value, setValue] = useState(DEFAULT_MARKER_BRUSH_SETTINGS);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const current = useRef(value);
  const preview = useRef<SVGSVGElement>(null);
  const canRedrawText = resolveMarkerSkin(true, value.variant).replacesText;
  useEffect(() => {
    let active = true;
    void getMarkerBrushSettings().then(next => {
      if (!active) return;
      current.current = next; setValue(next); setReady(true);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);
  function change(patch: Partial<MarkerBrushSettings>) {
    const next = normalizeMarkerBrushSettings({ ...current.current, ...patch });
    current.current = next; setValue(next); setFailed(false);
    // Dispatch every input immediately, so closing the popup cannot discard a debounce.
    void setMarkerBrushSettings(next).catch(() => setFailed(true));
  }
  useEffect(() => {
    const root = preview.current;
    if (!root) return;
    root.replaceChildren();
    const palette = resolveMarkerPalette(theme, "brush");
    if (value.variant === "lettering") {
      const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
      text.setAttribute("x", "8"); text.setAttribute("y", "30"); text.setAttribute("fill", "currentColor");
      text.setAttribute("font-size", "18"); text.textContent = "A little ink on the page"; root.appendChild(text);
      const line = document.createElementNS("http://www.w3.org/2000/svg", "path");
      line.setAttribute("d", "M8 36 Q128 33 248 36"); line.setAttribute("fill", "none");
      line.setAttribute("stroke", palette.primary); line.setAttribute("stroke-width", "2"); root.appendChild(line);
    } else if (value.variant === "fork") {
      drawFork(root, [{ x: 8, y: 12, w: 240, h: 22 }], { q: "A little ink on the page", n: 1 }, value.fork, palette.primary, palette.brushHighlight, 32);
      const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
      text.setAttribute("x", "8"); text.setAttribute("y", "30"); text.setAttribute("fill", "currentColor");
      text.setAttribute("font-size", "18"); text.textContent = "A little ink on the page"; root.appendChild(text);
    } else if (!value.redrawText) {
      const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
      text.setAttribute("x", "8"); text.setAttribute("y", "30"); text.setAttribute("fill", "currentColor");
      text.setAttribute("font-size", "18"); text.textContent = "A little ink on the page"; root.appendChild(text);
      const line = document.createElementNS("http://www.w3.org/2000/svg", "path");
      line.setAttribute("d", "M8 36 Q128 33 248 36"); line.setAttribute("fill", "none");
      line.setAttribute("stroke", palette.primary); line.setAttribute("stroke-width", "2"); root.appendChild(line);
    } else if (value.variant === "ink") {
      drawInk(root, { rect: new DOMRect(8, 10, 240, 24), text: "A little ink on the page", fontFamily: "Arial, sans-serif", fontSize: "20px", fontWeight: "800", direction: "ltr" }, 0, value.ink, palette.primary, palette.brushHighlight);
    }
  }, [value, theme]);
  const controls = value.variant === "fork" ? FORK_CONTROLS : INK_CONTROLS;
  const common = value.variant === "fork" ? ["cover", "bright", "splat"] : ["weight", "amount", "rough"];
  function slider(key: string, control: readonly [number, number, number, number, string, string]) {
    const [min, max, step, , en, cn] = control;
    const settings = value.variant === "fork" ? value.fork : value.ink;
    const number = (settings as unknown as Record<string, number>)[key];
    return <label className="popup-brush-slider" key={key}>
      <span>{zh ? cn : en}</span><output>{number}</output>
      <input type="range" min={min} max={max} step={step} value={number} disabled={!ready}
        onChange={event => change({ [value.variant]: { ...settings, [key]: Number(event.target.value) } })}/>
    </label>;
  }
  return <fieldset className="popup-brush-controls" disabled={!ready}>
    <legend>{t("popup.brushTuning")}</legend>
    <label className="popup-setting">
      <span className="popup-setting-label">{t("popup.brushVariant")}</span>
      <select className="popup-select" value={value.variant} onChange={event => change({ variant: event.target.value as MarkerBrushSettings["variant"] })}>
        <option value="lettering">{t("popup.brushLettering")}</option>
        <option value="fork">{t("popup.brushFork")}</option>
        <option value="ink">{t("popup.brushInk")}</option>
      </select>
    </label>
    <label className="site-toggle">
      <input type="checkbox" role="switch" checked={canRedrawText && value.redrawText}
        disabled={!canRedrawText} aria-describedby="marker-redraw-hint"
        onChange={event => change({ redrawText: event.target.checked })}/>
      <span>{t("popup.markerRedrawText")}</span>
    </label>
    <small id="marker-redraw-hint" className="popup-brush-hint">
      {t(canRedrawText ? "popup.markerRedrawHint" : "popup.markerRedrawUnavailable")}
    </small>
    <>
      <svg ref={preview} className="popup-brush-preview" viewBox="0 0 270 52" role="img" aria-label={t("popup.brushPreview")}/>
      <small className="popup-brush-hint">{t("popup.brushHint")}</small>
      {value.variant === "ink" && <label className="popup-setting">
        <span className="popup-setting-label">{t("popup.inkTreatment")}</span>
        <select className="popup-select" value={value.ink.style} onChange={event => change({ ink: { ...value.ink, style: event.target.value as MarkerBrushSettings["ink"]["style"] } })}>
          <option value="dry">{t("popup.inkDry")}</option>
          <option value="shadow">{t("popup.inkShadow")}</option>
          <option value="reverse">{t("popup.inkReverse")}</option>
        </select>
      </label>}
      {Object.entries(controls).filter(([key]) => common.includes(key)).map(([key, control]) => slider(key, control))}
      <details key={value.variant} className="popup-brush-advanced">
        <summary>{t("popup.brushAdvanced")}</summary>
        {Object.entries(controls).filter(([key]) => !common.includes(key)).map(([key, control]) => slider(key, control))}
      </details>
      <button type="button" className="popup-brush-reset" onClick={() => change(value.variant === "fork" ? { fork: DEFAULT_MARKER_BRUSH_SETTINGS.fork } : { ink: DEFAULT_MARKER_BRUSH_SETTINGS.ink })}>{t("popup.brushReset")}</button>
    </> 
    {failed && <p role="alert" className="err">{t("popup.brushSaveError")}</p>}
  </fieldset>;
}
