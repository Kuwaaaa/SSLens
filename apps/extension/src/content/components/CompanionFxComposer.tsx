import { useState } from "react";
import { COMPANION_FX, type CompanionFx, type LensAnchor } from "@lumen/schema";
export const DEFAULT_FX: CompanionFx = { primitive: "bloom", intensity: 45, duration: 1800, size: 96, origin: "margin", caption: "" };
export function FxArtwork({ fx }: { fx: CompanionFx }) {
  if (fx.primitive === "caption") return <span className="companion-fx-caption">{fx.caption || "a little thought"}</span>;
  return <svg viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden="true">
    {fx.primitive === "ripple" ? [18, 30, 43].map(r => <circle key={r} cx="50" cy="50" r={r} />) : fx.primitive === "edge trail" ? [25, 40, 55, 70].map(y => <path key={y} d={`M8 ${y}Q50 ${y-25} 92 ${y}`} />) : fx.primitive === "scatter" ? Array.from({ length: 8 }, (_, i) => <path key={i} transform={`rotate(${i*45} 50 50)`} d="m50 9 4 6-4 6-4-6Z" />) : Array.from({ length: 8 }, (_, i) => <path key={i} transform={`rotate(${i*45} 50 50)`} d="M50 18V38M46 26l4-8 4 8" />)}
  </svg>;
}
export function CompanionFxComposer({ initial, selection, disabled, onPreview, onSend, onBack }: { initial?: CompanionFx; selection: LensAnchor | null; disabled: boolean; onPreview: (fx: CompanionFx) => void; onSend: (fx: CompanionFx) => void; onBack: () => void }) {
  const [draft, setDraft] = useState<CompanionFx>(initial ? { ...initial } : { ...DEFAULT_FX });
  const [preview, setPreview] = useState(0);
  const anchor = selection ?? draft.anchor;
  const fx: CompanionFx = { ...draft, ...(draft.origin === "selection" && anchor ? { anchor } : { anchor: undefined }) };
  const invalid = disabled || draft.origin === "selection" && !anchor;
  return <section className="companion-fx-composer" aria-label="Effect composer">
    <div className="row spread"><h3 className="section-title">a small effect</h3><button onClick={onBack}>back</button></div>
    <div className="companion-fx-primitives" role="group" aria-label="Effect primitive">{COMPANION_FX.map(primitive => <button key={primitive} aria-pressed={draft.primitive === primitive} onClick={() => setDraft({ ...draft, primitive })}>{primitive}</button>)}</div>
    <button className="companion-fx-stage" aria-label="Preview effect in stage" onClick={() => setPreview(preview + 1)}><span key={preview} className={`companion-fx-art fx-${draft.primitive.replace(" ", "-")}`} style={{ width: draft.size, height: draft.size, animationDuration: `${draft.duration}ms`, opacity: draft.intensity / 100 }}><FxArtwork fx={draft} /></span></button>
    {([['intensity',10,100,1,'%'],['duration',600,3000,100,'ms'],['size',32,160,4,'px']] as const).map(([field,min,max,step,unit]) => <label className="companion-fx-parameter" key={field}>{field}<output>{draft[field]}{unit}</output><input aria-label={`Effect ${field}`} type="range" min={min} max={max} step={step} value={draft[field]} onChange={e => setDraft({ ...draft, [field]: Number(e.currentTarget.value) })} /></label>)}
    <div className="row" role="group" aria-label="Effect origin">{(['margin','selection'] as const).map(origin => <button key={origin} disabled={origin === "selection" && !anchor} aria-pressed={draft.origin === origin} onClick={() => setDraft({ ...draft, origin })}>{origin}</button>)}</div>
    <label className="companion-fx-parameter">short caption<input aria-label="Effect caption" value={draft.caption} maxLength={24} onChange={e => setDraft({ ...draft, caption: e.currentTarget.value })} /></label>
    <p className="section-caption">up to 3s · at most 15% of the viewport · no flashing</p>
    <div className="row"><button disabled={invalid} onClick={() => onPreview(fx)}>preview on page</button><button className="join-primary" disabled={invalid} onClick={() => { onSend(fx); onBack(); }}>send effect</button></div>
  </section>;
}
