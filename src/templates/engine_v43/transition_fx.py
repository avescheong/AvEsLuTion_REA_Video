#!/usr/bin/env python3
"""AvEsLuTion v4.3 Transition FX — Whip-Pan smears, Eye-Pupil iris bridges & velocity blends."""
from __future__ import annotations

import math
from typing import Any

try:
    import cv2  # type: ignore
    import numpy as np  # type: ignore
except ImportError:
    cv2 = None
    np = None


def blend_transition(frame_a: Any, frame_b: Any, progress: float, mode: str = "whip_pan") -> Any:
    if cv2 is None or np is None:
        return frame_b if progress >= 0.5 else frame_a

    p = max(0.0, min(1.0, float(progress)))
    h, w = frame_a.shape[:2]

    if mode == "iris_portal":
        if p < 0.5:
            r = max(1, int((1.0 - p * 2.0) * max(w, h) * 0.72))
            src = frame_a
        else:
            r = max(1, int(((p - 0.5) * 2.0) * max(w, h) * 0.72))
            src = frame_b
        mask = np.zeros((h, w), dtype=np.uint8)
        cv2.circle(mask, (w // 2, h // 2), r, 255, -1)
        return cv2.bitwise_and(src, src, mask=mask)

    if mode == "whip_pan":
        shift = int(w * p)
        canvas = np.zeros_like(frame_a)
        if shift < w:
            canvas[:, : w - shift] = frame_a[:, shift:]
        if shift > 0:
            canvas[:, w - shift :] = frame_b[:, :shift]
        k = max(3, (int(math.sin(math.pi * p) * 21) | 1))
        kernel = np.zeros((k, k), dtype=np.float32)
        kernel[k // 2, :] = 1.0 / k
        return cv2.filter2D(canvas, -1, kernel)

    return cv2.addWeighted(frame_a, 1.0 - p, frame_b, p, 0.0)
