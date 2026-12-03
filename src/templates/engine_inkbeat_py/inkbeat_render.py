"""
Inkbeat-Shorts 3D Toon-Shaded Cartoon Engine (Offline Sandbox Implementation)
Implements the exact inkbeat-shorts rules:
- Real 3D perspective camera + deterministic beat rig (pure function of t)
- 6 act moods with warm/cool contrast, colored shadows, and mood-colored ink outlines
- 3D toon-shaded egg-head characters (3/4 yaw, lit/shadow form, blinks, expressions, heavy hull ink)
- 3D goofy 2m cartoon emus with articulated necks, beaks, running legs, and shaggy plumage
- Painted procedural textures (wood, wheat, earth, sky gradient, layered clouds) & >=14 props/framing
- Unlit high-contrast in-world sound-off tags
- 4x sub-frame 180-degree shutter motion blur + crisp Poppins ExtraBold 92px lowercase captions at 70% height
"""
import json
import math
import os
import re
import sys
from pathlib import Path
from multiprocessing import Pool, cpu_count

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

PROJ = Path(__file__).resolve().parent
PLAN = json.loads((PROJ / "plan.json").read_text(encoding="utf8"))
FONT_PATH = str(PROJ / "public/fonts/Poppins-ExtraBold.ttf")

# ---------------------------------------------------------------------------
# Deterministic hash & easing
# ---------------------------------------------------------------------------
def h1(n: float) -> float:
    x = math.sin(n * 127.1 + 311.7) * 43758.5453123
    return x - math.floor(x)

def clamp(x, lo, hi):
    return lo if x < lo else (hi if x > hi else x)

def lerp(a, b, t):
    return a + (b - a) * t

def smoothstep(t):
    t = clamp(t, 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)

def ease_in_out_cubic(t):
    t = clamp(t, 0.0, 1.0)
    return 4*t*t*t if t < 0.5 else 1 - ((-2*t + 2)**3) / 2

def ease_out_cubic(t):
    t = clamp(t, 0.0, 1.0)
    return 1 - (1 - t)**3

def hex_bgr(hx: str):
    hx = hx.lstrip("#")
    r, g, b = int(hx[0:2], 16), int(hx[2:4], 16), int(hx[4:6], 16)
    return (b, g, r)

def tint_bgr(bgr, mult):
    return tuple(int(clamp(c * m, 0, 255)) for c, m in zip(bgr, mult))

def blend_bgr(c1, c2, a):
    return tuple(int(clamp(c1[i] * (1 - a) + c2[i] * a, 0, 255)) for i in range(3))

# ---------------------------------------------------------------------------
# Mood definitions (from references/look-and-ink.md)
# ---------------------------------------------------------------------------
MOODS = {
    "day": {
        "sky": ("#2b7cd3", "#7ec4f2", "#f9dfa8"),
        "ground": ("#c97b42", "#9e5326"),
        "ink": "#1a1424",
        "char_ink": "#1b1a2a",
        "key_tint": (0.94, 0.98, 1.04),
        "shade_tint": (0.76, 0.72, 0.68),  # cool shadow
        "rim": "#fff4cf",
        "sun_pos": (0.78, 0.16),
        "sun_col": "#fff2be",
        "fog": "#e9d4a6",
        "grade_gain": (1.02, 1.01, 1.04),
        "vignette": 0.20,
    },
    "dusk": {
        "sky": ("#3a2c6e", "#c95d4a", "#f8b354"),
        "ground": ("#b86332", "#783a22"),
        "ink": "#1e0f14",
        "char_ink": "#1b1424",
        "key_tint": (0.85, 0.94, 1.10),
        "shade_tint": (0.82, 0.62, 0.66),
        "rim": "#ffd27a",
        "sun_pos": (0.22, 0.28),
        "sun_col": "#ffce6e",
        "fog": "#e59a62",
        "grade_gain": (0.98, 1.00, 1.06),
        "vignette": 0.24,
    },
    "cold": {
        "sky": ("#213b61", "#5784b3", "#b8d6eb"),
        "ground": ("#b5744a", "#7f4b32"),
        "ink": "#0a1420",
        "char_ink": "#141a2b",
        "key_tint": (1.06, 1.01, 0.94),
        "shade_tint": (0.84, 0.72, 0.64),
        "rim": "#dff2ff",
        "sun_pos": (0.76, 0.18),
        "sun_col": "#eaf6ff",
        "fog": "#aac7dc",
        "grade_gain": (1.04, 1.01, 0.96),
        "vignette": 0.22,
    },
    "lamp": {
        "sky": ("#141a5a", "#2a3a9a", "#5a6ad0"),
        "ground": ("#7d4d32", "#472c24"),
        "ink": "#160c10",
        "char_ink": "#111022",
        "key_tint": (0.82, 0.94, 1.12),
        "shade_tint": (0.95, 0.66, 0.56),  # luminous ultramarine shadow
        "rim": "#ffbe5e",
        "sun_pos": (0.80, 0.15),
        "sun_col": "#ffd88a",
        "fog": "#4d5bb8",
        "grade_gain": (1.02, 0.99, 1.03),
        "vignette": 0.26,
    },
    "golden": {
        "sky": ("#453878", "#e57a42", "#ffe082"),
        "ground": ("#c97b38", "#804322"),
        "ink": "#1e1008",
        "char_ink": "#1d131a",
        "key_tint": (0.84, 0.97, 1.12),
        "shade_tint": (0.82, 0.66, 0.68),
        "rim": "#ffe694",
        "sun_pos": (0.50, 0.26),
        "sun_col": "#fff0a8",
        "fog": "#f2b86d",
        "grade_gain": (0.98, 1.02, 1.08),
        "vignette": 0.22,
    },
}

# ---------------------------------------------------------------------------
# 3D Camera & Beat Rig (pure function of t)
# ---------------------------------------------------------------------------
class Camera3D:
    def __init__(self, pos, look, fov_deg, roll_deg, w, h):
        self.pos = np.array(pos, dtype=np.float64)
        self.look = np.array(look, dtype=np.float64)
        self.w = w
        self.h = h
        self.fov = math.radians(fov_deg)
        self.fy = (h * 0.5) / math.tan(self.fov * 0.5)
        self.fx = self.fy
        fwd = self.look - self.pos
        d = np.linalg.norm(fwd)
        self.fwd = fwd / max(d, 1e-6)
        up0 = np.array([0.0, 1.0, 0.0])
        right = np.cross(self.fwd, up0)
        rn = np.linalg.norm(right)
        if rn < 1e-6:
            right = np.array([1.0, 0.0, 0.0])
        else:
            right /= rn
        up = np.cross(right, self.fwd)
        cr, sr = math.cos(math.radians(roll_deg)), math.sin(math.radians(roll_deg))
        self.right = right * cr + up * sr
        self.up = -right * sr + up * cr

    def project(self, pt):
        v = np.asarray(pt, dtype=np.float64) - self.pos
        z = float(np.dot(v, self.fwd))
        if z < 0.15:
            return None
        x = float(np.dot(v, self.right))
        y = float(np.dot(v, self.up))
        sx = self.w * 0.5 + (x / z) * self.fx
        sy = self.h * 0.5 - (y / z) * self.fy
        return (sx, sy, z)

    def scale_at(self, z):
        return self.fy / max(z, 0.2)

# Shot base camera setups (faces framed at ~35-42% height, leaving 70% clear for captions)
SHOT_CAMERAS = {
    "S01": {"pos": [0.9, 1.35, 3.6], "look": [0.0, 1.05, 0.0], "fov": 64.0, "roll": 0.0},
    "S02": {"pos": [0.35, 1.35, 2.25], "look": [-0.15, 1.25, 0.0], "fov": 56.0, "roll": -1.5},
    "S03": {"pos": [-1.8, 2.55, 7.6], "look": [0.0, 0.95, 0.0], "fov": 68.0, "roll": 0.0},
    "S04": {"pos": [2.2, 1.15, 5.2], "look": [0.0, 1.15, 0.0], "fov": 66.0, "roll": 1.5},
    "S05": {"pos": [-1.6, 1.45, 5.0], "look": [0.1, 1.05, 0.0], "fov": 72.0, "roll": -2.5},
    "S06": {"pos": [0.6, 1.25, 4.9], "look": [0.0, 1.05, 0.0], "fov": 64.0, "roll": 0.0},
}

def get_shot_at(t):
    for s in PLAN["shots"]:
        if s["t"] <= t < s["end"]:
            return s
    return PLAN["shots"][-1]

def eval_camera(shot, t, w, h):
    base = SHOT_CAMERAS[shot["id"]]
    pos = np.array(base["pos"], dtype=np.float64)
    look = np.array(base["look"], dtype=np.float64)
    fov = float(base["fov"])
    roll = float(base["roll"])
    dt = max(0.0, t - shot["t"])

    # Continuous Shorts drift (~3%/s push + 2 deg/s lateral arc)
    vec = pos - look
    dist = np.linalg.norm(vec)
    drift_scale = max(0.78, 1.0 - 0.03 * dt)
    arc = math.radians(2.2 * dt * (1 if int(shot["id"][1:]) % 2 == 1 else -1))
    ca, sa = math.cos(arc), math.sin(arc)
    rx = vec[0] * ca - vec[2] * sa
    rz = vec[0] * sa + vec[2] * ca
    pos = look + np.array([rx, vec[1], rz]) * drift_scale

    # Special two-beat reveal on S02 ("On" close-up -> "giant birds." fast pull-out)
    if shot["id"] == "S02":
        rev = smoothstep((t - 3.55) / 0.65)
        pos = lerp(pos, np.array([0.85, 1.30, 4.65]), rev)
        look = lerp(look, np.array([0.25, 1.38, 0.0]), rev)
        fov = lerp(fov, 70.0, rev)

    # Fold active & completed beats inside this shot
    for b in PLAN["beats"]:
        if b["t"] < shot["t"] - 0.15 or b["t"] >= shot["end"]:
            continue
        if t < b["t"]:
            continue
        u = clamp((t - b["t"]) / max(b["dur"], 0.05), 0.0, 1.0)
        e = ease_out_cubic(u) if b["kind"] == "PUNCH" else ease_in_out_cubic(u)
        vec = pos - look
        kind = b["kind"]
        amt = b["amt"]
        if kind == "PUSH":
            pos = look + vec * (1.0 - amt * e)
        elif kind == "PULL":
            pos = look + vec * (1.0 - amt * e)
        elif kind == "MACRO":
            pos = look + vec * (1.0 - amt * e)
            fov -= 4.0 * e
        elif kind == "ORBIT":
            ang = math.radians(amt * e)
            c, s = math.cos(ang), math.sin(ang)
            pos = look + np.array([vec[0]*c - vec[2]*s, vec[1], vec[0]*s + vec[2]*c])
            roll += 2.8 * math.sin(math.pi * u)
        elif kind == "CRANE":
            pos[1] += amt * 2.2 * e
            look[1] += amt * 0.6 * e
        elif kind == "DOLLY":
            pos[0] += amt * 2.4 * e
        elif kind == "TILT":
            look[1] += 0.32 * e
        elif kind == "WHIP":
            ang = math.radians(amt * math.sin(math.pi * u))
            c, s = math.cos(ang), math.sin(ang)
            pos = look + np.array([vec[0]*c - vec[2]*s, vec[1], vec[0]*s + vec[2]*c])
            roll += 4.0 * math.sin(math.pi * u)
        elif kind == "PUNCH":
            fov -= 7.0 * math.sin(math.pi * min(1.0, u))
            pos = look + vec * (1.0 - amt * 0.5 * e)
        elif kind == "SHAKE":
            decay = (1.0 - u) ** 2
            pos[0] += math.sin(t * 58.0) * 0.09 * decay
            pos[1] += math.cos(t * 71.0) * 0.07 * decay
            roll += math.sin(t * 64.0) * 2.2 * decay

    # Clamp camera above ground (y >= 0.25m)
    pos[1] = max(0.25, pos[1])
    return Camera3D(pos, look, clamp(fov, 42.0, 92.0), roll, w, h)

# ---------------------------------------------------------------------------
# Procedural painted background (sky gradient + clouds + ground + texture)
# ---------------------------------------------------------------------------
_NOISE_CACHE = {}
def get_paint_noise(w, h):
    key = (w, h)
    if key not in _NOISE_CACHE:
        rng = np.random.default_rng(1932)
        # Multi-scale painted brush texture (no per-pixel noise < 3px)
        small = rng.normal(0.0, 1.0, (max(4, h // 12), max(4, w // 12))).astype(np.float32)
        med = rng.normal(0.0, 1.0, (max(4, h // 5), max(4, w // 5))).astype(np.float32)
        n1 = cv2.resize(small, (w, h), interpolation=cv2.INTER_CUBIC)
        n2 = cv2.resize(med, (w, h), interpolation=cv2.INTER_LINEAR)
        # Horizontal brush stroke stretch
        brush = cv2.GaussianBlur(n2, (15, 3), 0)
        _NOISE_CACHE[key] = (n1 * 0.6 + brush * 0.4)
    return _NOISE_CACHE[key]

def draw_sky_and_ground(img, cam, mood_name, t):
    h, w = img.shape[:2]
    m = MOODS[mood_name]
    # Horizon screen y from camera pitch
    horiz_pt = cam.project(cam.pos + np.array([cam.fwd[0], 0.0, cam.fwd[2]]) * 50.0)
    hy = int(horiz_pt[1]) if horiz_pt is not None else int(h * 0.45)
    hy = int(clamp(hy, h * 0.18, h * 0.72))

    c_top = np.array(hex_bgr(m["sky"][0]), dtype=np.float32)
    c_mid = np.array(hex_bgr(m["sky"][1]), dtype=np.float32)
    c_hor = np.array(hex_bgr(m["sky"][2]), dtype=np.float32)

    ys = np.arange(h, dtype=np.float32)[:, None]
    sky_u = np.clip(ys / max(hy, 1), 0.0, 1.0)
    sky_grad = np.where(
        sky_u < 0.55,
        c_top * (1 - sky_u / 0.55) + c_mid * (sky_u / 0.55),
        c_mid * (1 - (sky_u - 0.55) / 0.45) + c_hor * ((sky_u - 0.55) / 0.45),
    )

    g_far = np.array(hex_bgr(m["ground"][0]), dtype=np.float32)
    g_near = np.array(hex_bgr(m["ground"][1]), dtype=np.float32)
    g_u = np.clip((ys - hy) / max(h - hy, 1), 0.0, 1.0)
    g_grad = g_far * (1 - g_u**0.7) + g_near * (g_u**0.7)

    bg = np.where(ys < hy, sky_grad, g_grad)
    img[:] = np.broadcast_to(bg[:, None, :], (h, w, 3)).astype(np.uint8)

    # Painted ground texture & distant wheat/earth striations (texture energy >= 0.45)
    noise = get_paint_noise(w, h)
    ground_slice = img[hy:, :, :].astype(np.float32)
    gn = noise[hy:, :]
    ground_slice += gn[:, :, None] * 6.0
    # Subtle perspective furrow bands on ground
    gy = np.arange(h - hy, dtype=np.float32)[:, None]
    stripes = np.sin(np.sqrt(gy + 12.0) * 1.25 + cam.pos[2] * 0.5) * 4.5
    ground_slice += stripes[:, :, None]
    img[hy:, :, :] = np.clip(ground_slice, 0, 255).astype(np.uint8)

    # Sun disc with soft halo (kept sensible size so it never washes the sky cream)
    sx = int(m["sun_pos"][0] * w - math.atan2(cam.fwd[0], -cam.fwd[2]) * w * 0.15)
    sy = int(m["sun_pos"][1] * h)
    sun_r = int(w * 0.055)
    overlay = img.copy()
    cv2.circle(overlay, (sx, sy), int(sun_r * 2.4), hex_bgr(m["sun_col"]), -1, cv2.LINE_AA)
    cv2.addWeighted(overlay, 0.22, img, 0.78, 0, img)
    cv2.circle(img, (sx, sy), sun_r, hex_bgr(m["sun_col"]), -1, cv2.LINE_AA)
    cv2.circle(img, (sx, sy), int(sun_r * 0.65), (240, 252, 255), -1, cv2.LINE_AA)

    # Painterly layered 3D clouds (no outlines on sky/clouds)
    cam_yaw = math.atan2(cam.fwd[0], -cam.fwd[2])
    cloud_lit = blend_bgr((255, 252, 245), hex_bgr(m["sky"][2]), 0.28)
    cloud_shd = blend_bgr(hex_bgr(m["sky"][1]), hex_bgr(m["sky"][0]), 0.35)
    for ci in range(7):
        depth = 0.25 + 0.55 * h1(ci * 3.1)
        cx = int(((h1(ci * 7.3) * 1.4 - 0.2) - cam_yaw * depth * 0.45 + t * 0.004 * depth) * w)
        cy = int((0.10 + h1(ci * 5.7) * 0.22) * hy * 1.8)
        cr = int(w * (0.055 + 0.045 * h1(ci * 9.1)))
        for offx, offy, rad in [(-0.85, 0.15, 0.65), (0.0, -0.1, 1.0), (0.85, 0.12, 0.72), (0.35, 0.22, 0.75)]:
            px, py, pr = int(cx + offx * cr), int(cy + offy * cr), int(rad * cr)
            cv2.circle(img, (px, py + int(pr * 0.18)), pr, cloud_shd, -1, cv2.LINE_AA)
            cv2.circle(img, (px, py), int(pr * 0.94), cloud_lit, -1, cv2.LINE_AA)

    # Distant outback mesas / hills along horizon (aerial perspective)
    mesa_col = blend_bgr(hex_bgr(m["ground"][0]), hex_bgr(m["fog"]), 0.55)
    mesa_shd = blend_bgr(hex_bgr(m["ground"][1]), hex_bgr(m["fog"]), 0.45)
    for mi in range(5):
        mx = int(((mi * 0.32 - 0.15) - cam_yaw * 0.35) * w)
        mw = int(w * (0.28 + 0.14 * h1(mi * 4.2)))
        mh = int(h * (0.045 + 0.03 * h1(mi * 8.4)))
        pts = np.array([
            [mx - mw//2, hy + 2],
            [mx - mw//3, hy - mh],
            [mx + mw//4, hy - int(mh * 0.92)],
            [mx + mw//2, hy + 2],
        ], dtype=np.int32)
        cv2.fillPoly(img, [pts], mesa_col, cv2.LINE_AA)
        pts_s = np.array([
            [mx + mw//12, hy + 2],
            [mx + mw//12, hy - int(mh * 0.94)],
            [mx + mw//4, hy - int(mh * 0.92)],
            [mx + mw//2, hy + 2],
        ], dtype=np.int32)
        cv2.fillPoly(img, [pts_s], mesa_shd, cv2.LINE_AA)

    return hy

# ---------------------------------------------------------------------------
# 3D Drawing Primitives (Z-sorted painter list with toon form + colored ink)
# ---------------------------------------------------------------------------
def draw_3d_box(img, cam, center, size, yaw, col_bgr, mood, ink_px=3, label=None, label_bg=None):
    """Draw a 3D oriented box with lit top/front, shadow side, top bevel highlight, and mood ink."""
    cx, cy, cz = center
    sx, sy, sz = size[0]*0.5, size[1]*0.5, size[2]*0.5
    c, s = math.cos(yaw), math.sin(yaw)
    local = [
        (-sx, -sy, -sz), (sx, -sy, -sz), (sx, sy, -sz), (-sx, sy, -sz),
        (-sx, -sy,  sz), (sx, -sy,  sz), (sx, sy,  sz), (-sx, sy,  sz),
    ]
    pts2 = []
    zs = []
    for lx, ly, lz in local:
        wx = cx + lx*c - lz*s
        wy = cy + ly
        wz = cz + lx*s + lz*c
        p = cam.project((wx, wy, wz))
        if p is None:
            return
        pts2.append((int(p[0]), int(p[1])))
        zs.append(p[2])

    m = MOODS[mood]
    ink = hex_bgr(m["ink"])
    lit = tint_bgr(col_bgr, m["key_tint"])
    mid = col_bgr
    shd = tint_bgr(col_bgr, m["shade_tint"])
    top_c = blend_bgr(lit, (255, 250, 240), 0.18)

    faces = [
        ([4, 5, 6, 7], lit, "front"),
        ([1, 0, 3, 2], shd, "back"),
        ([5, 1, 2, 6], shd, "right"),
        ([0, 4, 7, 3], mid, "left"),
        ([3, 7, 6, 2], top_c, "top"),
    ]
    # Back-face cull in screen space (signed area) + draw far-to-near
    vis = []
    for idx, fcol, fname in faces:
        poly = [pts2[i] for i in idx]
        # signed area
        area = 0.0
        for i in range(4):
            x1, y1 = poly[i]
            x2, y2 = poly[(i+1) % 4]
            area += (x1 * y2 - x2 * y1)
        if area < 0:  # front-facing in screen coords (y down)
            zavg = sum(zs[i] for i in idx) * 0.25
            vis.append((zavg, poly, fcol, fname))
    vis.sort(key=lambda x: -x[0])

    # Distance-scaled ink width
    zmean = sum(zs) / 8.0
    ipx = max(1, int(round(ink_px * clamp(4.5 / max(zmean, 1.5), 0.5, 1.35))))
    for _, poly, fcol, fname in vis:
        arr = np.array(poly, dtype=np.int32)
        cv2.fillPoly(img, [arr], fcol, cv2.LINE_AA)
        # Subtle painted plank/grain lines inside face
        if fname in ("front", "left", "right") and zmean < 12.0:
            for k in (1, 2):
                a = k / 3.0
                p1 = (int(lerp(poly[0][0], poly[3][0], a)), int(lerp(poly[0][1], poly[3][1], a)))
                p2 = (int(lerp(poly[1][0], poly[2][0], a)), int(lerp(poly[1][1], poly[2][1], a)))
                cv2.line(img, p1, p2, blend_bgr(fcol, ink, 0.22), 1, cv2.LINE_AA)
        cv2.polylines(img, [arr], True, ink, ipx, cv2.LINE_AA)

        # Unlit sound-off tag painted directly onto front face!
        if label and fname == "front":
            # Compute face bounding center & size
            xs = [p[0] for p in poly]
            ys = [p[1] for p in poly]
            cx2 = int(sum(xs) * 0.25)
            cy2 = int(sum(ys) * 0.25)
            fw = max(20, max(xs) - min(xs))
            fh = max(16, max(ys) - min(ys))
            if label_bg:
                # inset plaque
                in_poly = np.array([[int(lerp(cx2, p[0], 0.88)), int(lerp(cy2, p[1], 0.84))] for p in poly], dtype=np.int32)
                cv2.fillPoly(img, [in_poly], hex_bgr(label_bg), cv2.LINE_AA)
            draw_unlit_tag(img, label, cx2, cy2, fw * 0.85, fh * 0.72)

def draw_unlit_tag(img, text, cx, cy, max_w, max_h):
    """High-contrast unlit painted lettering directly on a world prop."""
    pil = Image.fromarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
    draw = ImageDraw.Draw(pil)
    fsize = max(14, int(min(max_h * 0.58, max_w / max(len(text) * 0.56, 1.0))))
    font = ImageFont.truetype(FONT_PATH, fsize)
    bbox = draw.textbbox((0, 0), text, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    tx, ty = int(cx - tw * 0.5), int(cy - th * 0.55)
    # Dark ink outline + pure unlit cream/white text
    draw.text((tx, ty), text, font=font, fill=(255, 250, 232), stroke_width=max(2, fsize // 10), stroke_fill=(24, 18, 28))
    img[:] = cv2.cvtColor(np.array(pil), cv2.COLOR_RGB2BGR)

def draw_contact_shadow(img, cam, x, z, radius, mood):
    p = cam.project((x, 0.02, z))
    if p is None:
        return
    sc = cam.scale_at(p[2])
    rx = int(radius * sc)
    ry = max(3, int(rx * 0.32))
    if rx < 2:
        return
    m = MOODS[mood]
    ov = img.copy()
    cv2.ellipse(ov, (int(p[0]), int(p[1])), (rx, ry), 0, 0, 360, hex_bgr(m["ink"]), -1, cv2.LINE_AA)
    cv2.addWeighted(ov, 0.36, img, 0.64, 0, img)

def draw_shaded_egg(img, cx, cy, rx, ry, base_bgr, mood, ink_px, light_dir=1.0, rim=True):
    """Toon-shaded 3D oval/egg form with lit side, shadow side, soft rim, and heavy ink hull."""
    m = MOODS[mood]
    ink = hex_bgr(m["char_ink"])
    lit = tint_bgr(base_bgr, m["key_tint"])
    shd = tint_bgr(base_bgr, m["shade_tint"])
    rim_c = hex_bgr(m["rim"])

    # Heavy character inverted-hull ink backing
    cv2.ellipse(img, (cx, cy), (rx + ink_px, ry + ink_px), 0, 0, 360, ink, -1, cv2.LINE_AA)
    # Base shadow tone
    cv2.ellipse(img, (cx, cy), (rx, ry), 0, 0, 360, shd, -1, cv2.LINE_AA)
    # Lit form shifted toward key light
    lx = int(cx + light_dir * rx * 0.16)
    ly = int(cy - ry * 0.10)
    cv2.ellipse(img, (lx, ly), (int(rx * 0.84), int(ry * 0.86)), 0, 0, 360, lit, -1, cv2.LINE_AA)
    # Soft specular / rim crescent on opposite side
    if rim and rx > 12:
        rx2 = int(cx - light_dir * rx * 0.72)
        cv2.ellipse(img, (cx, cy), (int(rx * 0.93), int(ry * 0.93)), 0,
                    155 if light_dir > 0 else -25, 215 if light_dir > 0 else 35,
                    rim_c, max(2, rx // 14), cv2.LINE_AA)
    # Crisp outer ink ring
    cv2.ellipse(img, (cx, cy), (rx, ry), 0, 0, 360, ink, max(2, int(ink_px * 0.6)), cv2.LINE_AA)

# ---------------------------------------------------------------------------
# 3D Cartoon Soldier Character (follows references/characters.md family!)
# ---------------------------------------------------------------------------
def draw_soldier(img, cam, pos, yaw_deg, mood, t, expr="smirk", pose="stand", seed=1.0):
    x, y, z = pos
    draw_contact_shadow(img, cam, x, z, 0.48, mood)
    # Idle breathing & subtle bounce
    breath = math.sin(t * 2.4 + seed) * 0.018
    p_feet = cam.project((x, y, z))
    p_hip = cam.project((x, y + 0.96, z))
    p_chest = cam.project((x, y + 1.16 + breath, z))
    p_head = cam.project((x, y + 1.60 + breath * 1.2, z))
    if not all((p_feet, p_hip, p_chest, p_head)):
        return

    sc = cam.scale_at(p_head[2])
    m = MOODS[mood]
    ink = hex_bgr(m["char_ink"])
    # Character ink: 8-10px in close-ups, scaled proportionally
    c_ink = int(clamp(sc * 0.018, 3, 10))
    khaki_top = hex_bgr("#b89d66")
    khaki_bot = hex_bgr("#7d6a42")
    skin = hex_bgr("#ebb794")  # warm real skin, capped below pure white
    hat_c = hex_bgr("#8f7448")
    boot_c = hex_bgr("#3d2b1f")

    hx, hy = int(p_head[0]), int(p_head[1])
    cx, cy = int(p_chest[0]), int(p_chest[1])
    fx, fy = int(p_feet[0]), int(p_feet[1])
    ipx, ipy = int(p_hip[0]), int(p_hip[1])

    # Legs & boots (hidden when seated inside truck cab or standing inside truck bed)
    leg_w = max(5, int(sc * 0.085))
    stride = math.sin(t * 9.0 + seed) * int(sc * 0.14) if pose == "run" else 0
    if pose not in ("in_cab", "in_bed", "hold_gun"):
      for side, sgn in [(-1, -1), (1, 1)]:
          lx = ipx + int(sgn * sc * 0.11)
          bx = fx + int(sgn * sc * 0.13) + stride * sgn
          by = fy - abs(stride) // 4
          cv2.line(img, (lx, ipy), (bx, by), ink, leg_w + c_ink * 2, cv2.LINE_AA)
          cv2.line(img, (lx, ipy), (bx, by), tint_bgr(khaki_bot, m["key_tint"]), leg_w, cv2.LINE_AA)
          # Boot
          cv2.ellipse(img, (bx + int(sgn * sc * 0.04), by), (int(sc * 0.09), int(sc * 0.055)), 0, 0, 360, ink, -1, cv2.LINE_AA)
          cv2.ellipse(img, (bx + int(sgn * sc * 0.04), by), (int(sc * 0.075), int(sc * 0.042)), 0, 0, 360, boot_c, -1, cv2.LINE_AA)

    # Torso (block/barrel 0.28h wide)
    tw, th = max(12, int(sc * 0.23)), max(16, int(sc * 0.28))
    draw_shaded_egg(img, cx, cy, tw, th, khaki_top, mood, c_ink, light_dir=1.0)
    # Cross belt / pockets
    belt_c = hex_bgr("#5c4028")
    cv2.line(img, (cx - int(tw*0.75), cy - int(th*0.55)), (cx + int(tw*0.65), cy + int(th*0.65)), belt_c, max(3, int(sc*0.04)), cv2.LINE_AA)
    cv2.line(img, (cx - int(tw*0.85), cy + int(th*0.45)), (cx + int(tw*0.85), cy + int(th*0.45)), belt_c, max(3, int(sc*0.045)), cv2.LINE_AA)

    # Arms + mitten hands (with white flag in surrender pose!)
    arm_w = max(4, int(sc * 0.065))
    sh_y = cy - int(th * 0.45)
    for sgn in (-1, 1):
        sx = cx + int(sgn * tw * 0.88)
        if pose == "surrender" and sgn == 1:
            ex = sx + int(sc * 0.28)
            ey = sh_y - int(sc * 0.34) + int(math.sin(t * 5.0) * sc * 0.06)
            # White surrender flag on stick!
            fx2 = ex + int(sc * 0.10)
            fy2 = ey - int(sc * 0.42)
            cv2.line(img, (ex, ey), (fx2, fy2), ink, max(3, c_ink), cv2.LINE_AA)
            cv2.line(img, (ex, ey), (fx2, fy2), hex_bgr("#a88054"), max(2, c_ink//2), cv2.LINE_AA)
            wave = int(math.sin(t * 7.0) * sc * 0.04)
            flag_pts = np.array([
                [fx2, fy2],
                [fx2 + int(sc*0.34), fy2 + int(sc*0.05) + wave],
                [fx2 + int(sc*0.30), fy2 + int(sc*0.24) - wave],
                [fx2, fy2 + int(sc*0.22)],
            ], dtype=np.int32)
            cv2.fillPoly(img, [flag_pts], (245, 246, 250), cv2.LINE_AA)
            cv2.polylines(img, [flag_pts], True, ink, max(2, c_ink//2), cv2.LINE_AA)
        elif pose in ("panic", "in_bed"):
            ex = sx + int(sgn * sc * 0.25)
            ey = sh_y - int(sc * 0.26) + int(math.sin(t * 14.0 + sgn) * sc * 0.06)
        elif pose == "hold_gun":
            ex = cx + int(sc * 0.26)
            ey = cy + int(sc * 0.02)
        else:
            ex = sx + int(sgn * sc * 0.14)
            ey = cy + int(sc * 0.14) + int(math.sin(t * 3.0 + sgn) * sc * 0.02)
        cv2.line(img, (sx, sh_y), (ex, ey), ink, arm_w + c_ink * 2, cv2.LINE_AA)
        cv2.line(img, (sx, sh_y), (ex, ey), tint_bgr(khaki_top, m["key_tint"]), arm_w, cv2.LINE_AA)
        cv2.circle(img, (ex, ey), max(4, int(sc * 0.055)) + c_ink//2, ink, -1, cv2.LINE_AA)
        cv2.circle(img, (ex, ey), max(4, int(sc * 0.055)), skin, -1, cv2.LINE_AA)

    # Neck
    cv2.rectangle(img, (hx - int(sc*0.06), cy - th), (hx + int(sc*0.06), hy + int(sc*0.14)), skin, -1)

    # 3/4 Egg Head (0.27h wide)
    hrx, hry = max(14, int(sc * 0.23)), max(16, int(sc * 0.26))
    yaw_off = int(hrx * 0.22 * (1 if yaw_deg >= 0 else -1))
    # Ear on far side
    ear_x = hx - int(hrx * 0.92 * (1 if yaw_deg >= 0 else -1))
    cv2.circle(img, (ear_x, hy + int(hry*0.05)), max(4, int(hrx*0.24)) + c_ink//2, ink, -1, cv2.LINE_AA)
    cv2.circle(img, (ear_x, hy + int(hry*0.05)), max(4, int(hrx*0.24)), tint_bgr(skin, m["shade_tint"]), -1, cv2.LINE_AA)

    draw_shaded_egg(img, hx, hy, hrx, hry, skin, mood, c_ink, light_dir=1.0)

    # Deterministic blink (every ~3.9s, 0.1s long, none in first 0.6s)
    blink_phase = (t + seed * 1.1) % 3.9
    is_blink = (t > 0.6) and (blink_phase < 0.11)

    # Drawn Face (oval eyes + highlights, arched brows, nose, expression mouth, blush)
    eye_y = hy - int(hry * 0.04)
    erx = max(3, int(hrx * 0.16))
    ery = max(4, int(hry * (0.24 if expr in ("shock", "panic") else 0.19)))
    for ex_off in (-int(hrx * 0.28), int(hrx * 0.34)):
        ex = hx + yaw_off + ex_off
        if is_blink:
            cv2.line(img, (ex - erx, eye_y), (ex + erx, eye_y), ink, max(2, c_ink//2), cv2.LINE_AA)
        else:
            cv2.ellipse(img, (ex, eye_y), (erx, ery), 0, 0, 360, (248, 250, 252), -1, cv2.LINE_AA)
            cv2.ellipse(img, (ex, eye_y), (erx, ery), 0, 0, 360, ink, max(2, c_ink//3), cv2.LINE_AA)
            pr = max(2, int(erx * (0.42 if expr in ("shock", "panic") else 0.58)))
            cv2.circle(img, (ex + int(yaw_off * 0.15), eye_y), pr, ink, -1, cv2.LINE_AA)
            cv2.circle(img, (ex - pr//2, eye_y - pr//2), max(1, pr//2), (255, 255, 255), -1, cv2.LINE_AA)
        # Brows
        by = eye_y - ery - int(hry * 0.12)
        if expr in ("shock", "panic"):
            cv2.line(img, (ex - erx, by - 4), (ex + erx, by - 8), ink, max(3, c_ink//2), cv2.LINE_AA)
        elif expr == "defeated":
            tilt = 6 if ex_off < 0 else -6
            cv2.line(img, (ex - erx, by + tilt), (ex + erx, by - tilt), ink, max(3, c_ink//2), cv2.LINE_AA)
        else:
            cv2.line(img, (ex - erx, by), (ex + erx, by - 3), ink, max(3, c_ink//2), cv2.LINE_AA)

    # Nose
    nx, ny = hx + yaw_off + int(hrx * 0.05), hy + int(hry * 0.14)
    cv2.ellipse(img, (nx, ny), (max(3, int(hrx*0.11)), max(3, int(hry*0.09))), 0, -40, 210, ink, max(2, c_ink//3), cv2.LINE_AA)

    # Mustache (classic 1932 Aussie soldier!)
    mx, my = hx + yaw_off + int(hrx * 0.04), hy + int(hry * 0.30)
    cv2.ellipse(img, (mx - int(hrx*0.14), my), (int(hrx*0.20), int(hry*0.09)), -12, 0, 360, hex_bgr("#4a301e"), -1, cv2.LINE_AA)
    cv2.ellipse(img, (mx + int(hrx*0.16), my), (int(hrx*0.20), int(hry*0.09)), 12, 0, 360, hex_bgr("#4a301e"), -1, cv2.LINE_AA)

    # Mouth
    mty = hy + int(hry * 0.44)
    if expr in ("shock", "panic"):
        cv2.ellipse(img, (mx, mty + 4), (int(hrx*0.18), int(hry*0.18)), 0, 0, 360, hex_bgr("#521b22"), -1, cv2.LINE_AA)
        cv2.ellipse(img, (mx, mty + 4), (int(hrx*0.18), int(hry*0.18)), 0, 0, 360, ink, max(2, c_ink//3), cv2.LINE_AA)
        # Comic sweat drop!
        sdx, sdy = hx - int(hrx * 0.65), hy - int(hry * 0.25) + int((t * 18) % 10)
        cv2.circle(img, (sdx, sdy), max(4, int(hrx*0.11)), (250, 220, 110), -1, cv2.LINE_AA)
        cv2.circle(img, (sdx, sdy), max(4, int(hrx*0.11)), ink, 2, cv2.LINE_AA)
    elif expr == "defeated":
        cv2.ellipse(img, (mx, mty + 10), (int(hrx*0.20), int(hry*0.10)), 0, 200, 340, ink, max(2, c_ink//2), cv2.LINE_AA)
    else:
        cv2.ellipse(img, (mx, mty), (int(hrx*0.22), int(hry*0.11)), 0, 15, 165, ink, max(2, c_ink//2), cv2.LINE_AA)

    # Australian Slouch Hat (iconic upturned brim + dark hatband, matte no rim!)
    hat_y = hy - int(hry * 0.78)
    # Brim
    cv2.ellipse(img, (hx, hat_y + int(hry*0.12)), (int(hrx*1.58), int(hry*0.36)), -6, 0, 360, ink, -1, cv2.LINE_AA)
    cv2.ellipse(img, (hx, hat_y + int(hry*0.12)), (int(hrx*1.50), int(hry*0.30)), -6, 0, 360, tint_bgr(hat_c, m["shade_tint"]), -1, cv2.LINE_AA)
    # Crown
    cv2.ellipse(img, (hx, hat_y - int(hry*0.16)), (int(hrx*0.95), int(hry*0.52)), 0, 180, 360, ink, -1, cv2.LINE_AA)
    cv2.ellipse(img, (hx, hat_y - int(hry*0.16)), (int(hrx*0.88), int(hry*0.46)), 0, 180, 360, tint_bgr(hat_c, m["key_tint"]), -1, cv2.LINE_AA)
    # Hat band
    cv2.rectangle(img, (hx - int(hrx*0.86), hat_y - int(hry*0.20)), (hx + int(hrx*0.86), hat_y - int(hry*0.04)), hex_bgr("#5c3a21"), -1)

# ---------------------------------------------------------------------------
# 3D Goofy Giant Cartoon Emu (2m tall, expressive oval eyes, running legs!)
# ---------------------------------------------------------------------------
def draw_emu(img, cam, pos, facing=1, mood="day", t=0.0, mode="stare", scale_mult=1.0, seed=1.0):
    x, y, z = pos
    draw_contact_shadow(img, cam, x, z, 0.55 * scale_mult, mood)
    run_phase = t * 13.0 + seed * 3.7
    bob = abs(math.sin(run_phase)) * 0.14 if mode == "sprint" else math.sin(t * 3.5 + seed) * 0.04
    peck = abs(math.sin(t * 6.0 + seed)) * 0.55 if mode == "chomp" else 0.0

    p_feet = cam.project((x, y, z))
    p_body = cam.project((x, y + (0.98 + bob) * scale_mult, z))
    neck_x = x + facing * (0.42 + peck * 0.35) * scale_mult
    neck_y = y + (1.88 + bob * 1.2 - peck * 1.15) * scale_mult
    p_head = cam.project((neck_x, neck_y, z))
    if not all((p_feet, p_body, p_head)):
        return

    sc = cam.scale_at(p_body[2]) * scale_mult
    m = MOODS[mood]
    ink = hex_bgr(m["char_ink"])
    c_ink = int(clamp(sc * 0.018, 3, 10))
    feather_c = hex_bgr("#6e5746")
    feather_hi = hex_bgr("#967a62")
    neck_c = hex_bgr("#4f5d75")  # classic blue-grey emu neck skin!
    beak_c = hex_bgr("#e8a838")
    leg_c = hex_bgr("#59493f")

    bx, by = int(p_body[0]), int(p_body[1])
    hx, hy = int(p_head[0]), int(p_head[1])
    fx, fy = int(p_feet[0]), int(p_feet[1])

    # Long articulated legs (running cycle or proud stance)
    leg_w = max(3, int(sc * 0.048))
    for sgn in (-1, 1):
        sw = math.sin(run_phase + (0 if sgn > 0 else math.pi)) * (0.34 if mode == "sprint" else 0.04)
        hip_x = bx + int(sgn * sc * 0.08)
        hip_y = by + int(sc * 0.18)
        knee_x = hip_x - int(facing * sc * 0.08) + int(sw * sc * 0.5)
        knee_y = (hip_y + fy) // 2
        foot_x = fx + int(sgn * sc * 0.12) + int(sw * sc * 0.9)
        foot_y = fy - (int(max(0, math.cos(run_phase + (0 if sgn > 0 else math.pi))) * sc * 0.18) if mode == "sprint" else 0)
        pts = np.array([[hip_x, hip_y], [knee_x, knee_y], [foot_x, foot_y]], dtype=np.int32)
        cv2.polylines(img, [pts], False, ink, leg_w + c_ink * 2, cv2.LINE_AA)
        cv2.polylines(img, [pts], False, leg_c, leg_w, cv2.LINE_AA)
        # 3 toes
        cv2.line(img, (foot_x, foot_y), (foot_x + int(facing * sc * 0.12), foot_y + 2), ink, max(3, leg_w), cv2.LINE_AA)

    # Shaggy feathered body (egg + ruffled tail puffs)
    brx, bry = max(14, int(sc * 0.42)), max(12, int(sc * 0.31))
    # Tail feathers
    tx = bx - int(facing * brx * 0.85)
    cv2.ellipse(img, (tx, by + int(bry*0.1)), (int(brx*0.42), int(bry*0.48)), facing * 20, 0, 360, ink, -1, cv2.LINE_AA)
    cv2.ellipse(img, (tx, by + int(bry*0.1)), (int(brx*0.36), int(bry*0.40)), facing * 20, 0, 360, tint_bgr(feather_c, m["shade_tint"]), -1, cv2.LINE_AA)
    draw_shaded_egg(img, bx, by, brx, bry, feather_c, mood, c_ink, light_dir=1.0)
    # Shaggy wing feather scallops
    for k in range(3):
        wx = bx + int((k - 1) * brx * 0.35)
        wy = by + int(bry * 0.15)
        cv2.ellipse(img, (wx, wy), (int(brx*0.22), int(bry*0.14)), 0, 20, 160, ink, max(2, c_ink//3), cv2.LINE_AA)

    # Long curving S-neck
    mid_nx = (bx + int(facing * brx * 0.55) + hx) // 2 - int(facing * sc * 0.08)
    mid_ny = (by + hy) // 2
    neck_pts = np.array([[bx + int(facing * brx * 0.45), by - int(bry * 0.35)], [mid_nx, mid_ny], [hx, hy]], dtype=np.int32)
    nw = max(6, int(sc * 0.10))
    cv2.polylines(img, [neck_pts], False, ink, nw + c_ink * 2, cv2.LINE_AA)
    cv2.polylines(img, [neck_pts], False, tint_bgr(neck_c, m["key_tint"]), nw, cv2.LINE_AA)

    # Goofy expressive Emu Head!
    hrx, hry = max(10, int(sc * 0.17)), max(10, int(sc * 0.16))
    draw_shaded_egg(img, hx, hy, hrx, hry, feather_hi, mood, c_ink, light_dir=1.0)
    # Spiky goofy head tuft feathers!
    for ang_d in (-25, 0, 28):
        rad = math.radians(ang_d - 90)
        p1 = (hx + int(math.cos(rad) * hrx * 0.7), hy + int(math.sin(rad) * hry * 0.8))
        p2 = (hx + int(math.cos(rad) * hrx * 1.45), hy + int(math.sin(rad) * hry * 1.55))
        cv2.line(img, p1, p2, ink, max(3, c_ink//2), cv2.LINE_AA)

    # Hinged yellow-orange cartoon beak
    beak_open = 0.18 * abs(math.sin(t * 10.0 + seed)) if mode in ("squawk", "chomp") else 0.04
    b1 = np.array([
        [hx + int(facing * hrx * 0.65), hy - int(hry * 0.15)],
        [hx + int(facing * hrx * 1.95), hy + int(hry * (0.05 - beak_open))],
        [hx + int(facing * hrx * 0.65), hy + int(hry * 0.25)],
    ], dtype=np.int32)
    cv2.fillPoly(img, [b1], beak_c, cv2.LINE_AA)
    cv2.polylines(img, [b1], True, ink, max(2, c_ink//2), cv2.LINE_AA)

    # Giant staring goofy oval eye!
    ex = hx + int(facing * hrx * 0.25)
    ey = hy - int(hry * 0.14)
    er = max(4, int(hrx * 0.42))
    cv2.circle(img, (ex, ey), er, (250, 248, 220), -1, cv2.LINE_AA)
    cv2.circle(img, (ex, ey), er, ink, max(2, c_ink//3), cv2.LINE_AA)
    # Tiny unhinged pupil
    cv2.circle(img, (ex + int(facing * er * 0.22), ey), max(2, int(er * 0.38)), ink, -1, cv2.LINE_AA)
    cv2.circle(img, (ex + int(facing * er * 0.08), ey - int(er * 0.22)), max(1, int(er * 0.18)), (255, 255, 255), -1, cv2.LINE_AA)
    # Smug/intense comic brow
    if mode == "victory":
        cv2.line(img, (ex - er, ey - er - 3), (ex + er, ey - er + 2), ink, max(3, c_ink//2), cv2.LINE_AA)

# ---------------------------------------------------------------------------
# 3D Props: Vintage 1930s Truck + Lewis Gun, Barn, Windmill, Wheat, Fence, Dust
# ---------------------------------------------------------------------------
def draw_truck_with_gun(img, cam, pos, yaw, mood, t, jammed=False):
    x, y, z = pos
    bounce = math.sin(t * 22.0) * 0.035 if not jammed else 0.0
    draw_contact_shadow(img, cam, x, z, 2.1, mood)
    # Truck flatbed + cab (3D boxes)
    draw_3d_box(img, cam, (x - 0.5, y + 0.72 + bounce, z), (2.2, 0.65, 1.5), yaw, hex_bgr("#5c6b4d"), mood, ink_px=3)
    draw_3d_box(img, cam, (x + 0.95, y + 1.12 + bounce, z), (1.15, 1.15, 1.42), yaw, hex_bgr("#4d5c40"), mood, ink_px=3)
    draw_3d_box(img, cam, (x + 1.75, y + 0.80 + bounce, z), (0.85, 0.62, 1.25), yaw, hex_bgr("#5c6b4d"), mood, ink_px=3)
    # Ammo crate with unlit "10,000 ROUNDS" tag!
    draw_3d_box(img, cam, (x - 0.85, y + 1.32 + bounce, z + 0.1), (1.25, 0.68, 0.95), yaw, hex_bgr("#8c6b3f"), mood, ink_px=3,
                label="10,000 ROUNDS", label_bg="#2b2118")
    # Wheels
    m = MOODS[mood]
    ink = hex_bgr(m["ink"])
    for wx_off in (-1.1, 1.55):
        p = cam.project((x + wx_off * math.cos(yaw), y + 0.42, z + 0.75))
        if p:
            r = max(8, int(cam.scale_at(p[2]) * 0.40))
            cv2.circle(img, (int(p[0]), int(p[1])), r + 4, ink, -1, cv2.LINE_AA)
            cv2.circle(img, (int(p[0]), int(p[1])), r, hex_bgr("#2c2a30"), -1, cv2.LINE_AA)
            cv2.circle(img, (int(p[0]), int(p[1])), int(r * 0.48), hex_bgr("#b89d66"), -1, cv2.LINE_AA)
    # Mounted Lewis Machine Gun on tripod!
    p_base = cam.project((x - 0.05, y + 1.05 + bounce, z))
    p_gun = cam.project((x - 0.05, y + 1.78 + bounce, z))
    p_tip = cam.project((x - 1.15, y + 1.88 + bounce, z))
    if p_base and p_gun and p_tip:
        sc = cam.scale_at(p_gun[2])
        cv2.line(img, (int(p_base[0]), int(p_base[1])), (int(p_gun[0]), int(p_gun[1])), ink, max(4, int(sc*0.07)), cv2.LINE_AA)
        # Fat cooling barrel
        bw = max(6, int(sc * 0.13))
        cv2.line(img, (int(p_gun[0]), int(p_gun[1])), (int(p_tip[0]), int(p_tip[1])), ink, bw + 6, cv2.LINE_AA)
        cv2.line(img, (int(p_gun[0]), int(p_gun[1])), (int(p_tip[0]), int(p_tip[1])), hex_bgr("#4a525a"), bw, cv2.LINE_AA)
        # Iconic round Lewis pan magazine on top
        cv2.ellipse(img, (int(p_gun[0] - sc*0.18), int(p_gun[1] - sc*0.10)), (int(sc*0.18), int(sc*0.08)), 0, 0, 360, ink, -1, cv2.LINE_AA)
        cv2.ellipse(img, (int(p_gun[0] - sc*0.18), int(p_gun[1] - sc*0.10)), (int(sc*0.15), int(sc*0.06)), 0, 0, 360, hex_bgr("#707a85"), -1, cv2.LINE_AA)
        # Jammed comic smoke puffs & metallic CLANK spark!
        if jammed:
            for si in range(4):
                age = (t * 2.2 + si * 0.25) % 1.0
                sx = int(p_tip[0] - sc * 0.15 * age + math.sin(t*4 + si)*8)
                sy = int(p_tip[1] - sc * 0.85 * age)
                sr = int(sc * (0.10 + 0.18 * age))
                cv2.circle(img, (sx, sy), sr + 2, ink, -1, cv2.LINE_AA)
                cv2.circle(img, (sx, sy), sr, (215, 220, 230), -1, cv2.LINE_AA)

def draw_wheat_tuft(img, cam, x, z, mood, t, seed=1.0):
    p = cam.project((x, 0.0, z))
    if p is None or p[2] > 18.0:
        return
    sc = cam.scale_at(p[2])
    sway = math.sin(t * 2.5 + seed * 5.0) * sc * 0.09
    m = MOODS[mood]
    ink = hex_bgr(m["ink"])
    gold = tint_bgr(hex_bgr("#e3b546"), m["key_tint"])
    px, py = int(p[0]), int(p[1])
    h_px = int(sc * (0.65 + 0.25 * h1(seed)))
    for off in (-0.22, 0.0, 0.22):
        tx = int(px + off * sc * 0.45 + sway)
        ty = int(py - h_px)
        cv2.line(img, (px, py), (tx, ty), ink, max(2, int(sc*0.035)), cv2.LINE_AA)
        cv2.line(img, (px, py), (tx, ty), gold, max(1, int(sc*0.022)), cv2.LINE_AA)
        cv2.ellipse(img, (tx, ty), (max(3, int(sc*0.045)), max(5, int(sc*0.09))), int(off*45), 0, 360, gold, -1, cv2.LINE_AA)

def draw_windmill(img, cam, x, z, mood, t):
    p_bot = cam.project((x, 0.0, z))
    p_top = cam.project((x, 5.2, z))
    if not (p_bot and p_top):
        return
    sc = cam.scale_at(p_top[2])
    ink = hex_bgr(MOODS[mood]["ink"])
    steel = hex_bgr("#7a828c")
    bx, by = int(p_bot[0]), int(p_bot[1])
    tx, ty = int(p_top[0]), int(p_top[1])
    w_bot = int(sc * 0.55)
    cv2.line(img, (bx - w_bot, by), (tx, ty), ink, max(3, int(sc*0.06)), cv2.LINE_AA)
    cv2.line(img, (bx + w_bot, by), (tx, ty), ink, max(3, int(sc*0.06)), cv2.LINE_AA)
    cv2.line(img, (bx - w_bot//2, (by+ty)//2), (bx + w_bot//2, (by+ty)//2), ink, max(2, int(sc*0.04)), cv2.LINE_AA)
    r = max(12, int(sc * 1.15))
    cv2.circle(img, (tx, ty), r, ink, max(2, int(sc*0.04)), cv2.LINE_AA)
    for k in range(8):
        ang = t * 1.4 + k * math.pi / 4.0
        px = int(tx + math.cos(ang) * r)
        py = int(ty + math.sin(ang) * r)
        cv2.line(img, (tx, ty), (px, py), steel, max(2, int(sc*0.05)), cv2.LINE_AA)

def draw_dust_puff(img, cam, x, y, z, rad, mood):
    p = cam.project((x, y, z))
    if p is None:
        return
    sc = cam.scale_at(p[2])
    r = max(4, int(rad * sc))
    col = blend_bgr(hex_bgr("#e3c193"), hex_bgr(MOODS[mood]["fog"]), 0.35)
    ink = hex_bgr(MOODS[mood]["ink"])
    cv2.circle(img, (int(p[0]), int(p[1])), r + 2, ink, -1, cv2.LINE_AA)
    cv2.circle(img, (int(p[0]), int(p[1])), r, col, -1, cv2.LINE_AA)

# ---------------------------------------------------------------------------
# Scene Composer (6 rich shots, >=14 props in every framing, zero empty sky!)
# ---------------------------------------------------------------------------
def render_scene_frame(t, w, h):
    shot = get_shot_at(t)
    mood = shot["mood"]
    cam = eval_camera(shot, t, w, h)
    img = np.zeros((h, w, 3), dtype=np.uint8)
    draw_sky_and_ground(img, cam, mood, t)

    # Collect depth-sorted drawables (z_dist, callable) so 3D occlusion is always exact!
    items = []
    def add(z_pt, fn):
        p = cam.project(z_pt)
        if p is not None:
            items.append((p[2], fn))

    sid = shot["id"]

    # Common background outback ranch dressing (barn, windmill, fences, wheat clumps, barrels)
    add((-4.2, 1.8, -8.5), lambda: draw_3d_box(img, cam, (-4.2, 1.8, -8.5), (3.8, 3.6, 3.2), 0.2, hex_bgr("#a84232"), mood, 2))
    add((4.8, 2.5, -10.5), lambda: draw_windmill(img, cam, 4.8, -10.5, mood, t))
    for fi in range(-4, 5):
        fx = fi * 1.45
        add((fx, 0.55, -3.4), lambda fx=fx: draw_3d_box(img, cam, (fx, 0.55, -3.4), (0.14, 1.1, 0.14), 0.0, hex_bgr("#7d5432"), mood, 2))
    add((0.0, 0.82, -3.4), lambda: draw_3d_box(img, cam, (0.0, 0.82, -3.4), (11.5, 0.12, 0.08), 0.0, hex_bgr("#8f623c"), mood, 2))
    add((0.0, 0.42, -3.4), lambda: draw_3d_box(img, cam, (0.0, 0.42, -3.4), (11.5, 0.12, 0.08), 0.0, hex_bgr("#8f623c"), mood, 2))

    # Scattered golden wheat tufts & farm crates/barrels (>= 12 props in view)
    for wi in range(14):
        wx = (h1(wi * 11.3) - 0.5) * 9.5
        wz = -2.8 + h1(wi * 17.7) * 5.2
        if abs(wx) < 1.3 and abs(wz) < 1.3:
            wx += 2.2
        add((wx, 0.3, wz), lambda wx=wx, wz=wz, wi=wi: draw_wheat_tuft(img, cam, wx, wz, mood, t, wi + 1.0))

    if sid == "S01":
        # Low hero 3/4 medium on khaki soldier + wooden gate sign "1932" + hay bales + crate
        add((-0.82, 1.05, -1.25), lambda: draw_3d_box(img, cam, (-0.82, 1.05, -1.25), (1.05, 0.62, 0.20), 0.12, hex_bgr("#754d2b"), mood, 3, label="1932", label_bg="#2b1e16"))
        add((1.35, 0.45, -0.8), lambda: draw_3d_box(img, cam, (1.35, 0.45, -0.8), (0.95, 0.82, 0.85), -0.25, hex_bgr("#d9a941"), mood, 3))
        add((-1.6, 0.42, 0.6), lambda: draw_3d_box(img, cam, (-1.6, 0.42, 0.6), (0.72, 0.78, 0.72), 0.3, hex_bgr("#9c7040"), mood, 3))
        add((0.15, 0.8, 0.0), lambda: draw_soldier(img, cam, (0.15, 0.0, 0.0), 22, mood, t, expr="smirk", pose="stand", seed=1.0))
        # Distant teasing emu silhouette in background!
        add((2.2, 0.9, -4.5), lambda: draw_emu(img, cam, (2.2, 0.0, -4.5), -1, mood, t, mode="stare", scale_mult=0.95, seed=2.0))

    elif sid == "S02":
        # Two-beat reveal: Soldier squinting -> Giant towering 2m goofy Emu staring straight down at him!
        add((-0.55, 0.8, 0.1), lambda: draw_soldier(img, cam, (-0.55, 0.0, 0.1), 24, mood, t, expr="shock" if t > 3.6 else "smirk", pose="stand", seed=1.0))
        add((0.80, 1.0, -0.15), lambda: draw_emu(img, cam, (0.80, 0.0, -0.15), -1, mood, t, mode="stare", scale_mult=1.22, seed=3.0))
        add((-1.7, 0.9, -1.2), lambda: draw_3d_box(img, cam, (-1.7, 0.9, -1.2), (1.05, 0.65, 0.2), 0.2, hex_bgr("#754d2b"), mood, 3, label="1932", label_bg="#2b1e16"))
        add((2.0, 0.45, -1.0), lambda: draw_3d_box(img, cam, (2.0, 0.45, -1.0), (1.0, 0.85, 0.9), -0.15, hex_bgr("#d9a941"), mood, 3))

    elif sid == "S03":
        # Warm dusk wheatfield invasion! Swarm of hungry emus chomping wheat + unlit "20,000 EMUS" sign
        add((-0.25, 2.35, -1.6), lambda: draw_3d_box(img, cam, (-0.25, 2.35, -1.6), (2.35, 0.76, 0.22), 0.06, hex_bgr("#7a4f2b"), mood, 3, label="20,000 EMUS", label_bg="#291914"))
        add((-0.25, 1.15, -1.6), lambda: draw_3d_box(img, cam, (-0.25, 1.15, -1.6), (0.20, 2.1, 0.20), 0.06, hex_bgr("#5c3a1e"), mood, 2))
        emu_spots = [
            (-0.4, 0.6, 1, "chomp", 1.05),
            (1.15, 0.2, -1, "chomp", 1.08),
            (0.25, -1.4, 1, "squawk", 1.0),
            (-1.9, -2.0, 1, "chomp", 0.95),
            (2.4, -1.8, -1, "chomp", 0.98),
            (0.8, -3.1, -1, "stare", 0.92),
        ]
        for idx, (ex, ez, fac, emode, esc) in enumerate(emu_spots):
            add((ex, 0.9, ez), lambda ex=ex, ez=ez, fac=fac, emode=emode, esc=esc, idx=idx: draw_emu(img, cam, (ex, 0.0, ez), fac, mood, t, mode=emode, scale_mult=esc, seed=idx + 4.0))
        add((2.2, 0.45, 0.8), lambda: draw_3d_box(img, cam, (2.2, 0.45, 0.8), (1.0, 0.85, 0.9), 0.2, hex_bgr("#d9a941"), mood, 3))

    elif sid == "S04":
        # Overconfident army truck + mounted Lewis gun + "10,000 ROUNDS" crate + two soldiers
        truck_x = math.sin(t * 1.1) * 0.25
        add((truck_x, 0.8, 0.0), lambda: draw_truck_with_gun(img, cam, (truck_x, 0.0, 0.0), 0.12, mood, t, jammed=False))
        add((truck_x - 0.05, 1.5, 0.05), lambda: draw_soldier(img, cam, (truck_x - 0.05, 0.72, 0.05), -20, mood, t, expr="smirk", pose="hold_gun", seed=2.0))
        add((truck_x + 0.92, 1.4, -0.10), lambda: draw_soldier(img, cam, (truck_x + 0.92, 0.56, -0.10), 18, mood, t, expr="smirk", pose="in_cab", seed=5.0))
        # Dust puffs behind truck wheels
        for di in range(4):
            dx = truck_x - 1.8 - ((t * 3.5 + di * 0.7) % 2.4)
            add((dx, 0.35, 0.6), lambda dx=dx, di=di: draw_dust_puff(img, cam, dx, 0.25 + 0.15*di, 0.6, 0.28 + 0.06*di, mood))

    elif sid == "S05":
        # CHAOS! Gun jammed with smoke, panicked soldier, emus sprinting 50 km/h in tactical split squads!
        add((0.05, 0.8, -0.55), lambda: draw_truck_with_gun(img, cam, (0.05, 0.0, -0.55), 0.14, mood, t, jammed=True))
        add((0.0, 1.5, -0.50), lambda: draw_soldier(img, cam, (0.0, 0.78, -0.50), 25, mood, t, expr="panic", pose="in_bed", seed=2.0))
        # Sprinting split-squad emus zooming left & right!
        dt5 = t - shot["t"]
        sprint_emus = [
            (-2.6 + (dt5 * 2.4) % 6.0, 1.15, 1, 1.12, 11.0),
            (2.8 - (dt5 * 2.1) % 6.0, 0.55, -1, 1.05, 12.0),
            (-1.8 + (dt5 * 1.9) % 5.5, -1.8, 1, 0.98, 13.0),
            (2.2 - (dt5 * 2.3) % 5.8, -2.2, -1, 0.96, 14.0),
        ]
        for ex, ez, fac, esc, sd in sprint_emus:
            add((ex, 0.9, ez), lambda ex=ex, ez=ez, fac=fac, esc=esc, sd=sd: draw_emu(img, cam, (ex, 0.0, ez), fac, mood, t, mode="sprint", scale_mult=esc, seed=sd))
            add((ex - fac*0.6, 0.25, ez), lambda ex=ex, ez=ez, fac=fac: draw_dust_puff(img, cam, ex - fac*0.6, 0.25, ez, 0.32, mood))

    elif sid == "S06":
        # Golden sunset payoff! Defeated soldier waving white flag, victorious emu on hay bale, "BIRDS 1 - 0 HUMANS" scoreboard!
        add((-0.05, 3.05, -1.85), lambda: draw_3d_box(img, cam, (-0.05, 3.05, -1.85), (2.45, 0.68, 0.22), 0.0, hex_bgr("#6e4526"), mood, 3, label="BIRDS 1 - 0 HUMANS", label_bg="#1f1410"))
        add((-0.95, 1.45, -1.85), lambda: draw_3d_box(img, cam, (-0.95, 1.45, -1.85), (0.16, 2.9, 0.16), 0.0, hex_bgr("#52331b"), mood, 2))
        add((0.85, 1.45, -1.85), lambda: draw_3d_box(img, cam, (0.85, 1.45, -1.85), (0.16, 2.9, 0.16), 0.0, hex_bgr("#52331b"), mood, 2))
        # Defeated soldier waving tiny white flag
        add((-0.95, 0.8, 0.35), lambda: draw_soldier(img, cam, (-0.95, 0.0, 0.35), 20, mood, t, expr="defeated", pose="surrender", seed=1.0))
        # Hay bale pedestal + victorious proud giant Emu!
        add((0.95, 0.42, 0.25), lambda: draw_3d_box(img, cam, (0.95, 0.42, 0.25), (1.15, 0.84, 1.0), -0.12, hex_bgr("#e3b03e"), mood, 3))
        add((0.95, 1.4, 0.25), lambda: draw_emu(img, cam, (0.95, 0.84, 0.25), -1, mood, t, mode="victory", scale_mult=1.12, seed=9.0))
        add((-2.1, 0.45, -0.4), lambda: draw_3d_box(img, cam, (-2.1, 0.45, -0.4), (0.85, 0.75, 0.85), 0.25, hex_bgr("#8c6b3f"), mood, 3))

    # Paint all 3D objects back-to-front
    items.sort(key=lambda pair: -pair[0])
    for _, fn in items:
        fn()

    # Crisp color grade + mild vignette (no grain!)
    m = MOODS[mood]
    g = np.array(m["grade_gain"], dtype=np.float32)
    f = img.astype(np.float32) * g
    # Mild vignette (corners ~0.78x center)
    yy = np.linspace(-1.0, 1.0, h, dtype=np.float32)[:, None]
    xx = np.linspace(-1.0, 1.0, w, dtype=np.float32)[None, :]
    vig = 1.0 - m["vignette"] * np.clip(xx*xx + yy*yy, 0.0, 1.6) * 0.55
    f *= vig[:, :, None]
    return np.clip(f, 0, 255).astype(np.uint8)

# ---------------------------------------------------------------------------
# All-white lowercase 1-2 word captions at 70% height (2 frames early!)
# ---------------------------------------------------------------------------
def build_chunks():
    words = PLAN["words"]
    fps = PLAN["fps"]
    lead = 2.0 / fps
    letters = lambda s: len(re.sub(r"[^a-z0-9]", "", s.lower()))
    chunks = []
    i = 0
    while i < len(words):
        w0, t0, e0 = words[i]
        nx = words[i + 1] if i + 1 < len(words) else None
        two = (
            nx is not None
            and not re.search(r"[.?!,]$", w0)
            and letters(w0) <= 4
            and letters(nx[0]) <= 5
            and letters(w0) + letters(nx[0]) <= 9
        )
        if two:
            txt = f"{w0} {nx[0]}".lower()
            chunks.append({"text": txt, "t": max(0.0, t0 - lead), "end": nx[2]})
            i += 2
        else:
            chunks.append({"text": w0.lower(), "t": max(0.0, t0 - lead), "end": e0})
            i += 1
    # Hold each chunk until next onset (hide after last word)
    for a, b in zip(chunks, chunks[1:]):
        a["end"] = b["t"]
    return chunks

CHUNKS = build_chunks()

def overlay_caption(img, t):
    h, w = img.shape[:2]
    active = None
    for c in CHUNKS:
        if c["t"] <= t < c["end"]:
            active = c["text"]
            break
    if not active:
        return img
    pil = Image.fromarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
    draw = ImageDraw.Draw(pil)
    fsize = max(42, int(round(94 * (w / 1080.0))))
    font = ImageFont.truetype(FONT_PATH, fsize)
    bbox = draw.textbbox((0, 0), active, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    tx = int((w - tw) * 0.5)
    ty = int(h * 0.70 - th * 0.5)
    stroke = max(6, int(round(12 * (w / 1080.0))))
    # Soft drop shadow + heavy dark stroke + crisp pure white fill
    draw.text((tx + 4, ty + 6), active, font=font, fill=(12, 10, 18), stroke_width=stroke, stroke_fill=(12, 10, 18))
    draw.text((tx, ty), active, font=font, fill=(255, 255, 255), stroke_width=stroke, stroke_fill=(18, 14, 24))
    return cv2.cvtColor(np.array(pil), cv2.COLOR_RGB2BGR)

def render_output_frame(args):
    """Render output frame n with 4x sub-frame 180-degree motion blur + sharp captions + transitions."""
    n, w, h, subsamples = args
    fps = PLAN["fps"]
    t_out = n / fps
    acc = np.zeros((h, w, 3), dtype=np.float32)

    # Check if near a shot boundary for smooth 6-frame push-through cross-blend (zero hard cuts!)
    trans_blend = None
    for s in PLAN["shots"][1:]:
        dt_edge = t_out - s["t"]
        if -0.10 <= dt_edge <= 0.10:
            trans_blend = (s["t"] - 0.001, s["t"] + 0.001, smoothstep((dt_edge + 0.10) / 0.20))
            break

    for k in range(subsamples):
        if subsamples == 1:
            t_sub = t_out
        else:
            t_sub = max(0.0, (n + ((k + 0.5) / subsamples) * 0.5 - 0.25) / fps)
        if trans_blend is not None:
            t_a, t_b, alpha = trans_blend
            fa = render_scene_frame(max(0.0, t_a), w, h).astype(np.float32)
            fb = render_scene_frame(t_b, w, h).astype(np.float32)
            frame = fa * (1.0 - alpha) + fb * alpha
            # Slight directional motion blur during push-through transition
            ksize = 11 if w >= 900 else 5
            frame = cv2.GaussianBlur(frame, (ksize, ksize), 0)
        else:
            frame = render_scene_frame(t_sub, w, h).astype(np.float32)
        acc += frame

    blended = np.clip(acc / subsamples, 0, 255).astype(np.uint8)
    blended = overlay_caption(blended, t_out)
    return n, blended

def render_lookdev():
    out_dir = PROJ / "out"
    out_dir.mkdir(exist_ok=True)
    tiles = []
    w, h = 540, 960
    for s in PLAN["shots"]:
        t_mid = s["t"] + (s["end"] - s["t"]) * 0.52
        if s["id"] == "S02":
            t_mid = s["t"] + (s["end"] - s["t"]) * 0.72  # after pull-out reveal
        _, fr = render_output_frame((int(t_mid * PLAN["fps"]), w, h, 1))
        cv2.putText(fr, f"{s['id']} ({s['mood']})", (18, 44), cv2.FONT_HERSHEY_SIMPLEX, 1.1, (20, 16, 28), 6, cv2.LINE_AA)
        cv2.putText(fr, f"{s['id']} ({s['mood']})", (18, 44), cv2.FONT_HERSHEY_SIMPLEX, 1.1, (255, 255, 255), 2, cv2.LINE_AA)
        tiles.append(fr)
    row1 = np.hstack(tiles[:3])
    row2 = np.hstack(tiles[3:6])
    sheet = np.vstack([row1, row2])
    sheet_path = out_dir / "lookdev_sheet.jpg"
    cv2.imwrite(str(sheet_path), sheet, [cv2.IMWRITE_JPEG_QUALITY, 92])
    print("Wrote look-dev sheet:", sheet_path, sheet.shape)

def render_full_video(out_mp4, w=1080, h=1920, subsamples=4):
    import subprocess
    fps = PLAN["fps"]
    n_frames = int(math.ceil(PLAN["duration_s"] * fps))
    print(f"Rendering {n_frames} frames at {w}x{h} ({subsamples}x motion blur) using {cpu_count()} workers...")
    cmd = [
        "ffmpeg", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24",
        "-s", f"{w}x{h}", "-r", str(fps), "-i", "-",
        "-c:v", "libx264", "-crf", "16", "-preset", "medium", "-pix_fmt", "yuv420p",
        "-movflags", "+faststart", str(out_mp4)
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.DEVNULL)
    tasks = [(n, w, h, subsamples) for n in range(n_frames)]
    with Pool(processes=cpu_count()) as pool:
        for idx, (_, frame) in enumerate(pool.imap(render_output_frame, tasks, chunksize=8)):
            proc.stdin.write(frame.tobytes())
            if idx % 150 == 0:
                print(f"  progress: {idx}/{n_frames} frames", flush=True)
    proc.stdin.close()
    proc.wait()
    print("Finished video render:", out_mp4, "exit:", proc.returncode)

if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "lookdev"
    if mode == "lookdev":
        render_lookdev()
    elif mode == "render":
        out = sys.argv[2] if len(sys.argv) > 2 else str(PROJ / "out/picture.mp4")
        render_full_video(out, 1080, 1920, 4)
