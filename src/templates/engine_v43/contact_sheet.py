#!/usr/bin/env python3
"""AvEsLuTion v4.3 Contact Sheet — builds a labeled QA grid PNG from rendered shot keyframes."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Dict

from style_loader import load_style_config, rgb_to_bgr

try:
    import cv2  # type: ignore
    import numpy as np  # type: ignore
except ImportError:
    cv2 = None
    np = None


def build_contact_sheet(cfg: Dict[str, Any], storyboard: Dict[str, Any], out_png: Path) -> None:
    if cv2 is None or np is None:
        raise RuntimeError("OpenCV (cv2) and NumPy are required to run contact_sheet.py")

    shots = storyboard.get("shots", [])
    cols = 3
    rows = max(1, (len(shots) + cols - 1) // cols)
    tile_w, tile_h = 360, 220
    pad = 16
    sheet_w = cols * tile_w + (cols + 1) * pad
    sheet_h = rows * tile_h + (rows + 1) * pad + 60

    bg_bgr = rgb_to_bgr(tuple(cfg["palette"]["bgRgb"]))
    accent_bgr = rgb_to_bgr(tuple(cfg["palette"]["accentRgb"]))
    text_bgr = rgb_to_bgr(tuple(cfg["palette"]["textRgb"]))
    canvas = np.full((sheet_h, sheet_w, 3), bg_bgr, dtype=np.uint8)

    header = f"AvEsLuTion QA Contact Sheet | {cfg['skillSlug']} | {len(shots)} shots"
    cv2.putText(canvas, header, (pad, 38), cv2.FONT_HERSHEY_SIMPLEX, 0.72, text_bgr, 2, cv2.LINE_AA)

    for idx, shot in enumerate(shots):
        r, c = divmod(idx, cols)
        x0 = pad + c * (tile_w + pad)
        y0 = 60 + pad + r * (tile_h + pad)
        cv2.rectangle(canvas, (x0, y0), (x0 + tile_w, y0 + tile_h), (24, 30, 44), -1)
        cv2.rectangle(canvas, (x0, y0), (x0 + tile_w, y0 + tile_h), accent_bgr, 2)
        title = f"{shot.get('id', 'S01')} | {shot.get('start', 0)}s-{shot.get('end', 2)}s"
        cam = str(shot.get("camera", ""))[:32]
        cv2.putText(canvas, title, (x0 + 12, y0 + 34), cv2.FONT_HERSHEY_SIMPLEX, 0.58, accent_bgr, 2, cv2.LINE_AA)
        cv2.putText(canvas, cam, (x0 + 12, y0 + 70), cv2.FONT_HERSHEY_SIMPLEX, 0.48, text_bgr, 1, cv2.LINE_AA)

    out_png.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out_png), canvas)


def main() -> None:
    parser = argparse.ArgumentParser(description="Render labeled QA contact sheet PNG.")
    parser.add_argument("--style-config", default="assets/style_dna_config.json")
    parser.add_argument("--storyboard", default="assets/sample_storyboard.json")
    parser.add_argument("--out", default="out/qa_contact_sheet.png")
    args = parser.parse_args()

    cfg = load_style_config(args.style_config)
    sb = json.loads(Path(args.storyboard).read_text(encoding="utf-8"))
    build_contact_sheet(cfg, sb, Path(args.out))
    print(f"[contact_sheet] Saved QA sheet -> {args.out}")


if __name__ == "__main__":
    main()
