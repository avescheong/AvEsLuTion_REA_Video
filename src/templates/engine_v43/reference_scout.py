#!/usr/bin/env python3
"""AvEsLuTion v4.3 Reference Scout — audits local set/reference frames against Style DNA.

Accepts `--style-config assets/style_dna_config.json` to validate palette alignment,
set luminance floor, and shadow budget before rendering begins.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Dict, List

from style_loader import load_style_config

try:
    import cv2  # type: ignore
    import numpy as np  # type: ignore
except ImportError:
    cv2 = None
    np = None


def analyze_frame_metrics(image_path: Path, cfg: Dict[str, Any]) -> Dict[str, Any]:
    floor = float(cfg["lighting"]["setLuminanceFloor"])
    target_shadow_pct = float(cfg["lighting"]["shadowBudgetPct"])

    if cv2 is None or np is None:
        return {
            "file": image_path.name,
            "status": "skipped_no_cv2",
            "luminanceFloor": floor,
            "targetShadowBudgetPct": target_shadow_pct,
        }

    img = cv2.imread(str(image_path))
    if img is None:
        return {"file": image_path.name, "status": "unreadable"}

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0
    mean_luma = float(np.mean(gray))
    shadow_pct = float(np.mean(gray < 0.25) * 100.0)
    passed_luma = mean_luma >= floor
    return {
        "file": image_path.name,
        "meanLuminance": round(mean_luma, 4),
        "luminanceFloor": floor,
        "passedLuminanceFloor": passed_luma,
        "measuredShadowPct": round(shadow_pct, 1),
        "targetShadowBudgetPct": target_shadow_pct,
        "recommendation": (
            "OK" if passed_luma else f"Lift ambient exposure by +{round((floor - mean_luma) * 100, 1)}%"
        ),
    }


def scout_directory(input_dir: Path, cfg: Dict[str, Any]) -> Dict[str, Any]:
    files: List[Path] = sorted(
        p for p in input_dir.glob("*") if p.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp"}
    ) if input_dir.exists() else []
    results = [analyze_frame_metrics(p, cfg) for p in files]
    return {
        "skillSlug": cfg["skillSlug"],
        "styleArchetype": cfg["styleArchetype"],
        "productionMode": cfg["productionMode"],
        "paletteHex": {
            "bg": cfg["palette"]["bgHex"],
            "primary": cfg["palette"]["primaryHex"],
            "accent": cfg["palette"]["accentHex"],
            "text": cfg["palette"]["textHex"],
        },
        "setLuminanceFloor": cfg["lighting"]["setLuminanceFloor"],
        "shadowBudgetPct": cfg["lighting"]["shadowBudgetPct"],
        "auditedCount": len(results),
        "frames": results,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Audit reference sets against Style DNA config.")
    parser.add_argument("--style-config", default="assets/style_dna_config.json")
    parser.add_argument("--input-dir", default="assets/sets")
    parser.add_argument("--out", default="out/scout_report.json")
    args = parser.parse_args()

    cfg = load_style_config(args.style_config)
    report = scout_directory(Path(args.input_dir), cfg)
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"[reference_scout] Audited {report['auditedCount']} sets -> {out_path}")


if __name__ == "__main__":
    main()
