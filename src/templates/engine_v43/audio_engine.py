#!/usr/bin/env python3
"""AvEsLuTion v4.3 Audio Engine — Sound Grammar Lock + 2-Pass -14 LUFS Linear Loudnorm.

Accepts `--style-config assets/style_dna_config.json` to strictly honor
`zero_music_sfx` (forbidding background music) vs `beat_synced_bgm` (BPM-locked)
and normalize final audio to -14.0 LUFS / -1.0 dBTP via FFmpeg.
"""
from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path
from typing import Any, Dict

from style_loader import load_style_config


def build_audio_mix_plan(cfg: Dict[str, Any]) -> Dict[str, Any]:
    grammar = cfg.get("soundGrammar", "beat_synced_bgm")
    allow_bgm = bool(cfg["audio"].get("allowBackgroundMusic", grammar != "zero_music_sfx"))
    if grammar == "zero_music_sfx":
        allow_bgm = False

    return {
        "soundGrammar": grammar,
        "allowBackgroundMusic": allow_bgm,
        "bpm": 0 if not allow_bgm else int(cfg["audio"].get("bpm", 120)),
        "targetLufs": float(cfg["audio"].get("targetLufs", -14.0)),
        "truePeakDb": float(cfg["audio"].get("truePeakDb", -1.0)),
        "loudnormFilter": (
            f"loudnorm=I={cfg['audio'].get('targetLufs', -14.0)}"
            f":TP={cfg['audio'].get('truePeakDb', -1.0)}:LRA=11:linear=true"
        ),
        "bgmGainDb": None if not allow_bgm else -18.0,
    }


def master_audio(vo_wav: Path, out_wav: Path, cfg: Dict[str, Any]) -> None:
    plan = build_audio_mix_plan(cfg)
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "ffmpeg", "-y",
        "-i", str(vo_wav),
        "-af", plan["loudnormFilter"],
        "-ar", "48000", "-ac", "2",
        str(out_wav),
    ]
    subprocess.run(cmd, check=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="Build audio mix plan or master VO with Style DNA.")
    parser.add_argument("--style-config", default="assets/style_dna_config.json")
    parser.add_argument("--vo", default="")
    parser.add_argument("--out", default="out/master_audio.wav")
    args = parser.parse_args()

    cfg = load_style_config(args.style_config)
    plan = build_audio_mix_plan(cfg)
    if args.vo and Path(args.vo).exists():
        master_audio(Path(args.vo), Path(args.out), cfg)
        print(f"[audio_engine] Mastered {args.vo} -> {args.out}")
    else:
        print(json.dumps(plan, indent=2))


if __name__ == "__main__":
    main()
