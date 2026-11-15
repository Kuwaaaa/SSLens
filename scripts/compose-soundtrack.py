"""
Lumen Promotional Video Soundtrack — Electro-Acoustic & Analog Synth VST3 Pipeline
==================================================================================
Aesthetic Reference: Jon Hopkins / Nils Frahm / Kiasmos / Linear & Teenage Engineering promos
Key: Eb Major / C Minor | Tempo: 120 BPM (Eighth = 0.25s, Sixteenth = 0.125s) | Duration: 65.0s

Hybrid Synth + Acoustic Architecture:
  [ELECTRONIC CORE — FabFilter Twin 3 VST3 + IDM Micro-Percussion]
    1. Twin 3 Analog Arp Pulse  : 16th-note polyrhythmic sequence with automated 24dB Tube Lowpass
                                  Filter cutoff sweep (muted dark pulse -> luminous open crystalline arp)
    2. Twin 3 Deep Analog Bass  : Warm Moog-style sub + saturated triangle bass anchoring the low end
    3. Twin 3 Lush Poly Synth   : 6-voice unison detuned analog polysynth pad with breathing filter
    4. Twin 3 Amber Lead Bell   : Glassy electronic bell-lead for Lens Bloom (12.2s) & Companion (42s+)
    5. IDM Micro-Beat & Glitch  : Heartbeat sub-kick, crisp micro-clicks, brushed shaker, data-ticks,
                                  and Shot-transition filtered electronic risers

  [ORGANIC HUMAN LAYER — FluidSynth + MuseScore.sf2]
    6. Felt-EQ Grand Piano      : Intimate sparse nocturnal motifs floating over the electronic pulse
    7. Tine Rhodes E-Piano      : Warm electric piano chords in Shot 04 (Companion presence)
    8. Solo Cello               : Expressive human counter-line in Shot 03 & Shot 05 climax

  [COMMERCIAL VST3 FX & MASTERING CHAIN]
    - ValhallaDelay.vst3        : Tape Ping-Pong stereo rhythmic echo (375ms L / 500ms R dotted-8th)
    - ValhallaSupermassive.vst3 : Deep cosmic nebula space on pads & leads
    - ValhallaShimmer.vst3      : Octave-up harmonic halo swelling on Shot 02, 04, and 05
    - ValhallaVintageVerb.vst3  : Acoustic hall glue for piano & cello
    - FabFilter Pro-L 2.vst3    : Transparent modern electronic loudness & peak mastering
"""

import json
import math
import os
import random
import subprocess
import sys
import wave
import numpy as np

AUDIO_STUDIO_DIR = "C:/Users/Daze/.gemini/tmp/sslens/audio-studio"
sys.path.insert(0, os.path.join(AUDIO_STUDIO_DIR, "pydeps"))
import mido
from mido import MidiFile, MidiTrack, Message, MetaMessage

SAMPLE_RATE = 44100
DURATION = 65.0
TOTAL_SAMPLES = int(SAMPLE_RATE * DURATION)
TICKS_PER_BEAT = 960  # Keep 60 BPM clock (1 beat = 1.0s) for exact storyboard second alignment

FLUIDSYNTH_EXE = os.path.join(
    AUDIO_STUDIO_DIR, "fluidsynth", "fluidsynth-v2.6.2-win10-x64-cpp11", "bin", "fluidsynth.exe"
)
SF2_PATH = os.path.join(AUDIO_STUDIO_DIR, "MuseScore.sf2")
PLUGALYZER_EXE = os.path.join(AUDIO_STUDIO_DIR, "plugalyzer", "Plugalyzer.exe")

VST3_DIR = "C:/Program Files/Common Files/VST3"
VST_TWIN3 = os.path.join(VST3_DIR, "FabFilter", "FabFilter Twin 3.vst3")
VST_PROL2 = os.path.join(VST3_DIR, "FabFilter", "FabFilter Pro-L 2.vst3")
VST_DELAY = os.path.join(VST3_DIR, "ValhallaDSP", "ValhallaDelay.vst3")
VST_SUPERMASSIVE = os.path.join(VST3_DIR, "ValhallaDSP", "ValhallaSupermassive.vst3")
VST_SHIMMER = os.path.join(VST3_DIR, "ValhallaDSP", "ValhallaShimmer.vst3")
VST_HALL = os.path.join(VST3_DIR, "ValhallaDSP", "ValhallaVintageVerb.vst3")

STEM_DIR = os.path.join(AUDIO_STUDIO_DIR, "stems_electro")


def note_to_midi(note_name: str) -> int:
    notes = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]
    aliases = {"Db": "C#", "D#": "Eb", "Gb": "F#", "G#": "Ab", "A#": "Bb"}
    pitch = note_name[:-1]
    octave = int(note_name[-1])
    if pitch in aliases:
        pitch = aliases[pitch]
    return (octave + 1) * 12 + notes.index(pitch)


class EventCollector:
    def __init__(self, name: str, channel: int = 0, bank: int = 0, program: int = 0, pan: int = 64):
        self.name = name
        self.channel = channel
        self.bank = bank
        self.program = program
        self.pan = pan
        self.events = []

    def add_note(self, start_sec: float, duration_sec: float, note: str | int, velocity: int, humanize_ms: float = 0.0):
        midi_num = note_to_midi(note) if isinstance(note, str) else note
        jitter = (random.random() - 0.5) * 2.0 * (humanize_ms / 1000.0) if humanize_ms > 0 else 0.0
        t_on = max(0.01, start_sec + jitter)
        t_off = max(t_on + 0.03, t_on + duration_sec)
        vel = int(np.clip(velocity, 8, 124))
        self.events.append((t_on, 2, Message("note_on", channel=self.channel, note=midi_num, velocity=vel)))
        self.events.append((t_off, 1, Message("note_off", channel=self.channel, note=midi_num, velocity=0)))

    def add_rolled_chord(self, start_sec: float, duration_sec: float, notes: list[str], velocity: int, spread_sec: float = 0.025):
        for idx, n in enumerate(notes):
            self.add_note(start_sec + idx * spread_sec, duration_sec - idx * spread_sec * 0.4, n, velocity, humanize_ms=5.0)

    def add_cc(self, time_sec: float, control: int, value: int):
        self.events.append((max(0.0, time_sec), 0, Message("control_change", channel=self.channel, control=control, value=int(np.clip(value, 0, 127)))))

    def add_cc_curve(self, start_sec: float, end_sec: float, control: int, keypoints: list[tuple[float, int]], step_sec: float = 0.05):
        dur = end_sec - start_sec
        if dur <= 0:
            return
        xs = [start_sec + kp[0] * dur for kp in keypoints]
        ys = [kp[1] for kp in keypoints]
        t = start_sec
        while t <= end_sec + 1e-6:
            self.add_cc(t, control, int(round(float(np.interp(t, xs, ys)))))
            t += step_sec

    def add_pedal(self, start_sec: float, end_sec: float):
        self.add_cc(start_sec + 0.02, 64, 127)
        self.add_cc(max(start_sec + 0.08, end_sec - 0.03), 64, 0)

    def to_midi_track(self) -> MidiTrack:
        track = MidiTrack()
        track.append(MetaMessage("track_name", name=self.name, time=0))
        track.append(Message("control_change", channel=self.channel, control=0, value=self.bank, time=0))
        track.append(Message("control_change", channel=self.channel, control=32, value=0, time=0))
        track.append(Message("program_change", channel=self.channel, program=self.program, time=0))
        track.append(Message("control_change", channel=self.channel, control=7, value=110, time=0))
        track.append(Message("control_change", channel=self.channel, control=10, value=self.pan, time=0))

        tick_events = [(int(round(t * TICKS_PER_BEAT)), p, m) for t, p, m in self.events]
        tick_events.sort(key=lambda x: (x[0], x[1]))

        last_tick = 0
        for tick, _, msg in tick_events:
            delta = max(0, tick - last_tick)
            track.append(msg.copy(time=delta))
            last_tick = tick

        end_tick = int(DURATION * TICKS_PER_BEAT)
        track.append(MetaMessage("end_of_track", time=max(0, end_tick - last_tick)))
        return track


def save_midi(collectors: list[EventCollector], path: str):
    mid = MidiFile(ticks_per_beat=TICKS_PER_BEAT)
    tempo_track = MidiTrack()
    tempo_track.append(MetaMessage("set_tempo", tempo=1000000, time=0))
    tempo_track.append(MetaMessage("time_signature", numerator=4, denominator=4, time=0))
    tempo_track.append(MetaMessage("end_of_track", time=0))
    mid.tracks.append(tempo_track)
    for c in collectors:
        mid.tracks.append(c.to_midi_track())
    mid.save(path)


def build_hybrid_score():
    random.seed(194)

    # Electronic VST3 Tracks (Channel 0 each when rendered individually through FabFilter Twin 3)
    synth_arp = EventCollector("Twin3 Analog Pulse Arp", channel=0)
    synth_bass = EventCollector("Twin3 Deep Analog Bass", channel=0)
    synth_pad = EventCollector("Twin3 Lush Poly Pad", channel=0)
    synth_bell = EventCollector("Twin3 Glassy Lead & Shimmer Pluck", channel=0)

    # Acoustic / Electro-Mechanical Tracks (FluidSynth + MuseScore.sf2)
    piano = EventCollector("Intimate Felt Piano", channel=0, bank=8, program=0, pan=60)
    piano.add_cc(0.0, 11, 108)

    epiano = EventCollector("Warm Tine Rhodes", channel=1, bank=0, program=4, pan=70)
    epiano.add_cc(0.0, 11, 98)

    cello = EventCollector("Solo Expressive Cello", channel=2, bank=0, program=42, pan=72)
    cello.add_cc(0.0, 11, 0)

    # Helper to write crisp 16th-note / 8th-note analog sequencer patterns (step = 0.25s = 8th at 120BPM, or 0.125s = 16th)
    def write_arp_bar(t_start: float, dur: float, pattern: list[str], step: float = 0.25, gate: float = 0.13, base_vel: int = 78):
        n_steps = int(round(dur / step))
        for i in range(n_steps):
            t = t_start + i * step
            note = pattern[i % len(pattern)]
            # Subtle polymetric accent (every 3rd and 4th step) for modern Jon Hopkins / Olafur groove
            if i % 4 == 0:
                vel = base_vel + 14
            elif i % 3 == 0:
                vel = base_vel + 7
            else:
                vel = base_vel - 6
            synth_arp.add_note(t, gate, note, vel, humanize_ms=2.0)

    # =========================================================================
    # SHOT 01: 孤寂之境 (00:00 - 00:12) — Cold Digital Gallery, Blinking Cursor
    # Dark muted analog pulse (C3-G3-C4) ticking softly like a solitary cursor,
    # deep nocturnal synth drone, and minimal sparse felt piano notes.
    # =========================================================================
    synth_pad.add_note(0.2, 6.6, "C2", 62)
    synth_pad.add_note(0.2, 6.6, "G2", 60)
    synth_pad.add_note(0.2, 6.6, "Eb3", 58)
    synth_pad.add_note(6.8, 5.1, "Ab1", 64)
    synth_pad.add_note(6.8, 5.1, "Eb2", 62)
    synth_pad.add_note(6.8, 5.1, "C3", 60)

    # Hypnotic muted 8th-note electronic pulse starting quietly at 2.0s
    write_arp_bar(2.0, 4.8, ["C3", "G3", "C4", "G3", "Eb4", "G3"], step=0.25, gate=0.11, base_vel=64)
    write_arp_bar(6.8, 5.2, ["Ab2", "Eb3", "Bb3", "Eb3", "C4", "Eb3"], step=0.25, gate=0.11, base_vel=68)

    # Solitary Felt Piano questioning motif
    piano.add_pedal(1.5, 6.5)
    piano.add_note(1.6, 3.2, "G4", 50, humanize_ms=12)
    piano.add_note(4.2, 2.2, "F4", 45, humanize_ms=12)
    piano.add_pedal(7.2, 11.8)
    piano.add_note(7.4, 2.5, "Eb4", 48, humanize_ms=12)
    piano.add_note(10.0, 1.8, "D4", 44, humanize_ms=12)

    # =========================================================================
    # SHOT 02: 微光初现 (00:12 - 00:26) — Leave a Lens (Geometric Bloom)
    # 12.0s: Filter opens! Crisp 16th-note crystalline analog arp blooms in Eb Major,
    # warm analog sub-bass enters, glassy synth bell sparkles on the Lens card open.
    # =========================================================================
    # Glassy synth bloom signature at 12.1s
    for idx, bn in enumerate(["Eb4", "Bb4", "F5", "G5", "Bb5"]):
        synth_bell.add_note(12.08 + idx * 0.09, 1.8, bn, 82 - idx * 4)

    shot2_prog = [
        # (start, dur, bass_note, pad_chord, 16th_arp_notes)
        (12.0, 3.5, "Eb2", ["Eb3", "Bb3", "F4", "G4"], ["Eb3", "Bb3", "F4", "G4", "Bb4", "G4", "F4", "Bb3"]),
        (15.5, 3.5, "Ab1", ["Ab2", "Eb3", "Bb3", "C4"], ["Ab2", "Eb3", "C4", "Eb4", "G4", "Eb4", "C4", "Eb3"]),
        (19.0, 3.5, "F1",  ["F2", "C3", "Ab3", "Eb4"], ["F3", "C4", "Eb4", "Ab4", "C5", "Ab4", "Eb4", "C4"]),
        (22.5, 3.5, "Bb1", ["Bb2", "F3", "C4", "D4"],  ["Bb2", "F3", "C4", "D4", "F4", "G4", "F4", "C4"]),
    ]
    for st, dur, b_note, p_chord, arp_notes in shot2_prog:
        synth_bass.add_note(st, dur - 0.12, b_note, 88)
        for pn in p_chord:
            synth_pad.add_note(st, dur - 0.05, pn, 72)
        write_arp_bar(st, dur, arp_notes, step=0.125, gate=0.085, base_vel=78)

    # Piano lyrical motif answering the synth arp
    piano.add_pedal(12.0, 15.4)
    piano.add_note(12.75, 1.5, "Bb4", 64, humanize_ms=8)
    piano.add_note(14.00, 1.3, "C5", 60, humanize_ms=8)
    piano.add_pedal(15.5, 18.9)
    piano.add_note(16.25, 1.5, "G4", 62, humanize_ms=8)
    piano.add_note(17.75, 1.1, "F4", 56, humanize_ms=8)
    piano.add_pedal(19.0, 22.4)
    piano.add_note(19.75, 1.5, "Ab4", 64, humanize_ms=8)
    piano.add_note(21.25, 1.1, "G4", 58, humanize_ms=8)
    piano.add_pedal(22.5, 25.9)
    piano.add_note(23.25, 1.4, "F4", 60, humanize_ms=8)
    piano.add_note(24.75, 1.2, "G4", 64, humanize_ms=8)

    # =========================================================================
    # SHOT 03: 岁月的层叠 (00:26 - 00:42) — Inhabited Pages (Multi-Layer Groove)
    # Propulsive modern electronic groove kicks in! Pulsing bassline + wide stereo
    # 16th synth arpeggios + soaring Solo Cello human memory line!
    # =========================================================================
    shot3_prog = [
        (26.0, 4.0, "C2",  ["C3", "G3", "D4", "Eb4"], ["C3", "G3", "D4", "Eb4", "G4", "Bb4", "G4", "Eb4"]),
        (30.0, 4.0, "Ab1", ["Ab2", "Eb3", "Bb3", "C4"], ["Ab2", "Eb3", "Bb3", "C4", "Eb4", "G4", "Eb4", "C4"]),
        (34.0, 4.0, "Eb2", ["Eb3", "Bb3", "F4", "G4"], ["Eb3", "Bb3", "F4", "G4", "Bb4", "C5", "Bb4", "G4"]),
        (38.0, 4.0, "Bb1", ["Bb2", "F3", "C4", "F4"],  ["Bb2", "F3", "Bb3", "C4", "D4", "F4", "Bb4", "F4"]),
    ]
    for st, dur, b_note, p_chord, arp_notes in shot3_prog:
        # Pulsing off-beat / syncopated electronic bassline
        for b_off, b_len, b_vel in [(0.0, 1.35, 96), (1.5, 0.9, 86), (2.5, 1.35, 92)]:
            synth_bass.add_note(st + b_off, b_len, b_note, b_vel)
        for pn in p_chord:
            synth_pad.add_note(st, dur - 0.05, pn, 80)
        write_arp_bar(st, dur, arp_notes, step=0.125, gate=0.09, base_vel=88)

    # At 34.0s (Reading Mode switch Quiet -> Full), bright synth bell cascade
    for idx, bn in enumerate(["Bb4", "Eb5", "F5", "G5", "Bb5"]):
        synth_bell.add_note(34.0 + idx * 0.125, 1.5, bn, 84)

    # Expressive Solo Cello soaring over the electronic pulse (human warmth vs digital grid)
    cello.add_cc_curve(26.0, 42.0, 11, [(0.0, 35), (0.15, 92), (0.35, 84), (0.55, 98), (0.80, 90), (1.0, 68)])
    cello.add_cc_curve(26.0, 42.0, 1, [(0.0, 30), (0.5, 68), (1.0, 45)])
    for ct, cdur, cn, cv in [
        (26.1, 2.3, "G3", 88), (28.5, 1.4, "C4", 90),
        (30.05, 2.4, "Eb4", 95), (32.5, 1.4, "D4", 86),
        (34.05, 2.4, "Bb3", 92), (36.5, 1.4, "G3", 84),
        (38.05, 2.4, "C4", 90), (40.5, 1.4, "D4", 88),
    ]:
        cello.add_note(ct, cdur, cn, cv, humanize_ms=8)

    # =========================================================================
    # SHOT 04: 此刻的微光 (00:42 - 00:54) — Companion Mode (Amber Filament)
    # Warm Rhodes Tine Electric Piano + glowing analog synth plucks + playful
    # glitch-bell melody at 45.0s (Emoji toss & live reader presence).
    # =========================================================================
    shot4_prog = [
        (42.0, 4.0, "Ab1", ["Ab2", "Eb3", "G3", "Bb3", "C4"], ["Eb4", "Ab4", "Bb4", "C5", "Eb5", "C5"]),
        (46.0, 4.0, "G1",  ["G2", "Eb3", "Bb3", "D4", "F4"],  ["Eb4", "G4", "Bb4", "D5", "F5", "Bb4"]),
        (50.0, 2.0, "F1",  ["F2", "C3", "Eb3", "Ab3", "C4"],  ["C4", "Eb4", "Ab4", "C5"]),
        (52.0, 2.0, "Bb1", ["Bb2", "F3", "Ab3", "C4", "D4"],  ["Bb3", "F4", "Bb4", "D5"]),
    ]
    for st, dur, b_note, rhodes_chord, arp_notes in shot4_prog:
        synth_bass.add_note(st, dur - 0.1, b_note, 90)
        epiano.add_pedal(st, st + dur - 0.05)
        epiano.add_rolled_chord(st + 0.02, dur - 0.1, rhodes_chord, 74, spread_sec=0.03)
        for pn in rhodes_chord[1:]:
            synth_pad.add_note(st, dur - 0.05, pn, 74)
        write_arp_bar(st, dur, arp_notes, step=0.25, gate=0.14, base_vel=76)

    # Amber Filament Electronic Bell Sparkle (Emoji toss & live reply 44.5s - 49.0s)
    amber_bells = [
        (42.5, "Eb5", 78), (43.25, "C5", 72), (44.0, "Bb4", 74),
        (45.0, "G5", 88), (45.25, "Bb5", 92), (45.625, "Eb6", 90),  # Emoji toss sparkle!
        (47.0, "F5", 80), (47.75, "Eb5", 76), (48.5, "Bb4", 74),
        (50.5, "C5", 82), (51.25, "Eb5", 84), (52.25, "F5", 88), (53.0, "Bb5", 94),
    ]
    for bt, bn, bv in amber_bells:
        synth_bell.add_note(bt, 0.9, bn, bv)

    # =========================================================================
    # SHOT 05: 万卷通明 (00:54 - 01:05) — Cosmic Constellation & Brand Lockup
    # Euphoric wide-open analog filter climax! Cascading 16th-note starlight synth
    # arpeggios, rich analog bass & poly pad, resolving into a crystalline Ebadd9 glow.
    # =========================================================================
    # 54.0 - 57.5: Ebmaj9 Euphoric Lift
    synth_bass.add_note(54.0, 3.4, "Eb1", 106)
    for pn in ["Eb2", "Bb2", "G3", "Bb3", "F4", "G4"]:
        synth_pad.add_note(54.0, 3.45, pn, 96)
    write_arp_bar(54.0, 3.5, ["Eb3", "Bb3", "F4", "G4", "Bb4", "Eb5", "F5", "G5"], step=0.125, gate=0.10, base_vel=98)

    # 57.5 - 59.5: Abmaj9/Eb Luminous Horizon
    synth_bass.add_note(57.5, 1.95, "Eb1", 100)
    for pn in ["Eb2", "C3", "Ab3", "Eb4", "G4", "C5"]:
        synth_pad.add_note(57.5, 1.95, pn, 92)
    write_arp_bar(57.5, 2.0, ["Ab3", "Eb4", "G4", "C5", "Eb5", "G5", "Eb5", "C5"], step=0.125, gate=0.10, base_vel=94)

    # 59.5 - 65.0: Final Brand Lockup Chord ("lumen") — Shimmering eternal Ebadd9
    synth_bass.add_note(59.5, 4.6, "Eb1", 94)
    for pn in ["Eb2", "Bb2", "F3", "G3", "Bb3", "Eb4", "Bb4"]:
        synth_pad.add_note(59.5, 4.8, pn, 86)

    # Final slowing crystal bell & piano chord resonance
    piano.add_pedal(54.0, 57.4)
    piano.add_rolled_chord(54.02, 3.3, ["Eb2", "Bb2", "G3", "Bb3", "Eb4", "G4"], 80, spread_sec=0.025)
    piano.add_pedal(59.5, 64.8)
    piano.add_rolled_chord(59.52, 5.0, ["Eb2", "Bb2", "F3", "G3", "Bb4", "Eb5"], 74, spread_sec=0.04)

    for idx, fn in enumerate(["Eb4", "Bb4", "F5", "G5", "Bb5", "Eb6"]):
        synth_bell.add_note(59.5 + idx * 0.11, 4.2, fn, 86 - idx * 3)

    cello.add_cc_curve(54.0, 64.2, 11, [(0.0, 96), (0.35, 104), (0.60, 78), (0.85, 32), (1.0, 0)])
    cello.add_note(54.02, 3.45, "Eb3", 94)
    cello.add_note(57.52, 1.95, "Ab3", 88)
    cello.add_note(59.52, 4.6, "G3", 80)

    return {
        "synth_arp": synth_arp,
        "synth_bass": synth_bass,
        "synth_pad": synth_pad,
        "synth_bell": synth_bell,
        "piano": piano,
        "epiano": epiano,
        "cello": cello,
    }


def synthesize_idm_micro_beats() -> np.ndarray:
    """
    Synthesize bespoke Jon-Hopkins / Minimal-Electronica percussive & textural elements:
      - Deep analog heartbeat pulse kick (soft sine pitch-drop, zero EDM harshness)
      - Crisp micro-clicks, rim-ticks & binaural glitch textures (panned L/R)
      - Soft filtered white-noise hi-hat / shaker whispers
      - Subtle sub-drop & airy filter risers across storyboard shot transitions
    """
    rng = np.random.default_rng(194)
    left = np.zeros(TOTAL_SAMPLES, dtype=np.float32)
    right = np.zeros(TOTAL_SAMPLES, dtype=np.float32)

    def mix_mono(start_sec: float, sig: np.ndarray, gain: float = 1.0, pan: float = 0.0):
        idx = int(round(start_sec * SAMPLE_RATE))
        if idx < 0 or idx >= TOTAL_SAMPLES:
            return
        n = min(len(sig), TOTAL_SAMPLES - idx)
        if n <= 0:
            return
        lg = math.cos((pan + 1.0) * math.pi / 4.0) * gain
        rg = math.sin((pan + 1.0) * math.pi / 4.0) * gain
        left[idx:idx + n] += sig[:n] * lg
        right[idx:idx + n] += sig[:n] * rg

    # 1. Warm Analog Heartbeat Kick generator
    def make_kick(dur: float = 0.28, f_start: float = 128.0, f_end: float = 41.2) -> np.ndarray:
        t = np.linspace(0.0, dur, int(SAMPLE_RATE * dur), endpoint=False, dtype=np.float32)
        freq_curve = f_end + (f_start - f_end) * np.exp(-t * 34.0)
        phase = 2.0 * np.pi * np.cumsum(freq_curve) / SAMPLE_RATE
        amp = np.exp(-t * 11.5)
        click = np.exp(-t * 180.0) * np.sin(2.0 * np.pi * 1100.0 * t) * 0.16
        sig = (np.sin(phase) * amp + click).astype(np.float32)
        sig[:64] *= np.linspace(0.0, 1.0, 64, dtype=np.float32)
        return np.tanh(sig * 1.35).astype(np.float32)

    # 2. Micro-Glitch Click / Tactile Rim Tick
    def make_micro_tick(freq: float = 2800.0, decay: float = 95.0) -> np.ndarray:
        n = int(SAMPLE_RATE * 0.045)
        t = np.linspace(0.0, 0.045, n, endpoint=False, dtype=np.float32)
        tone = np.sin(2.0 * np.pi * freq * t) * np.exp(-t * decay)
        crackle = rng.standard_normal(n).astype(np.float32) * np.exp(-t * (decay * 1.8)) * 0.35
        return (tone + crackle).astype(np.float32)

    # 3. Brushed Electronic Micro-Hat / Airy Shaker
    def make_shaker(dur: float = 0.075) -> np.ndarray:
        n = int(SAMPLE_RATE * dur)
        t = np.linspace(0.0, dur, n, endpoint=False, dtype=np.float32)
        noise = rng.standard_normal(n).astype(np.float32)
        # Differentiate twice for crisp high-frequency air (>5kHz)
        hp = np.diff(np.diff(noise, prepend=0.0), prepend=0.0) * 0.35
        env = np.sin(np.pi * np.clip(t / 0.015, 0.0, 0.5)) * np.exp(-t * 42.0)
        return (hp * env).astype(np.float32)

    # 4. Filtered Air Riser / Reverse Breath before key transitions (12.0s, 26.0s, 54.0s)
    def add_riser(end_sec: float, length_sec: float = 2.2, gain: float = 0.16):
        n = int(SAMPLE_RATE * length_sec)
        raw = rng.standard_normal(n).astype(np.float32)
        freqs = np.fft.rfftfreq(n, d=1.0 / SAMPLE_RATE)
        # Bandpass around Hue-194 airy harmonic band (900Hz - 4800Hz)
        bp = np.exp(-((np.log2(np.maximum(freqs, 20.0) / 2200.0)) ** 2) / 1.2)
        shaped = np.fft.irfft(np.fft.rfft(raw) * bp, n=n).astype(np.float32)
        env = (np.linspace(0.0, 1.0, n, dtype=np.float32) ** 2.6)
        env[-220:] *= np.linspace(1.0, 0.0, 220, dtype=np.float32)
        mix_mono(end_sec - length_sec, shaped * env, gain=gain, pan=-0.2)
        mix_mono(end_sec - length_sec + 0.012, shaped * env, gain=gain, pan=0.2)

    kick_soft = make_kick(f_start=110.0, f_end=41.2)
    kick_full = make_kick(f_start=136.0, f_end=38.8)

    # Shot 01 (00:00 - 00:12): Subtle digital cursor ticks & distant heartbeat
    for t in np.arange(2.0, 11.6, 1.0):
        mix_mono(float(t), make_micro_tick(freq=3400.0, decay=130.0), gain=0.07, pan=0.25 if int(t) % 2 else -0.25)
    add_riser(12.0, length_sec=2.0, gain=0.12)

    # Shot 02 (00:12 - 00:26): Gentle minimal pulse enters (heartbeat on 1 & syncopated ghost kick)
    for bar_t in np.arange(12.0, 25.0, 2.0):
        mix_mono(float(bar_t), kick_soft, gain=0.26, pan=0.0)
        mix_mono(float(bar_t + 0.75), kick_soft, gain=0.14, pan=0.0)
        mix_mono(float(bar_t + 1.0), make_micro_tick(freq=2200.0, decay=85.0), gain=0.13, pan=-0.3)
        mix_mono(float(bar_t + 1.5), make_shaker(0.06), gain=0.12, pan=0.35)
        mix_mono(float(bar_t + 1.75), make_micro_tick(freq=3900.0, decay=120.0), gain=0.09, pan=0.4)
    add_riser(26.0, length_sec=2.4, gain=0.18)

    # Shot 03 (00:26 - 00:42): Full IDM / Kiasmos minimal groove! Crisp 16th micro-percs & warm sub-kick
    for bar_t in np.arange(26.0, 42.0, 2.0):
        # Kick pattern: 0.0, 0.75 (dotted-8th), 1.25 (ghost)
        mix_mono(float(bar_t + 0.00), kick_full, gain=0.42, pan=0.0)
        mix_mono(float(bar_t + 0.75), kick_soft, gain=0.24, pan=0.0)
        mix_mono(float(bar_t + 1.25), kick_soft, gain=0.20, pan=0.0)
        # Snappy organic rim/click on backbeats (0.5s, 1.5s)
        mix_mono(float(bar_t + 0.50), make_micro_tick(freq=1850.0, decay=70.0), gain=0.22, pan=-0.15)
        mix_mono(float(bar_t + 1.50), make_micro_tick(freq=2100.0, decay=65.0), gain=0.24, pan=0.15)
        # 16th-note binaural shaker & glitch micro-ticks
        for step in range(16):
            st = float(bar_t + step * 0.125)
            shk_gain = 0.16 if step % 4 == 2 else (0.09 if step % 2 == 1 else 0.05)
            mix_mono(st, make_shaker(0.055), gain=shk_gain, pan=0.35 if step % 2 else -0.35)
            if step in (3, 11, 14):
                mix_mono(st, make_micro_tick(freq=4600.0 + step * 120.0, decay=150.0), gain=0.10, pan=-0.5 if step == 11 else 0.5)

    # Shot 04 (00:42 - 00:54): Intimate warm pocket groove (softened kick, playful micro-clicks)
    for bar_t in np.arange(42.0, 54.0, 2.0):
        mix_mono(float(bar_t + 0.00), kick_soft, gain=0.32, pan=0.0)
        if bar_t < 52.0:
            mix_mono(float(bar_t + 1.00), kick_soft, gain=0.22, pan=0.0)
            mix_mono(float(bar_t + 0.50), make_micro_tick(freq=2400.0, decay=90.0), gain=0.15, pan=-0.25)
            mix_mono(float(bar_t + 1.50), make_micro_tick(freq=2700.0, decay=90.0), gain=0.16, pan=0.25)
            mix_mono(float(bar_t + 0.75), make_shaker(0.06), gain=0.12, pan=0.3)
            mix_mono(float(bar_t + 1.75), make_shaker(0.06), gain=0.12, pan=-0.3)
    # Pre-climax electronic build (52.5s - 54.0s)
    add_riser(54.0, length_sec=2.5, gain=0.24)

    # Shot 05 (00:54 - 01:05): Expansive half-time cinematic electronic pulse -> dissolve into stars
    for kt, kg in [(54.0, 0.48), (55.5, 0.34), (56.5, 0.30), (57.5, 0.44), (59.5, 0.46)]:
        mix_mono(kt, kick_full, gain=kg, pan=0.0)
    for step_t in np.arange(54.0, 59.5, 0.25):
        mix_mono(float(step_t), make_shaker(0.07), gain=0.14, pan=0.4 if int(step_t * 4) % 2 else -0.4)

    return np.stack([left, right], axis=1)


def render_twin3_synth(midi_path: str, out_wav: str, patch_dict: dict):
    param_json = out_wav.replace(".wav", "_params.json")
    with open(param_json, "w", encoding="utf-8") as f:
        json.dump(patch_dict, f, indent=2)
    cmd = [
        PLUGALYZER_EXE,
        "process",
        "-y",
        "-c", "2",
        "-d", "24",
        "-s", str(SAMPLE_RATE),
        f"--plugin={VST_TWIN3}",
        f"--midiInput={midi_path}",
        f"--paramFile={param_json}",
        f"--output={out_wav}",
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)


def render_fluidsynth(midi_path: str, out_wav: str, gain: float = 0.85):
    cmd = [
        FLUIDSYNTH_EXE,
        "-ni",
        "-g", str(gain),
        "-r", str(SAMPLE_RATE),
        "-R", "0",
        "-C", "0",
        "-F", out_wav,
        SF2_PATH,
        midi_path,
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)


def process_vst3_fx(plugin_path: str, in_wav: str, out_wav: str, params: list[str] | None = None):
    cmd = [
        PLUGALYZER_EXE,
        "process",
        "-y",
        "-c", "2",
        f"--plugin={plugin_path}",
        f"--input={in_wav}",
        f"--output={out_wav}",
    ]
    if params:
        for p in params:
            cmd.append(f"--param={p}")
    subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)


def read_wav_float(path: str) -> np.ndarray:
    with wave.open(path, "rb") as wf:
        n_ch = wf.getnchannels()
        sampwidth = wf.getsampwidth()
        raw = wf.readframes(wf.getnframes())
    if sampwidth == 2:
        data = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    elif sampwidth == 3:
        b = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 3)
        signed = (b[:, 0].astype(np.int32) | (b[:, 1].astype(np.int32) << 8) | (b[:, 2].astype(np.int8).astype(np.int32) << 16))
        data = signed.astype(np.float32) / 8388608.0
    else:
        raise ValueError(f"Unsupported sample width: {sampwidth}")
    data = data.reshape(-1, n_ch)
    if n_ch == 1:
        data = np.repeat(data, 2, axis=1)
    out = np.zeros((TOTAL_SAMPLES, 2), dtype=np.float32)
    n = min(TOTAL_SAMPLES, data.shape[0])
    out[:n] = data[:n]
    return out


def write_wav_16bit(path: str, stereo_float: np.ndarray):
    pcm = (np.clip(stereo_float, -1.0, 0.999969) * 32767.0).astype(np.int16)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(pcm.tobytes())


def highpass_fft(sig: np.ndarray, cutoff_hz: float) -> np.ndarray:
    freqs = np.fft.rfftfreq(sig.shape[0], d=1.0 / SAMPLE_RATE)
    mag = 1.0 / np.sqrt(1.0 + (cutoff_hz / np.maximum(freqs, 1e-3)) ** 4)
    mag[0] = 0.0
    return np.fft.irfft(np.fft.rfft(sig, axis=0) * mag[:, None], n=sig.shape[0], axis=0).astype(np.float32)


def tilt_eq(sig: np.ndarray, low_freq: float, low_db: float, high_freq: float, high_db: float) -> np.ndarray:
    freqs = np.fft.rfftfreq(sig.shape[0], d=1.0 / SAMPLE_RATE)
    lg = 10.0 ** (low_db / 20.0)
    hg = 10.0 ** (high_db / 20.0)
    lc = 1.0 + (lg - 1.0) / (1.0 + (freqs / low_freq) ** 2)
    hc = 1.0 + (hg - 1.0) / (1.0 + (high_freq / np.maximum(freqs, 1.0)) ** 2)
    return np.fft.irfft(np.fft.rfft(sig, axis=0) * (lc * hc)[:, None], n=sig.shape[0], axis=0).astype(np.float32)


def main():
    os.makedirs(STEM_DIR, exist_ok=True)
    os.makedirs("promos", exist_ok=True)

    print("1. Building Electro-Acoustic Hybrid Score & Exporting Multi-Track MIDI...")
    tracks = build_hybrid_score()

    # Export multi-track MIDI to promos/lumen-soundtrack.mid
    midi_export_tracks = []
    for idx, (_, tr) in enumerate(tracks.items()):
        copy_c = EventCollector(tr.name, channel=idx, bank=tr.bank, program=tr.program, pan=tr.pan)
        copy_c.events = [(t, p, m.copy(channel=idx) if hasattr(m, "channel") else m) for t, p, m in tr.events]
        midi_export_tracks.append(copy_c)
    save_midi(midi_export_tracks, os.path.join("promos", "lumen-soundtrack.mid"))

    # =========================================================================
    # 2. Render FabFilter Twin 3 VST3 Analog Synthesizer Stems
    # =========================================================================
    print("2. Synthesizing analog electronic stems via FabFilter Twin 3 VST3...")

    # Patch A: Analog Tube-Filter Pluck Arpeggiator (Automated filter cutoff across the 5 shots!)
    patch_arp = {
        "Output Volume": "-8.00 dB",
        "Osc 1 Enabled": "Enabled",
        "Osc 1 Wave Form": "Sawtooth",
        "Osc 1 Level": "-2.00 dB",
        "Osc 2 Used": "Used",
        "Osc 2 Enabled": "Enabled",
        "Osc 2 Wave Form": "Square",
        "Osc 2 Pulse Width": "0.350",
        "Osc 2 Detune": "0.090 semitones",
        "Osc 2 Level": "-4.00 dB",
        "Unison Voices": "2",
        "Unison Spread": "68 %",
        "Filter 1 Used": "Used",
        "Filter 1 Enabled": "Enabled",
        "Filter 1 Shape": "Low Pass",
        "Filter 1 Slope": "24 dB/oct",
        "Filter 1 Style": "Tube",
        "Filter 1 Peak": "0.280",
        # Dynamic filter cutoff automation synced to the 65s storyboard!
        "Filter 1 Freq": {
            "0%": "360 Hz",    # 00s: Muted dark nocturnal pulse
            "18%": "580 Hz",   # 11.7s: Pre-bloom
            "22%": "1850 Hz",  # 14.3s: Lens Bloom opens!
            "40%": "2400 Hz",  # 26.0s: Shot 03 Inhabited groove
            "58%": "3200 Hz",  # 37.7s: Layered complexity
            "65%": "1600 Hz",  # 42.2s: Intimate warm Companion pocket
            "83%": "4600 Hz",  # 54.0s: Cosmic pullback wide-open brilliance!
            "94%": "1400 Hz",  # 61.1s: Gentle warm resolve
            "100%": "480 Hz"   # 65.0s: Fade into stars
        },
        "EG Main Attack": "1.800 ms",
        "EG Main Decay": "165.0 ms",
        "EG Main Sustain": "-32.00 dB",
        "EG Main Release": "210.0 ms",
        "Chorus Enabled": "Enabled",
        "Chorus Amount": "28.00%",
    }

    # Patch B: Deep Moog-Style Analog Sub + Saturated Saw Bass
    patch_bass = {
        "Output Volume": "-6.00 dB",
        "Osc 1 Enabled": "Enabled",
        "Osc 1 Wave Form": "Triangle Pure",
        "Osc 1 Scale": "0 octaves",
        "Osc 1 Level": "0.00 dB",
        "Osc 2 Used": "Used",
        "Osc 2 Enabled": "Enabled",
        "Osc 2 Wave Form": "Sawtooth",
        "Osc 2 Detune": "0.060 semitones",
        "Osc 2 Level": "-5.50 dB",
        "Unison Voices": "2",
        "Unison Spread": "22 %",
        "Filter 1 Used": "Used",
        "Filter 1 Enabled": "Enabled",
        "Filter 1 Shape": "Low Pass",
        "Filter 1 Slope": "24 dB/oct",
        "Filter 1 Style": "Tube",
        "Filter 1 Freq": {
            "0%": "180 Hz",
            "40%": "290 Hz",
            "83%": "420 Hz",
            "100%": "160 Hz"
        },
        "Filter 1 Peak": "0.180",
        "EG Main Attack": "12.00 ms",
        "EG Main Decay": "450.0 ms",
        "EG Main Sustain": "-2.50 dB",
        "EG Main Release": "320.0 ms",
    }

    # Patch C: Lush Wide 6-Voice Analog Polysynth Pad
    patch_pad = {
        "Output Volume": "-12.50 dB",
        "Osc 1 Enabled": "Enabled",
        "Osc 1 Wave Form": "Sawtooth",
        "Osc 1 Level": "-4.00 dB",
        "Osc 2 Used": "Used",
        "Osc 2 Enabled": "Enabled",
        "Osc 2 Wave Form": "Triangle",
        "Osc 2 Scale": "1 octave",
        "Osc 2 Detune": "-0.110 semitones",
        "Osc 2 Level": "-6.00 dB",
        "Unison Voices": "6",
        "Unison Spread": "85 %",
        "Filter 1 Used": "Used",
        "Filter 1 Enabled": "Enabled",
        "Filter 1 Shape": "Low Pass",
        "Filter 1 Slope": "24 dB/oct",
        "Filter 1 Style": "Smooth",
        "Filter 1 Freq": {
            "0%": "520 Hz",
            "20%": "1150 Hz",
            "55%": "1950 Hz",
            "84%": "3400 Hz",
            "100%": "750 Hz"
        },
        "EG Main Attack": "680.0 ms",
        "EG Main Decay": "1.800 sec",
        "EG Main Sustain": "-3.00 dB",
        "EG Main Release": "2.400 sec",
        "Chorus Enabled": "Enabled",
        "Chorus Mode": "Double",
        "Chorus Amount": "48.00%",
    }

    # Patch D: Glassy Amber Electronic Bell-Pluck (Sine + Octave Triangle)
    patch_bell = {
        "Output Volume": "-9.00 dB",
        "Osc 1 Enabled": "Enabled",
        "Osc 1 Wave Form": "Triangle Pure",
        "Osc 1 Level": "-2.00 dB",
        "Osc 2 Used": "Used",
        "Osc 2 Enabled": "Enabled",
        "Osc 2 Wave Form": "Sine",
        "Osc 2 Scale": "1 octave",
        "Osc 2 Detune": "0.040 semitones",
        "Osc 2 Level": "-5.00 dB",
        "Unison Voices": "2",
        "Unison Spread": "60 %",
        "Filter 1 Used": "Used",
        "Filter 1 Enabled": "Enabled",
        "Filter 1 Shape": "Low Pass",
        "Filter 1 Slope": "12 dB/oct",
        "Filter 1 Freq": "5200 Hz",
        "EG Main Attack": "1.500 ms",
        "EG Main Decay": "620.0 ms",
        "EG Main Sustain": "-36.00 dB",
        "EG Main Release": "950.0 ms",
        "Chorus Enabled": "Enabled",
        "Chorus Amount": "35.00%",
    }

    stems = {}
    for name, patch in [
        ("synth_arp", patch_arp),
        ("synth_bass", patch_bass),
        ("synth_pad", patch_pad),
        ("synth_bell", patch_bell),
    ]:
        m_path = os.path.join(STEM_DIR, f"{name}.mid")
        w_path = os.path.join(STEM_DIR, f"{name}.wav")
        save_midi([tracks[name]], m_path)
        render_twin3_synth(m_path, w_path, patch)
        stems[name] = read_wav_float(w_path)
        pk = 20 * math.log10(max(1e-6, float(np.max(np.abs(stems[name])))))
        print(f"   [VSTi Twin 3] {name:12s} peak: {pk:6.1f} dBFS")

    # =========================================================================
    # 3. Render Acoustic / Electro-Mechanical Stems + IDM Micro-Beats
    # =========================================================================
    print("3. Rendering organic acoustic layers & IDM micro-percussion...")
    for name, gain in [("piano", 0.90), ("epiano", 0.85), ("cello", 0.85)]:
        m_path = os.path.join(STEM_DIR, f"{name}.mid")
        w_path = os.path.join(STEM_DIR, f"{name}.wav")
        save_midi([tracks[name]], m_path)
        render_fluidsynth(m_path, w_path, gain=gain)
        stems[name] = read_wav_float(w_path)
        pk = 20 * math.log10(max(1e-6, float(np.max(np.abs(stems[name])))))
        print(f"   [FluidSynth ] {name:12s} peak: {pk:6.1f} dBFS")

    stems["beats"] = synthesize_idm_micro_beats()
    print(f"   [IDM Engine ] {'beats':12s} peak: {20 * math.log10(max(1e-6, float(np.max(np.abs(stems['beats']))))):6.1f} dBFS")

    # Clean EQ sculpting per stem
    stems["synth_arp"] = highpass_fft(stems["synth_arp"], 135.0)
    stems["synth_pad"] = tilt_eq(highpass_fft(stems["synth_pad"], 95.0), 180.0, 1.0, 7500.0, -1.5)
    stems["synth_bell"] = highpass_fft(stems["synth_bell"], 260.0)
    stems["piano"] = tilt_eq(highpass_fft(stems["piano"], 65.0), 160.0, 1.2, 4800.0, -2.5)  # Intimate felt tone
    stems["epiano"] = tilt_eq(highpass_fft(stems["epiano"], 90.0), 220.0, 1.5, 5500.0, 1.0)
    stems["cello"] = tilt_eq(highpass_fft(stems["cello"], 75.0), 200.0, 1.0, 4500.0, -1.2)

    # Subtle sidechain-style rhythmic ducking on Pad & Bass when Kick hits in Shot 03-05
    kick_env = np.abs(tilt_eq(stems["beats"], 80.0, 6.0, 250.0, -18.0)).mean(axis=1)
    win = int(SAMPLE_RATE * 0.08)
    smooth_kick = np.convolve(kick_env, np.ones(win, dtype=np.float32) / win, mode="same")
    duck_curve = np.clip(1.0 - smooth_kick * 2.2, 0.72, 1.0)[:, None]
    stems["synth_pad"] *= duck_curve
    stems["synth_bass"] *= np.clip(1.0 - smooth_kick * 1.6, 0.78, 1.0)[:, None]

    # =========================================================================
    # 4. Process Stereo FX Buses via Local ValhallaDSP VST3 Plugins
    # =========================================================================
    print("4. Routing sends through ValhallaDelay, Supermassive, Shimmer & VintageVerb VST3s...")

    # FX 1: Tape Ping-Pong Delay on Synth Arp + Amber Bell (375ms dotted-8th L / 500ms quarter R @ 120BPM!)
    delay_in = os.path.join(STEM_DIR, "fx_delay_in.wav")
    delay_out = os.path.join(STEM_DIR, "fx_delay_wet.wav")
    write_wav_16bit(delay_in, highpass_fft(stems["synth_arp"] * 0.65 + stems["synth_bell"] * 0.75 + stems["epiano"] * 0.30, 180.0))
    process_vst3_fx(
        VST_DELAY,
        delay_in,
        delay_out,
        params=["Mix:100.0 %", "DelayStyle:PingPong", "DelayL_Ms:375.0 ms", "DelayR_Ms:500.0 ms", "Era:Tape", "Age:35.0 %"],
    )
    delay_wet = read_wav_float(delay_out)
    print("   [VST3] ValhallaDelay (Tape Dotted-8th Ping-Pong) rendered.")

    # FX 2: Cosmic Nebula Space on Synth Pad & Bell (ValhallaSupermassive)
    sm_in = os.path.join(STEM_DIR, "fx_supermassive_in.wav")
    sm_out = os.path.join(STEM_DIR, "fx_supermassive_wet.wav")
    write_wav_16bit(sm_in, highpass_fft(stems["synth_pad"] * 0.55 + stems["synth_bell"] * 0.80 + stems["synth_arp"] * 0.25, 160.0))
    process_vst3_fx(
        VST_SUPERMASSIVE,
        sm_in,
        sm_out,
        params=["Mix:100.0 %", "Delay_Ms:320.0 ms", "Feedback:66.0 %", "Density:88.0 %", "ModDepth:42.0 %", "HighCut:9500 Hz"],
    )
    supermassive_wet = read_wav_float(sm_out)
    print("   [VST3] ValhallaSupermassive (Nebula Synth Space) rendered.")

    # FX 3: Starlight Octave Shimmer Halo (ValhallaShimmer)
    shim_in = os.path.join(STEM_DIR, "fx_shimmer_in.wav")
    shim_out = os.path.join(STEM_DIR, "fx_shimmer_wet.wav")
    write_wav_16bit(shim_in, highpass_fft(stems["synth_pad"] * 0.40 + stems["synth_bell"] * 0.75 + stems["piano"] * 0.35, 240.0))
    process_vst3_fx(
        VST_SHIMMER,
        shim_in,
        shim_out,
        params=["wetDry:1.0", "shift:0.50", "feedback:0.48", "diffusion:0.92", "highCut:0.46", "Program:ConcertHall"],
    )
    shimmer_wet = read_wav_float(shim_out)
    print("   [VST3] ValhallaShimmer (Octave Harmonic Halo) rendered.")

    # FX 4: Organic Concert Hall for Felt Piano, Rhodes & Solo Cello (ValhallaVintageVerb)
    hall_in = os.path.join(STEM_DIR, "fx_hall_in.wav")
    hall_out = os.path.join(STEM_DIR, "fx_hall_wet.wav")
    write_wav_16bit(hall_in, highpass_fft(stems["piano"] * 0.65 + stems["epiano"] * 0.50 + stems["cello"] * 0.75, 120.0))
    process_vst3_fx(VST_HALL, hall_in, hall_out)
    hall_wet = read_wav_float(hall_out)
    print("   [VST3] ValhallaVintageVerb (Acoustic Glue Hall) rendered.")

    # =========================================================================
    # 5. Final Mix Balance, Dynamic Automation & FabFilter Pro-L 2 Mastering
    # =========================================================================
    print("5. Mixing & Mastering through FabFilter Pro-L 2 VST3...")
    t_axis = np.linspace(0.0, DURATION, TOTAL_SAMPLES, endpoint=False, dtype=np.float32)

    shimmer_env = np.interp(
        t_axis,
        [0.0, 11.8, 13.2, 22.0, 42.0, 45.8, 52.0, 54.2, 60.0, 64.8, 65.0],
        [0.08, 0.12, 0.32, 0.16, 0.20, 0.35, 0.22, 0.42, 0.50, 0.14, 0.0],
    ).astype(np.float32)[:, None]

    mix = (
        stems["synth_arp"] * 1.35
        + stems["synth_bass"] * 1.25
        + stems["synth_pad"] * 1.65
        + stems["synth_bell"] * 1.35
        + stems["beats"] * 0.92
        + stems["piano"] * 0.72
        + stems["epiano"] * 0.65
        + stems["cello"] * 0.60
        + delay_wet * 0.62
        + supermassive_wet * 0.55
        + shimmer_wet * shimmer_env * 0.48
        + hall_wet * 0.38
    )

    # Modern warm electronic master curve: tight sub <26Hz cut, silky air shelf at 10kHz
    mix = tilt_eq(highpass_fft(mix, 26.0), 95.0, 1.2, 10000.0, 1.2)
    fade_in = np.clip(t_axis / 0.20, 0.0, 1.0)[:, None]
    fade_out = np.clip((DURATION - t_axis) / 2.2, 0.0, 1.0)[:, None]
    mix = mix * fade_in * fade_out

    # Normalize pre-limiter to -1.2 dBFS -> gentle punch into FabFilter Pro-L 2
    pre_peak = float(np.max(np.abs(mix)))
    if pre_peak > 1e-6:
        mix *= (0.87 / pre_peak)

    pre_wav = os.path.join(STEM_DIR, "mix_pre_prol2.wav")
    post_wav = os.path.join(STEM_DIR, "mix_post_prol2.wav")
    write_wav_16bit(pre_wav, mix)
    process_vst3_fx(VST_PROL2, pre_wav, post_wav)
    master = read_wav_float(post_wav)

    final_peak = float(np.max(np.abs(master)))
    if final_peak > 1e-6:
        master *= (0.912 / final_peak)

    wav_out = os.path.join("promos", "lumen-soundtrack.wav")
    mp3_out = os.path.join("promos", "lumen-soundtrack.mp3")
    write_wav_16bit(wav_out, master)

    subprocess.run(
        ["ffmpeg", "-y", "-i", wav_out, "-b:a", "320k", mp3_out],
        check=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    rms_db = 20.0 * math.log10(max(1e-6, float(np.sqrt(np.mean(master ** 2)))))
    peak_db = 20.0 * math.log10(max(1e-6, float(np.max(np.abs(master)))))
    print(f"   Master exported -> {wav_out} & {mp3_out}")
    print(f"   Master stats: Peak = {peak_db:.2f} dBFS | Integrated RMS = {rms_db:.2f} dBFS")


if __name__ == "__main__":
    main()
