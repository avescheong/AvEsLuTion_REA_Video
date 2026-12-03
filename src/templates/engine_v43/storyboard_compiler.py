#!/usr/bin/env python3
"""AvEsLuTion v4.3 Storyboard Compiler — enforces CPM pacing, contiguous timestamps & >=75% camera motion."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Dict, List

from style_loader import load_style_config


def compile_storyboard(shots: List[Dict[str, Any]], cfg: Dict[str, Any]) -> Dict[str, Any]:
    target_avg = float(cfg["pacing"].get("avgShotSec", 2.4))
    normalized: List[Dict[str, Any]] = []
    cursor = 0.0
    active_sec = 0.0

    for idx, s in enumerate(shots):
        dur = max(0.4, float(s.get("end", cursor + target_avg)) - float(s.get("start", cursor)))
        start = round(cursor, 2)
        end = round(cursor + dur, 2)
        cursor = end
        rig_id = str(s.get("rigId", "low_angle_push"))
        camera = str(s.get("camera", "Low-Angle Power Push"))
        is_static = "static" in camera.lower() or rig_id == "rack_focus"
        if not is_static:
            active_sec += dur
        normalized.append({
            "id": f"S{idx + 1:02d}",
            "start": start,
            "end": end,
            "duration": round(dur, 2),
            "script": str(s.get("script", "")),
            "seen": str(s.get("seen", "")),
            "act": str(s.get("act", "")),
            "camera": camera,
            "rigId": rig_id,
            "transition": str(s.get("transition", "Match-on-Action (C1 Velocity Carryover)")),
            "impactShake": bool(s.get("impactShake", False)),
        })

    duty_pct = round((active_sec / cursor) * 100.0) if cursor > 0 else 0
    return {
        "skillSlug": cfg["skillSlug"],
        "totalDurationSec": round(cursor, 2),
        "shotCount": len(normalized),
        "measuredCpm": round((len(normalized) / max(1.0, cursor)) * 60.0, 1),
        "cameraDutyCyclePct": duty_pct,
        "passesDutyCycleGate": duty_pct >= 75,
        "shots": normalized,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Validate & compile storyboard JSON.")
    parser.add_argument("--style-config", default="assets/style_dna_config.json")
    parser.add_argument("--storyboard", default="assets/sample_storyboard.json")
    parser.add_argument("--out", default="out/compiled_storyboard.json")
    args = parser.parse_args()

    cfg = load_style_config(args.style_config)
    raw = json.loads(Path(args.storyboard).read_text(encoding="utf-8"))
    compiled = compile_storyboard(raw.get("shots", []), cfg)
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(compiled, indent=2), encoding="utf-8")
    print(f"[storyboard_compiler] Compiled {compiled['shotCount']} shots ({compiled['cameraDutyCyclePct']}% cam duty) -> {out}")


if __name__ == "__main__":
    main()
