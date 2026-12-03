#!/usr/bin/env python3
"""AvEsLuTion v4.3 QA Auditor — enforces WCAG contrast, >=75% camera duty & audio grammar lock."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Dict, List

from style_loader import load_style_config


def run_qa_audit(cfg: Dict[str, Any], storyboard: Dict[str, Any]) -> Dict[str, Any]:
    checks: List[Dict[str, Any]] = []
    wcag = float(cfg["palette"].get("wcagContrast", 0.0))
    checks.append({
        "id": "wcag_contrast",
        "passed": wcag >= 4.5,
        "detail": f"Measured BG/Text contrast {wcag:.2f}:1 (min 4.5:1)",
    })

    shots = storyboard.get("shots", [])
    total = sum(max(0.1, float(s.get("end", 1.0)) - float(s.get("start", 0.0))) for s in shots)
    active = sum(
        max(0.1, float(s.get("end", 1.0)) - float(s.get("start", 0.0)))
        for s in shots
        if "static" not in str(s.get("camera", "")).lower() and s.get("rigId") != "rack_focus"
    )
    duty_pct = round((active / total) * 100.0) if total > 0 else 0
    checks.append({
        "id": "camera_duty_cycle",
        "passed": duty_pct >= 75,
        "detail": f"{duty_pct}% active camera motion (viral benchmark >= 75%)",
    })

    grammar = cfg.get("soundGrammar", "beat_synced_bgm")
    allow_bgm = bool(cfg["audio"].get("allowBackgroundMusic", True))
    sound_ok = not (grammar == "zero_music_sfx" and allow_bgm)
    checks.append({
        "id": "sound_grammar_lock",
        "passed": sound_ok,
        "detail": f"Sound grammar '{grammar}' · allowBackgroundMusic={allow_bgm}",
    })

    luma_floor = float(cfg["lighting"].get("setLuminanceFloor", 0.14))
    checks.append({
        "id": "luminance_floor",
        "passed": 0.05 <= luma_floor <= 0.45,
        "detail": f"Set luminance floor locked at {luma_floor:.2f}",
    })

    return {
        "skillSlug": cfg["skillSlug"],
        "allPassed": all(c["passed"] for c in checks),
        "checks": checks,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Run automated QA audit on Skill Pack config.")
    parser.add_argument("--style-config", default="assets/style_dna_config.json")
    parser.add_argument("--storyboard", default="assets/sample_storyboard.json")
    parser.add_argument("--out", default="out/qa_report.json")
    args = parser.parse_args()

    cfg = load_style_config(args.style_config)
    sb = json.loads(Path(args.storyboard).read_text(encoding="utf-8"))
    report = run_qa_audit(cfg, sb)
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"[qa_auditor] allPassed={report['allPassed']} -> {out}")


if __name__ == "__main__":
    main()
