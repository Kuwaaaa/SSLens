import { useState } from "react";
import { directAudioUrl } from "@lumen/schema";
import type { CompanionControls } from "../companion/companion-controls";
export function CompanionListening({ controls, connected }: { controls: CompanionControls; connected: boolean }) {
  const { listening: state, audio, onListening } = controls;
  const [url, setUrl] = useState(""); const [error, setError] = useState("");
  const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2,'0')}`;
  return <section className="panel-section" aria-label="Listening">
    <div className="listening-card"><div className="row spread"><h3 className="section-title">listening</h3><span className="small quiet">{audio.error ? "playback failed" : audio.playing ? "sound on" : audio.enabled ? state.playing ? "loading audio" : "paused" : "silent for you"}</span></div>
      <div className="track-title">{state.current?.title ?? "a window left open"}</div><p className="source">{state.current ? `added by @${state.current.handle} ? ${new URL(state.current.url).hostname}` : "a shared queue, here in companion"}</p>
      <button className="join-listening" onClick={() => audio.enabled && !audio.error ? audio.stop() : audio.start()} disabled={!connected || !state.current}>{audio.error ? "retry listening" : audio.enabled ? "stop listening" : "start listening"}</button>
      <p className="section-caption">sound is your choice; the queue is shared.</p>
      <div className="row"><button disabled={!connected || !state.current} onClick={() => { if (!state.playing) audio.start(true); onListening({ action: state.playing ? "pause" : "play", revision: state.revision }); }}>{state.playing ? "pause for everyone" : "play for everyone"}</button><button disabled={!connected || !state.current} onClick={() => onListening({ action: "skip", revision: state.revision })}>skip</button><span className="small">{audio.enabled ? clock(audio.position) : state.playing ? "playing" : "paused"}</span></div>
      {audio.enabled && <label className="companion-volume">your volume<input aria-label="Listening volume" type="range" min="0" max="1" step="0.05" value={audio.volume} onChange={e => audio.setVolume(Number(e.currentTarget.value))} /></label>}
      {state.queue.length > 0 && <ol className="companion-listening-queue" aria-label="Upcoming tracks">{state.queue.map(track => <li key={track.id}>{track.title}<span className="quiet"> @{track.handle}</span></li>)}</ol>}
      <form className="companion-add-track" onSubmit={e => { e.preventDefault(); const valid = directAudioUrl(url); if (!valid) { setError("Paste a direct HTTPS audio link (.mp3, .ogg, .wav, .m4a, .aac, .webm, .opus or .flac)."); return; } setError(""); const title = (new URL(valid).pathname.split('/').pop() || "a shared track").slice(0,100); onListening({ action:"add", url:valid, title }); setUrl(""); }}><input type="url" aria-label="Audio link" placeholder="paste a direct HTTPS audio link" value={url} onChange={e => setUrl(e.currentTarget.value)} required disabled={!connected} /><button type="submit" disabled={!connected || state.queue.length >= 20}>add</button></form>
      {(error || audio.error || controls.listeningError) && <p className="companion-error" role="alert">{error || audio.error || controls.listeningError}</p>}
    </div>
  </section>;
}
