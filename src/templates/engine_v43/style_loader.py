#!/usr/bin/env python3
"""Shared Style DNA config loader for AvEsLuTion REA v4.3 Skill Pack engines.

Loads `assets/style_dna_config.json` generated offline by AvEsLuTion REA Video
and deep-merges it over the Cute Chibi v4.3 baseline fallback so every engine
runs identically with or without --style-config.
"""
from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

DEFAULT_STYLE_DNA_CONFIG: Dict[str, Any] = {
    "schemaVersion": "4.3-rea",
    "skillSlug": "aveslution-chibi-story-v43",
    "styleArchetype": "cute_chibi_fallback",
    "productionMode": "parallax_25d",
    "soundGrammar": "beat_synced_bgm",
    "canvas": {
        "width": 1080,
        "height": 1920,
        "fps": 30,
        "durationSec": 15.0,
    },
    "palette": {
        "bgHex": "#1c1926",
        "primaryHex": "#f97316",
        "accentHex": "#facc15",
        "textHex": "#fefce8",
        "bgRgb": [28, 25, 38],
        "primaryRgb": [249, 115, 22],
        "accentRgb": [250, 204, 21],
        "textRgb": [254, 252, 232],
        "wcagContrast": 15.4,
    },
    "lighting": {
        "setLuminanceFloor": 0.14,
        "shadowBudgetPct": 23,
        "contrastRatio": "4.6:1",
        "mood": "Warm Storybook Chiaroscuro",
    },
    "captions": {
        "fillRgb": [250, 204, 21],
        "strokeRgb": [12, 12, 18],
        "strokePx": 5,
        "fontSizePx": 64,
        "safeYRatio": 0.72,
        "maxWordsPerPop": 4,
    },
    "pacing": {
        "cpm": 25.0,
        "avgShotSec": 2.4,
        "cameraDutyCyclePct": 82,
        "defaultZoomRange": [1.0, 1.18],
        "preferredTransitions": [
            "Match-on-Action (C1 Velocity Carryover)",
            "Whip-Pan Blur Bridge (360deg Shutter)",
        ],
    },
    "audio": {
        "bpm": 120,
        "allowBackgroundMusic": True,
        "targetLufs": -14.0,
        "truePeakDb": -1.0,
        "voWordsPerSec": 2.6,
    },
    "chromaKey": {
        "keyHex": "#00FF00",
        "keyRgb": [0, 255, 0],
        "despillStrength": 0.65,
        "featherPx": 2,
    },
    "globalStylePrefix": (
        "Stylized hand-painted storybook illustration, bold clean outlines, "
        "layered 2.5D depth planes, warm rim lighting, high readability on mobile screens"
    ),
}


def _deep_merge(base: Dict[str, Any], override: Dict[str, Any]) -> Dict[str, Any]:
    result = copy.deepcopy(base)
    for k, v in override.items():
        if isinstance(v, dict) and isinstance(result.get(k), dict):
            result[k] = _deep_merge(result[k], v)
        else:
            result[k] = copy.deepcopy(v)
    return result


def hex_to_rgb(hex_str: str) -> Tuple[int, int, int]:
    cleaned = (hex_str or "#000000").strip().lstrip("#")
    if len(cleaned) == 3:
        cleaned = "".join(c * 2 for c in cleaned)
    if len(cleaned) != 6:
        return (15, 23, 42)
    return (int(cleaned[0:2], 16), int(cleaned[2:4], 16), int(cleaned[4:6], 16))


def rgb_to_bgr(rgb: Tuple[int, int, int]) -> Tuple[int, int, int]:
    return (int(rgb[2]), int(rgb[1]), int(rgb[0]))


def load_style_config(config_path: Optional[str] = None) -> Dict[str, Any]:
    """Load and merge a REA style_dna_config.json with v4.3 Cute Chibi defaults."""
    if not config_path:
        default_candidate = Path("assets/style_dna_config.json")
        if default_candidate.exists():
            config_path = str(default_candidate)
        else:
            return copy.deepcopy(DEFAULT_STYLE_DNA_CONFIG)

    path = Path(config_path)
    if not path.exists():
        return copy.deepcopy(DEFAULT_STYLE_DNA_CONFIG)

    with path.open("r", encoding="utf-8") as fh:
        user_cfg = json.load(fh)
    return _deep_merge(DEFAULT_STYLE_DNA_CONFIG, user_cfg)
