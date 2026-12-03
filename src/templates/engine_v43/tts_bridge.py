#!/usr/bin/env python3
"""AvEsLuTion v4.3 TTS Bridge — offline VO-first timing manifest for Kokoro-82M / Piper / WAV."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Dict, List

from style_loader import load_style_config


def estimate_vo_timings(shots: List[Dict[str, Any]], cfg: Dict[str, Any]) -> Dict[str, Any]:
    wps = max(1.2, float(cfg["audio"].get("voWordsPerSec", 2.6)))
    cursor = 0.0
    beats = []
    for s in shots:
        text = str(s.get("script", "")).strip()
        words = len(text.split())
        est_sec = round(max(1.2, words / wps), 2)
        beats.append({
            "shotId": s.get("id", "S01"),
            "start": round(cursor, 2),
            "end": round(cursor + est_sec, 2),
            "wordCount": words,
            "text": text,
        })
        cursor += est_sec
    return {
        "engine": "kokoro-82m-offline",
        "wordsPerSec": wps,
        "totalEstimatedSec": round(cursor, 2),
        "beats": beats,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Build offline VO timing manifest.")
    parser.add_argument("--style-config", default="assets/style_dna_config.json")
    parser.add_argument("--storyboard", default="assets/sample_storyboard.json")
    parser.add_argument("--out", default="out/vo_timings.json")
    args = parser.parse_args()

    cfg = load_style_config(args.style_config)
    sb = json.loads(Path(args.storyboard).read_text(encoding="utf-8"))
    manifest = estimate_vo_timings(sb.get("shots", []), cfg)
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"[tts_bridge] Built VO timing sheet ({manifest['totalEstimatedSec']}s) -> {out}")


if __name__ == "__main__":
    main()
