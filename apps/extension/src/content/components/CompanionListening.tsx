import { useState } from "react";
import { directAudioUrl } from "@lumen/schema";
import type { CompanionControls } from "../companion/companion-controls";
import { useLocale } from "../../shared/i18n";
export function CompanionListening({ controls, connected }: { controls: CompanionControls; connected: boolean }) {
  const { t } = useLocale();
  const { listening: state, audio, onListening } = controls;
  const [url, setUrl] = useState(""); const [error, setError] = useState("");
  const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2,'0')}`;
  return <section className="panel-section" aria-label={t("companion.listening")}>
    <div className="listening-card"><div className="row spread"><h3 className="section-title">{t("companion.listening")}</h3><span className="small quiet">{audio.error ? t("companion.playbackFailed") : audio.playing ? t("companion.soundOn") : audio.enabled ? state.playing ? t("companion.loadingAudio") : t("companion.paused") : t("companion.silentForYou")}</span></div>
      <div className="track-title">{state.current?.title ?? t("companion.defaultTrack")}</div><p className="source">{state.current ? `added by @${state.current.handle} 路 ${new URL(state.current.url).hostname}` : t("companion.sharedQueue")}</p>
      <button className="join-listening" onClick={() => audio.enabled && !audio.error ? audio.stop() : audio.start()} disabled={!connected || !state.current}>{audio.error ? t("companion.retryListening") : audio.enabled ? t("companion.stopListening") : t("companion.startListeningButton")}</button>
      <p className="section-caption">{t("companion.soundChoice")}</p>
      <div className="row"><button disabled={!connected || !state.current} onClick={() => { if (!state.playing) audio.start(true); onListening({ action: state.playing ? "pause" : "play", revision: state.revision }); }}>{state.playing ? t("companion.pauseEveryone") : t("companion.playEveryone")}</button><button disabled={!connected || !state.current} onClick={() => onListening({ action: "skip", revision: state.revision })}>{t("companion.skip")}</button><span className="small">{audio.enabled ? clock(audio.position) : state.playing ? t("companion.playing") : t("companion.paused")}</span></div>
      {audio.enabled && <label className="companion-volume">{t("companion.yourVolume")}<input aria-label="Listening volume" type="range" min="0" max="1" step="0.05" value={audio.volume} onChange={e => audio.setVolume(Number(e.currentTarget.value))} /></label>}
      {state.queue.length > 0 && <ol className="companion-listening-queue" aria-label={t("companion.upcomingTracks")}>{state.queue.map(track => <li key={track.id}>{track.title}<span className="quiet"> @{track.handle}</span></li>)}</ol>}
      <form className="companion-add-track" onSubmit={e => { e.preventDefault(); const valid = directAudioUrl(url); if (!valid) { setError(t("companion.directAudioError")); return; } setError(""); const title = (new URL(valid).pathname.split('/').pop() || "a shared track").slice(0,100); onListening({ action:"add", url:valid, title }); setUrl(""); }}><input type="url" aria-label={t("companion.audioLink")} placeholder={t("companion.audioPlaceholder")} value={url} onChange={e => setUrl(e.currentTarget.value)} required disabled={!connected} /><button type="submit" disabled={!connected || state.queue.length >= 20}>{t("companion.add")}</button></form>
      {(error || audio.error || controls.listeningError) && <p className="companion-error" role="alert">{error || audio.error || controls.listeningError}</p>}
    </div>
  </section>;
}
