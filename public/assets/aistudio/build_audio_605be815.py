"""Deterministic 48kHz audio mixer & -14 LUFS master for Great Emu War Short."""
import json, math, subprocess
from pathlib import Path
import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly, butter, sosfilt

PROJ = Path(__file__).resolve().parent
PLAN = json.loads((PROJ / "plan.json").read_text(encoding="utf8"))
SR = 48000
DUR = PLAN["duration_s"]
N = int(math.ceil(DUR * SR))

# 1. Load & resample VO (24kHz -> 48kHz)
sr_in, vo_raw = wavfile.read(PROJ / "vo/voice.wav")
if vo_raw.ndim > 1:
    vo_raw = vo_raw.mean(axis=1)
vo_raw = vo_raw.astype(np.float32) / 32768.0
vo_48 = resample_poly(vo_raw, SR, sr_in).astype(np.float32)
vo = np.zeros(N, dtype=np.float32)
vo[:min(N, len(vo_48))] = vo_48[:min(N, len(vo_48))]

# Measure speech RMS & peak
speech_mask = np.abs(vo) > 0.02
vo_rms = float(np.sqrt(np.mean(vo[speech_mask]**2))) if np.any(speech_mask) else 0.12
vo_peak = float(np.max(np.abs(vo)))
print(f"VO 48kHz: rms={vo_rms:.4f}, peak={vo_peak:.4f}")

# 2. Synthesize original upbeat comedic outback marimba/pizzicato music bed (100% deterministic!)
t = np.arange(N, dtype=np.float32) / SR
music = np.zeros(N, dtype=np.float32)
bpm = 124.0
beat_s = 60.0 / bpm
# Playful C-major / D-mixolydian comedic bass + pluck arpeggio
bass_notes = [130.81, 146.83, 164.81, 196.00, 130.81, 164.81, 146.83, 98.00]
pluck_notes = [523.25, 659.25, 587.33, 783.99, 659.25, 523.25, 587.33, 440.00]
n_beats = int(DUR / beat_s) + 1
for bi in range(n_beats):
    t0 = bi * beat_s
    i0 = int(t0 * SR)
    # Bass bounce on every beat
    L = min(int(beat_s * 0.9 * SR), N - i0)
    if L > 0:
        tt = np.arange(L, dtype=np.float32) / SR
        f0 = bass_notes[bi % len(bass_notes)]
        env = np.exp(-tt * 7.5) * (1 - np.exp(-tt * 180.0))
        music[i0:i0+L] += 0.42 * env * (np.sin(2*np.pi*f0*tt) + 0.35*np.sin(4*np.pi*f0*tt))
    # Quirky marimba pluck on eighth notes
    for sub in (0.0, 0.5):
        j0 = int((t0 + sub * beat_s) * SR)
        L2 = min(int(0.22 * SR), N - j0)
        if L2 > 0:
            tt2 = np.arange(L2, dtype=np.float32) / SR
            f1 = pluck_notes[(bi * 2 + int(sub * 2)) % len(pluck_notes)]
            env2 = np.exp(-tt2 * 18.0) * (1 - np.exp(-tt2 * 260.0))
            music[j0:j0+L2] += 0.24 * env2 * np.sin(2*np.pi*f1*tt2)

# Gentle low-pass on music so it sits warmly under voice without clashing
sos = butter(3, 3200, btype="low", fs=SR, output="sos")
music = sosfilt(sos, music).astype(np.float32)
# Normalize music to -14 dB under speech RMS, plus -3 dB duck when voice speaks, plus 0.6s fade-out
m_rms = float(np.sqrt(np.mean(music**2))) + 1e-8
music *= (vo_rms * (10 ** (-14.0 / 20.0))) / m_rms

# Voice envelope for -3 dB ducking (fast attack, slow release)
win = int(0.06 * SR)
env_v = np.convolve(np.abs(vo), np.ones(win, dtype=np.float32)/win, mode="same")
duck = np.where(env_v > 0.015, 10 ** (-3.0 / 20.0), 1.0).astype(np.float32)
duck = np.convolve(duck, np.ones(int(0.12*SR), dtype=np.float32)/(0.12*SR), mode="same")
music *= duck
fade_n = int(0.65 * SR)
music[-fade_n:] *= np.linspace(1.0, 0.0, fade_n, dtype=np.float32)

# 3. Synthesize 9 deterministic story SFX cues leveled against voice!
rng = np.random.default_rng(1932)
def make_sfx(kind):
    if kind == "war_horn":
        tt = np.arange(int(0.65*SR), dtype=np.float32) / SR
        env = np.sin(np.pi * np.clip(tt/0.65, 0, 1)) ** 0.6
        return env * (np.sin(2*np.pi*130.8*tt) + 0.5*np.sin(2*np.pi*196.0*tt) + 0.3*np.sin(2*np.pi*261.6*tt))
    elif kind == "emu_squawk":
        tt = np.arange(int(0.38*SR), dtype=np.float32) / SR
        freq = 580 + 260*np.sin(2*np.pi*14*tt) - 350*tt
        env = np.exp(-tt * 6.5) * (1 - np.exp(-tt * 200))
        return env * np.sign(np.sin(2*np.pi*np.cumsum(freq)/SR)) * 0.6 + env * np.sin(2*np.pi*np.cumsum(freq)/SR) * 0.4
    elif kind == "wheat_chomp":
        tt = np.arange(int(0.45*SR), dtype=np.float32) / SR
        n = rng.normal(0, 1, len(tt)).astype(np.float32)
        pulses = np.maximum(0, np.sin(2*np.pi*7.5*tt)) ** 3
        return sosfilt(butter(2, [600, 3400], btype="band", fs=SR, output="sos"), n * pulses)
    elif kind == "bolt_cock":
        tt = np.arange(int(0.24*SR), dtype=np.float32) / SR
        n = rng.normal(0, 1, len(tt)).astype(np.float32)
        p1 = np.exp(-tt * 65.0)
        p2 = np.exp(-np.maximum(0, tt - 0.11) * 75.0) * (tt >= 0.11)
        return (p1 + p2) * (0.6*n + 0.4*np.sin(2*np.pi*1850*tt))
    elif kind == "record_scratch":
        tt = np.arange(int(0.32*SR), dtype=np.float32) / SR
        freq = 900 * np.exp(-tt * 5.0) + 220 * np.sin(2*np.pi*22*tt)
        env = np.sin(np.pi * tt / 0.32)
        return env * np.sin(2*np.pi*np.cumsum(freq)/SR)
    elif kind == "gun_jam_clank":
        tt = np.arange(int(0.35*SR), dtype=np.float32) / SR
        env = np.exp(-tt * 14.0)
        return env * (np.sin(2*np.pi*920*tt) + 0.7*np.sin(2*np.pi*1470*tt) + 0.5*rng.normal(0,1,len(tt)).astype(np.float32)*np.exp(-tt*25))
    elif kind == "whoosh_sprint":
        tt = np.arange(int(0.42*SR), dtype=np.float32) / SR
        n = rng.normal(0, 1, len(tt)).astype(np.float32)
        env = np.sin(np.pi * tt / 0.42) ** 1.5
        return sosfilt(butter(2, [350, 2600], btype="band", fs=SR, output="sos"), n) * env
    elif kind == "sad_trombone":
        tt = np.arange(int(0.85*SR), dtype=np.float32) / SR
        f = np.where(tt < 0.22, 311.1, np.where(tt < 0.44, 293.7, np.where(tt < 0.62, 277.2, 261.6 - 18*(tt-0.62))))
        env = np.exp(-tt * 1.4) * (1 - np.exp(-tt * 80))
        return env * (np.sin(2*np.pi*np.cumsum(f)/SR) + 0.4*np.sin(4*np.pi*np.cumsum(f)/SR))
    elif kind == "victory_ding":
        tt = np.arange(int(0.65*SR), dtype=np.float32) / SR
        env = np.exp(-tt * 5.5) * (1 - np.exp(-tt * 300))
        return env * (np.sin(2*np.pi*1046.5*tt) + 0.4*np.sin(2*np.pi*2093.0*tt))
    return np.zeros(int(0.1*SR), dtype=np.float32)

sfx_bus = np.zeros(N, dtype=np.float32)
target_sfx_peak = vo_peak * (10 ** (-8.0 / 20.0))
target_sfx_100ms_rms = vo_rms * (10 ** (-6.5 / 20.0))

for cue in PLAN["sfx"]:
    sig = make_sfx(cue["kind"]).astype(np.float32)
    # Short fade at both ends
    fe = min(int(0.01 * SR), len(sig)//4)
    if fe > 0:
        sig[:fe] *= np.linspace(0, 1, fe, dtype=np.float32)
        sig[-fe:] *= np.linspace(1, 0, fe, dtype=np.float32)
    # Level individually against BOTH voice peak (-8 dB) and loudest 100ms RMS (-6.5 dB under speech RMS)
    pk = float(np.max(np.abs(sig))) + 1e-8
    sig *= target_sfx_peak / pk
    w100 = int(0.10 * SR)
    if len(sig) >= w100:
        rms100 = float(np.sqrt(np.max(np.convolve(sig**2, np.ones(w100)/w100, mode="valid")))) + 1e-8
        if rms100 > target_sfx_100ms_rms:
            sig *= target_sfx_100ms_rms / rms100
    i0 = int(cue["t"] * SR)
    L = min(len(sig), N - i0)
    if L > 0:
        sfx_bus[i0:i0+L] += sig[:L]

mix = np.clip(vo + music + sfx_bus, -0.98, 0.98)
premaster = PROJ / "out/premaster.wav"
premaster.parent.mkdir(exist_ok=True)
wavfile.write(premaster, SR, (mix * 32767).astype(np.int16))

# 4. Two-pass FFmpeg loudnorm to -14 LUFS, -1 dBTP, LRA <= 7
master_wav = PROJ / "out/master.wav"
p1 = subprocess.run([
    "ffmpeg", "-y", "-i", str(premaster),
    "-af", "loudnorm=I=-14:TP=-1:LRA=7:print_format=json",
    "-f", "null", "-"
], capture_output=True, text=True)
js_start = p1.stderr.rfind("{")
js_end = p1.stderr.rfind("}") + 1
stats = json.loads(p1.stderr[js_start:js_end])
af2 = (
    f"loudnorm=I=-14:TP=-1:LRA=7:measured_I={stats['input_i']}:measured_TP={stats['input_tp']}:"
    f"measured_LRA={stats['input_lra']}:measured_thresh={stats['input_thresh']}:offset={stats['target_offset']}:linear=false"
)
subprocess.run(["ffmpeg", "-y", "-i", str(premaster), "-af", af2, "-ar", "48000", "-ac", "2", str(master_wav)], check=True, stderr=subprocess.DEVNULL)
print("Mastered audio to -14 LUFS:", master_wav)
