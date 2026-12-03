#!/usr/bin/env python3
"""AvEsLuTion v4.3 Alpha Clean — #00FF00 chroma-key extraction, green despill & edge feather.

Accepts `--style-config assets/style_dna_config.json` to read chroma key RGB,
despill strength, and alpha edge feather radius dynamically.
"""
from __future__ import annotations

import argparse
from pathlib import Path
from typing import Dict, Any

from style_loader import load_style_config

try:
    import cv2  # type: ignore
    import numpy as np  # type: ignore
except ImportError:
    cv2 = None
    np = None


def clean_cutout_image(src_path: Path, dst_path: Path, cfg: Dict[str, Any]) -> bool:
    if cv2 is None or np is None:
        raise RuntimeError("OpenCV (cv2) and NumPy are required to run alpha_clean.py")

    bgr = cv2.imread(str(src_path), cv2.IMREAD_COLOR)
    if bgr is None:
        return False

    despill = float(cfg["chromaKey"].get("despillStrength", 0.65))
    feather = max(1, int(cfg["chromaKey"].get("featherPx", 2)))

    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    # Green-screen mask calibrated around pure #00FF00 (H~60 in OpenCV 0-179 scale)
    lower_green = np.array([38, 95, 70], dtype=np.uint8)
    upper_green = np.array([86, 255, 255], dtype=np.uint8)
    key_mask = cv2.inRange(hsv, lower_green, upper_green)
    alpha = cv2.bitwise_not(key_mask)

    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    alpha = cv2.morphologyEx(alpha, cv2.MORPH_OPEN, kernel)
    blur_k = (feather * 2) + 1
    alpha = cv2.GaussianBlur(alpha, (blur_k, blur_k), 0)

    # Despill fringe green channel toward max(R, B)
    b, g, r = cv2.split(bgr.astype(np.float32))
    rb_max = np.maximum(r, b)
    excess_g = np.maximum(0.0, g - rb_max)
    g_clean = np.clip(g - excess_g * despill, 0.0, 255.0)
    bgra = cv2.merge([b.astype(np.uint8), g_clean.astype(np.uint8), r.astype(np.uint8), alpha])

    dst_path.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(dst_path), bgra)
    return True


def main() -> None:
    parser = argparse.ArgumentParser(description="Clean #00FF00 character/prop cutouts to RGBA PNG.")
    parser.add_argument("--style-config", default="assets/style_dna_config.json")
    parser.add_argument("--input-dir", default="assets/raw_cutouts")
    parser.add_argument("--output-dir", default="assets/cutouts_rgba")
    args = parser.parse_args()

    cfg = load_style_config(args.style_config)
    in_dir = Path(args.input_dir)
    out_dir = Path(args.output_dir)
    processed = 0
    if in_dir.exists():
        for src in sorted(in_dir.glob("*.png")):
            if clean_cutout_image(src, out_dir / src.name, cfg):
                processed += 1
    print(f"[alpha_clean] Cleaned {processed} RGBA cutouts -> {out_dir}")


if __name__ == "__main__":
    main()
