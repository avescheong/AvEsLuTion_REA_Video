#!/usr/bin/env python3
"""AvEsLuTion v4.3 Main Offline Video Engine — Data-Driven Multi-Plane 2.5D/3D Renderer.

Accepts `--style-config assets/style_dna_config.json` and `--storyboard assets/sample_storyboard.json`
to pipe deterministic frames straight into FFmpeg stdin at 7.7x-11.5x MoviePy speed.
"""
from __future__ import annotations

import argparse
import json
import math
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List

from cinema_fx import apply_cinema_fx, compute_rig_transform
from style_loader import load_style_config, rgb_to_bgr

try:
    import cv2  # type: ignore
    import numpy as np  # type: ignore
except ImportError:
    cv2 = None
    np = None


def render_shot_frame(
    t: float, shot: Dict[str, Any], cfg: Dict[str, Any]
) -> Any:
    if cv2 is None or np is None:
        raise RuntimeError("OpenCV (cv2) and NumPy are required to run engine.py")

    w = int(cfg["canvas"]["width"])
    h = int(cfg["canvas"]["height"])
    bg_bgr = rgb_to_bgr(tuple(cfg["palette"]["bgRgb"]))
    primary_bgr = rgb_to_bgr(tuple(cfg["palette"]["primaryRgb"]))
    accent_bgr = rgb_to_bgr(tuple(cfg["palette"]["accentRgb"]))

    start = float(shot.get("start", 0.0))
    end = max(start + 0.1, float(shot.get("end", start + 2.4)))
    u = max(0.0, min(1.0, (t - start) / (end - start)))
    rig = str(shot.get("rigId", "low_angle_push"))
    impacts = (
        [{"t0": start + (end - start) * 0.35, "amount": 0.72, "decay": 1.8}]
        if shot.get("impactShake")
        else []
    )
    pose = compute_rig_transform(rig, u, t, cfg, impacts)

    frame = np.full((h, w, 3), bg_bgr, dtype=np.uint8)
    pan = int((-160 + 320 * u) + pose["dx"])
    horizon_y = int(h * (0.58 - 0.16 * pose.get("craneLift", 0.0)))

    if rig == "top_down_crane":
        # X-Ray -90deg interior cutaway chamber + 8 radial rods + swinging pendulum
        cx, cy = int(w * 0.5 + pose["dx"]), int(h * 0.5 + pose["dy"])
        outer_r = int(min(w, h) * 0.34)
        cv2.circle(frame, (cx, cy), outer_r, primary_bgr, 14)
        for k in range(8):
            ang = (k / 8.0) * math.tau + u * 0.4
            rx = int(cx + math.cos(ang) * (outer_r - 12))
            ry = int(cy + math.sin(ang) * (outer_r - 12))
            cv2.line(frame, (cx, cy), (rx, ry), accent_bgr if k == 2 else primary_bgr, 4)
            cv2.circle(frame, (rx, ry), 14, accent_bgr, -1)
        px = int(cx + math.sin(t * 3.6) * (outer_r * 0.32))
        py = int(cy + math.cos(t * 2.1) * (outer_r * 0.14))
        cv2.line(frame, (cx, cy), (px, py), accent_bgr, 6)
        cv2.circle(frame, (px, py), 34, accent_bgr, -1)
    else:
        # Converging 3D perspective floor lines + Z=-6 architectural colonnade (0.35x parallax)
        for gx in range(-4, 5):
            cv2.line(
                frame,
                (int(w * 0.5 + pan * 0.25 + gx * (w * 0.05)), horizon_y),
                (int(w * 0.5 + pan * 1.15 + gx * (w * 0.28)), h),
                primary_bgr,
                2,
            )
        for col in range(-1, 4):
            x0 = int(pan * 0.38 + col * (w * 0.30))
            cv2.rectangle(frame, (x0, int(horizon_y - h * 0.34)), (x0 + int(w * 0.13), horizon_y), primary_bgr, -1)

        # Z=0 Character / Hero silhouette with breathing micro-life
        cx = int(w * 0.5 + (0 if rig == "orbital_hero" else pose["dx"] - pan * 0.28))
        cy = int(h * 0.62 + pose["dy"])
        head_r = int(78 * pose["charScale"])
        cv2.circle(frame, (cx, cy - 130), head_r, accent_bgr, -1)
        cv2.rectangle(frame, (cx - 90, cy - 48), (cx + 90, cy + 165), primary_bgr, -1)

        # Z=+1.8 Multi-bar foreground depth-gate occlusion (wooden city-gate bars / posts)
        if rig == "foreground_wipe":
            for bar in range(-1, 3):
                fg_x = int(bar * (w * 0.32) + (-220 + (w * 0.65) * u))
                cv2.rectangle(frame, (fg_x, 0), (fg_x + int(w * 0.08), h), (14, 16, 24), -1)

    frame = apply_cinema_fx(frame, pose, cfg)

    # Caption safe-zone bar at configured safeYRatio (default 72%)
    cap_y = int(h * float(cfg["captions"].get("safeYRatio", 0.72)))
    label = str(shot.get("script", ""))[:46]
    fill_bgr = rgb_to_bgr(tuple(cfg["captions"]["fillRgb"]))
    stroke_bgr = rgb_to_bgr(tuple(cfg["captions"]["strokeRgb"]))
    cv2.putText(frame, label, (int(w * 0.08), cap_y), cv2.FONT_HERSHEY_DUPLEX, 1.05, stroke_bgr, 7, cv2.LINE_AA)
    cv2.putText(frame, label, (int(w * 0.08), cap_y), cv2.FONT_HERSHEY_DUPLEX, 1.05, fill_bgr, 2, cv2.LINE_AA)
    return frame


def run_render(cfg: Dict[str, Any], shots: List[Dict[str, Any]], out_mp4: Path) -> None:
    w = int(cfg["canvas"]["width"])
    h = int(cfg["canvas"]["height"])
    fps = int(cfg["canvas"]["fps"])
    duration = max((float(s.get("end", 2.0)) for s in shots), default=float(cfg["canvas"]["durationSec"]))
    total_frames = max(1, int(round(duration * fps)))

    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "ffmpeg", "-y",
        "-f", "rawvideo", "-vcodec", "rawvideo",
        "-pix_fmt", "bgr24", "-s", f"{w}x{h}", "-r", str(fps),
        "-i", "-",
        "-c:v", "libx264", "-preset", "fast", "-crf", "18", "-pix_fmt", "yuv420p",
        str(out_mp4),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    assert proc.stdin is not None
    for i in range(total_frames):
        t = i / fps
        shot = next((s for s in shots if float(s["start"]) <= t < float(s["end"])), shots[-1])
        frame = render_shot_frame(t, shot, cfg)
        proc.stdin.write(frame.tobytes())
    proc.stdin.close()
    rc = proc.wait()
    if rc != 0:
        sys.exit(rc)
    print(f"[engine] Rendered {total_frames} frames ({w}x{h} @ {fps}fps) -> {out_mp4}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Render REA Style DNA video offline.")
    parser.add_argument("--style-config", default="assets/style_dna_config.json")
    parser.add_argument("--storyboard", default="assets/sample_storyboard.json")
    parser.add_argument("--out", default="out/final_video.mp4")
    args = parser.parse_args()

    cfg = load_style_config(args.style_config)
    sb_path = Path(args.storyboard)
    sb = json.loads(sb_path.read_text(encoding="utf-8")) if sb_path.exists() else {"shots": []}
    shots = sb.get("shots", [])
    if not shots:
        shots = [{"id": "S01", "start": 0.0, "end": 3.0, "rigId": "low_angle_push", "script": "Sample beat"}]
    run_render(cfg, shots, Path(args.out))


if __name__ == "__main__":
    main()
