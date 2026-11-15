import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { listeningPosition, type CompanionListeningState, type ListeningCommand } from "@lumen/schema";

// Page-bound playback survives closing the panel, but stops on leave/navigation.
export function useCompanionAudio(state: CompanionListeningState, active: boolean, connected: boolean, serverOffset: RefObject<number>, command: (command: ListeningCommand) => void, peerSource?: string, requestSource?: () => void, cancelSource?: () => void, retainSource?: (resource: string | null) => void) {
  const resolvedSource = state.current?.peer ? peerSource : state.current?.url;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [volume, setVolume] = useState(.5);
  const [error, setError] = useState("");
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  // Preserve the initiating click until the shared play acknowledgement arrives.
  const localPlay = useRef<{ revision: number; until: number } | null>(null);
  const stateRef = useRef(state); stateRef.current = state;
  const commandRef = useRef(command); commandRef.current = command;
  const enabledRef = useRef(enabled); enabledRef.current = enabled;
  const generation = useRef(0);
  const attemptedKey = useRef("");
  const retainSourceRef = useRef(retainSource); retainSourceRef.current = retainSource;
  useEffect(() => {
    const audio = new Audio(); audio.preload = "none"; audioRef.current = audio;
    const ended = () => { retainSourceRef.current?.(null); const current = stateRef.current; if (enabledRef.current && current.playing) commandRef.current({ action: "skip", revision: current.revision }); };
    const failed = () => {
      setPlaying(false);
      const code = audio.error?.code;
      setError(code === 2 ? "Audio could not be downloaded. Check your connection or try another link."
        : code === 3 ? "This audio could not be decoded. Try another track."
        : "Audio could not be loaded. The link or this page may block playback. Try another track or page.");
    };
    const started = () => setPlaying(true);
    const stopped = () => setPlaying(false);
    const progress = () => setPosition(audio.currentTime);
    audio.addEventListener("ended", ended); audio.addEventListener("error", failed);
    audio.addEventListener("playing", started); audio.addEventListener("pause", stopped);
    audio.addEventListener("waiting", stopped); audio.addEventListener("ended", stopped);
    audio.addEventListener("timeupdate", progress);
    return () => { generation.current++; audio.pause(); audio.removeAttribute("src"); audio.load(); audio.removeEventListener("ended", ended); audio.removeEventListener("error", failed);
      audio.removeEventListener("playing", started); audio.removeEventListener("pause", stopped);
      audio.removeEventListener("waiting", stopped); audio.removeEventListener("ended", stopped);
      audio.removeEventListener("timeupdate", progress); audioRef.current = null; };
  }, []);
  useEffect(() => { if (!active) { setEnabled(false); setError(""); } }, [active]);
  useEffect(() => {
    retainSource?.(enabled && active && connected && !error && state.current?.peer ? state.current.id : null);
    return () => retainSource?.(null);
  }, [enabled, active, connected, error, state.current?.id, retainSource]);
  useEffect(() => { if (audioRef.current) audioRef.current.volume = volume; }, [volume]);
  const startPlayback = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;
    const token = generation.current;
    try { await audio.play(); if (token === generation.current) setError(""); }
    catch (failure) {
      if (token !== generation.current) return;
      // Source changes and pause commands can cancel an in-flight play request.
      if (failure instanceof DOMException && failure.name === "AbortError") return;
      setError(failure instanceof DOMException && failure.name === "NotAllowedError"
        ? "Playback needs your permission. Click the listening button to retry."
        : "This audio could not be played. Check its direct HTTPS link or choose another track.");
    }
  }, []);
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const token = ++generation.current;
    const target = resolvedSource;
    const playbackKey = target ? `${target}:${state.current?.id ?? ""}:${state.revision}` : "";
    if (attemptedKey.current !== playbackKey) attemptedKey.current = "";
    if (!enabled || !active || !connected || !target) { localPlay.current = null; setPlaying(false); audio.pause(); audio.removeAttribute("src"); audio.load(); setPosition(0); return; }
    // Assign the source only after explicit local opt-in; no preloading for quiet readers.
    if (audio.getAttribute("src") !== target) { audio.src = target; audio.load(); setError(""); }
    const sync = () => {
      if (token !== generation.current) return;
      const expected = listeningPosition(stateRef.current, Date.now() + (serverOffset.current ?? 0));
      setPosition(audio.currentTime);
      // Do not repeatedly seek a still-loading source: it can keep cancelling buffering.
      if (audio.readyState >= 2) {
        const desired = Number.isFinite(audio.duration) ? Math.min(expected, Math.max(0, audio.duration - .05)) : expected;
        if (Math.abs(audio.currentTime - desired) > 1.5) { try { audio.currentTime = desired; } catch { /* The source may not support seeking yet. */ } }
      }
      if (localPlay.current && (localPlay.current.revision !== stateRef.current.revision || Date.now() >= localPlay.current.until)) localPlay.current = null;
      if (stateRef.current.playing || localPlay.current) {
        if (attemptedKey.current !== playbackKey) {
          attemptedKey.current = playbackKey;
          void startPlayback();
        }
      } else {
        audio.pause();
      }
    };
    audio.addEventListener("loadedmetadata", sync);
    sync(); const timer = window.setInterval(sync, 1000);
    return () => { clearInterval(timer); audio.removeEventListener("loadedmetadata", sync); };
  }, [enabled, active, connected, resolvedSource, state.playing, state.revision, serverOffset, startPlayback]);
  useEffect(() => { if(enabled && active && connected) requestSource?.(); },[enabled,active,connected,state.current?.id,requestSource]);
  const start = (playImmediately = false) => {
    setEnabled(true); setError("");
    requestSource?.();
    attemptedKey.current = "";
    const audio = audioRef.current;
    if (audio && active && connected && state.current && resolvedSource) {
      if (audio.getAttribute("src") !== resolvedSource) audio.src = resolvedSource;
      else if (audio.error) audio.load();
      if (playImmediately) localPlay.current = { revision: state.revision, until: Date.now() + 5000 };
      // play() must run in the click, not only after a WebSocket round trip.
      if (state.playing || playImmediately) void startPlayback();
    }
  };
  return { enabled, playing, start, stop: () => { localPlay.current = null; setEnabled(false); cancelSource?.(); }, volume, setVolume, error, position };
}

