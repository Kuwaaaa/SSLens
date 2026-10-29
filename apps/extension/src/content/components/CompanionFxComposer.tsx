import { useState } from "react";
import { COMPANION_FX, type CompanionFx, type LensAnchor } from "@lumen/schema";
import { useLocale } from "../../shared/i18n";
export const DEFAULT_FX: CompanionFx = { primitive: "bloom", intensity: 45, duration: 1800, size: 96, origin: "margin", caption: "" };
export function FxArtwork({ fx }: { fx: CompanionFx }) {
  if (fx.primitive === "caption") return <span className="companion-fx-caption">{fx.caption || "a little thought"}</span>;
  return <svg viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden="true">
    {fx.primitive === "ripple" ? [18, 30, 43].map(r => <circle key={r} cx="50" cy="50" r={r} />) : fx.primitive === "edge trail" ? [25, 40, 55, 70].map(y => <path key={y} d={`M8 ${y}Q50 ${y-25} 92 ${y}`} />) : fx.primitive === "scatter" ? Array.from({ length: 8 }, (_, i) => <path key={i} transform={`rotate(${i*45} 50 50)`} d="m50 9 4 6-4 6-4-6Z" />) : Array.from({ length: 8 }, (_, i) => <path key={i} transform={`rotate(${i*45} 50 50)`} d="M50 18V38M46 26l4-8 4 8" />)}
  </svg>;
}
function FxPrimitiveIcon({ primitive }: { primitive: string }) {
  if (primitive === "edge trail") return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h10M4 12h14M4 17h8" /><path d="m16 5 4 2-4 2M18 10l3 2-3 2M14 15l4 2-4 2" /></svg>;
  if (primitive === "bloom") return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8" /></svg>;
  if (primitive === "ripple") return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0M12 12m-6 0a6 6 0 1 0 12 0a6 6 0 1 0-12 0M12 12m-10 0a10 10 0 1 0 20 0a10 10 0 1 0-20 0" /></svg>;
  if (primitive === "scatter") return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="7" r="1" /><circle cx="17" cy="6" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="6" cy="18" r="1" /><circle cx="18" cy="17" r="1" /></svg>;
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7.5h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-7l-4 3v-3H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2Z" /><path d="M7 11h6M7 14h4" /></svg>;
}
export function CompanionFxComposer({ initial, selection, disabled, onPreview, onSend, onBack }: { initial?: CompanionFx; selection: LensAnchor | null; disabled: boolean; onPreview: (fx: CompanionFx) => void; onSend: (fx: CompanionFx) => void; onBack: () => void }) {
  const { t } = useLocale();
  const [draft, setDraft] = useState<CompanionFx>(initial ? { ...initial } : { ...DEFAULT_FX });
  const [preview, setPreview] = useState(0);
  const anchor = selection ?? draft.anchor;
  const fx: CompanionFx = { ...draft, ...(draft.origin === "selection" && anchor ? { anchor } : { anchor: undefined }) };
  const invalid = disabled || draft.origin === "selection" && !anchor;
  return <section className="companion-fx-composer" aria-label={t("companion.effectComposer")}>
    <div className="row spread"><h3 className="section-title">{t("companion.smallEffect")}</h3><button onClick={onBack}>{t("companion.back")}</button></div>
    <div className="companion-fx-primitives" role="group" aria-label={t("companion.effectPrimitive")}>{COMPANION_FX.map(primitive => <button key={primitive} className="companion-fx-primitive" aria-pressed={draft.primitive === primitive} aria-label={primitive} title={primitive} onClick={() => setDraft({ ...draft, primitive })}><FxPrimitiveIcon primitive={primitive} /></button>)}</div>
    <button className="companion-fx-stage" aria-label={t("companion.previewEffect")} onClick={() => setPreview(preview + 1)}><span key={preview} className={`companion-fx-art fx-${draft.primitive.replace(" ", "-")}`} style={{ width: draft.size, height: draft.size, animationDuration: `${draft.duration}ms`, opacity: draft.intensity / 100 }}><FxArtwork fx={draft} /></span></button>
    {([['intensity',10,100,1,'%'],['duration',600,3000,100,'ms'],['size',32,160,4,'px']] as const).map(([field,min,max,step,unit]) => <label className="companion-fx-parameter" key={field}>{field}<output>{draft[field]}{unit}</output><input aria-label={`Effect ${field}`} type="range" min={min} max={max} step={step} value={draft[field]} onChange={e => setDraft({ ...draft, [field]: Number(e.currentTarget.value) })} /></label>)}
    <div className="row" role="group" aria-label={t("companion.effectOrigin")}>{(['margin','selection'] as const).map(origin => <button key={origin} disabled={origin === "selection" && !anchor} aria-pressed={draft.origin === origin} onClick={() => setDraft({ ...draft, origin })}>{origin}</button>)}</div>
    <label className="companion-fx-parameter">{t("companion.shortCaption")}<input aria-label={t("companion.effectCaption")} value={draft.caption} maxLength={24} onChange={e => setDraft({ ...draft, caption: e.currentTarget.value })} /></label>
    <p className="section-caption">{t("companion.effectLimits")}</p>
    <div className="row"><button disabled={invalid} onClick={() => onPreview(fx)}>{t("companion.previewOnPage")}</button><button className="join-primary" disabled={invalid} onClick={() => { onSend(fx); onBack(); }}>{t("companion.sendEffect")}</button></div>
  </section>;
}
