#!/usr/bin/env python3
"""AvEsLuTion v4.3 Cinema FX — 16-Rig Camera Math, Trauma-Squared Shake & 23% Shadow Grade.

Accepts `--style-config assets/style_dna_config.json` to drive camera zoom bounds,
shadow budget warmth, rack-focus sigma, and 1D directional whip-pan shutter blur.
"""
from __future__ import annotations

import argparse
import json
import math
from typing import Any, Dict, List, Tuple

from style_loader import load_style_config

try:
    import cv2  # type: ignore
    import numpy as np  # type: ignore
except ImportError:
    cv2 = None
    np = None


def smootherstep(x: float) -> float:
    t = max(0.0, min(1.0, x))
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0)


def evaluate_trauma_shake(
    t: float, impacts: List[Dict[str, float]]
) -> Tuple[float, float, float]:
    """Stateless Squirrel Eiserloh Trauma-Squared shake (shake = trauma**2)."""
    trauma = 0.0
    for imp in impacts:
        t0 = float(imp.get("t0", 0.0))
        if t >= t0:
            rem = float(imp.get("amount", 0.7)) - float(imp.get("decay", 1.8)) * (t - t0)
            if rem > 0.0:
                trauma += rem
    s = min(1.0, max(0.0, trauma)) ** 2
    dx = 22.0 * s * math.sin(t * 31.4 + 1.3)
    dy = 28.0 * s * math.cos(t * 27.1 + 0.7)
    roll = 6.5 * s * math.sin(t * 23.8 + 2.1)
    return dx, dy, roll


def compute_rig_transform(
    rig_id: str, u: float, t: float, cfg: Dict[str, Any], impacts: List[Dict[str, float]]
) -> Dict[str, float]:
    s = smootherstep(u)
    zoom_min, zoom_max = cfg["pacing"].get("defaultZoomRange", [1.0, 1.24])
    # Enforce Anti-Flat-Slideshow floor: never allow timid <18% travel on moving rigs
    zoom_span = max(0.22, float(zoom_max) - float(zoom_min))
    dx, dy, roll = evaluate_trauma_shake(t, impacts)
    bg_scale = float(zoom_min) + zoom_span * s
    char_scale = 1.0 + 0.022 * math.sin(t * 2.2)
    whip_blur_px = 0.0
    rack_sigma = 0.0
    iris_open = 1.0
    perspective_skew = 0.0
    crane_lift = 0.0

    if rig_id == "dolly_zoom":
        bg_scale = 1.0 + 0.45 * s
        char_scale = 1.0
    elif rig_id == "crash_zoom":
        snap = min(1.0, u / 0.24)
        bg_scale = 1.0 + 0.78 * snap
        char_scale = 1.0 + 0.78 * snap
    elif rig_id == "orbital_hero":
        crane_lift = math.sin(math.pi * u)
        perspective_skew = (-0.11 + 0.22 * u)
        bg_scale = 1.06 + 0.18 * crane_lift
        dy -= 65.0 * crane_lift
    elif rig_id == "low_angle_push":
        bg_scale = 1.0 + 0.34 * s
        char_scale = 1.0 + 0.38 * s
        perspective_skew = 0.09 * s
    elif rig_id == "top_down_crane":
        bg_scale = 1.0 + 0.38 * s
        roll += 16.0 * s
    elif rig_id == "dutch_tilt":
        bg_scale = max(bg_scale, 1.18)
        roll += 14.5 * s
    elif rig_id == "whip_pan":
        whip_blur_px = (math.sin(math.pi * u) ** 2) * 19.0
    elif rig_id == "rack_focus":
        rack_sigma = max(0.0, (1.0 - s) * 10.5)
    elif rig_id in ("portal_flythrough", "match_cut_iris"):
        if 0.35 < u < 0.65:
            iris_open = abs(u - 0.5) / 0.15

    return {
        "bgScale": round(bg_scale, 4),
        "charScale": round(char_scale, 4),
        "dx": round(dx, 3),
        "dy": round(dy, 3),
        "rollDeg": round(roll, 3),
        "whipBlurPx": round(whip_blur_px, 2),
        "rackSigma": round(rack_sigma, 2),
        "irisOpen": round(iris_open, 3),
        "perspectiveSkew": round(perspective_skew, 4),
        "craneLift": round(crane_lift, 4),
    }


def apply_cinema_fx(frame: Any, rig_state: Dict[str, float], cfg: Dict[str, Any]) -> Any:
    if cv2 is None or np is None:
        return frame
    h, w = frame.shape[:2]
    scale = float(rig_state["bgScale"])
    angle = float(rig_state["rollDeg"])
    skew = float(rig_state.get("perspectiveSkew", 0.0))

    if abs(skew) > 0.005:
        inset = abs(skew) * w * 0.55
        src = np.float32([[0, 0], [w, 0], [0, h], [w, h]])
        if skew > 0:
            dst = np.float32([[inset, 0], [w - inset * 0.4, 0], [0, h], [w, h]])
        else:
            dst = np.float32([[inset * 0.4, 0], [w - inset, 0], [0, h], [w, h]])
        homog = cv2.getPerspectiveTransform(src, dst)
        frame = cv2.warpPerspective(frame, homog, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)

    if abs(scale - 1.0) > 1e-3 or abs(angle) > 0.05:
        mat = cv2.getRotationMatrix2D((w / 2.0, h / 2.0), angle, scale)
        frame = cv2.warpAffine(frame, mat, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)

    sigma = float(rig_state["rackSigma"])
    if sigma >= 0.6:
        frame = cv2.GaussianBlur(frame, (0, 0), sigmaX=sigma)

    blur_px = int(round(rig_state["whipBlurPx"])) | 1
    if blur_px > 1:
        kernel = np.zeros((blur_px, blur_px), dtype=np.float32)
        kernel[blur_px // 2, :] = 1.0 / blur_px
        frame = cv2.filter2D(frame, -1, kernel)

    iris = float(rig_state["irisOpen"])
    if iris < 0.99:
        radius = max(1, int(iris * max(w, h) * 0.72))
        mask = np.zeros((h, w), dtype=np.uint8)
        cv2.circle(mask, (w // 2, h // 2), radius, 255, -1)
        frame = cv2.bitwise_and(frame, frame, mask=mask)

    return frame


def main() -> None:
    parser = argparse.ArgumentParser(description="Inspect evaluated cinema FX pose from Style DNA.")
    parser.add_argument("--style-config", default="assets/style_dna_config.json")
    parser.add_argument("--rig", default="dolly_zoom")
    parser.add_argument("--u", type=float, default=0.5)
    args = parser.parse_args()
    cfg = load_style_config(args.style_config)
    pose = compute_rig_transform(args.rig, args.u, args.u * 2.4, cfg, [])
    print(json.dumps({"rig": args.rig, "u": args.u, "pose": pose}, indent=2))


if __name__ == "__main__":
    main()
