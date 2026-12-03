#!/usr/bin/env python3
"""AvEsLuTion v4.3 Caption Engine — generates WCAG-safe kinetic .ass subtitles from Style DNA."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Dict, List

from style_loader import load_style_config


def _ass_color(rgb: List[int]) -> str:
    r, g, b = int(rgb[0]), int(rgb[1]), int(rgb[2])
    return f"&H00{b:02X}{g:02X}{r:02X}"


def _fmt_ass_time(sec: float) -> str:
    h = int(sec // 3600)
    m = int((sec % 3600) // 60)
    s = sec % 60
    return f"{h}:{m:02d}:{s:05.2f}"


def generate_ass(cfg: Dict[str, Any], shots: List[Dict[str, Any]]) -> str:
    w = int(cfg["canvas"]["width"])
    h = int(cfg["canvas"]["height"])
    cap = cfg["captions"]
    fill = _ass_color(cap["fillRgb"])
    stroke = _ass_color(cap["strokeRgb"])
    font_size = int(cap.get("fontSizePx", 64))
    outline = int(cap.get("strokePx", 5))
    margin_v = int(h * (1.0 - float(cap.get("safeYRatio", 0.72))))
    max_words = max(2, int(cap.get("maxWordsPerPop", 4)))

    lines = [
        "[Script Info]",
        "ScriptType: v4.00+",
        f"PlayResX: {w}",
        f"PlayResY: {h}",
        "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, Bold, Outline, Alignment, MarginV",
        f"Style: Kinetic,Arial Black,{font_size},{fill},{stroke},-1,{outline},2,{margin_v}",
        "",
        "[Events]",
        "Format: Layer, Start, End, Style, Text",
    ]

    for shot in shots:
        words = str(shot.get("script", "")).split()
        if not words:
            continue
        start = float(shot.get("start", 0.0))
        end = max(start + 0.2, float(shot.get("end", start + 2.0)))
        chunks = [" ".join(words[i : i + max_words]) for i in range(0, len(words), max_words)]
        step = (end - start) / max(1, len(chunks))
        for idx, chunk in enumerate(chunks):
            t0 = start + idx * step
            t1 = start + (idx + 1) * step
            lines.append(f"Dialogue: 0,{_fmt_ass_time(t0)},{_fmt_ass_time(t1)},Kinetic,{chunk}")

    return "\n".join(lines) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description="Emit kinetic ASS captions from Style DNA.")
    parser.add_argument("--style-config", default="assets/style_dna_config.json")
    parser.add_argument("--storyboard", default="assets/sample_storyboard.json")
    parser.add_argument("--out", default="out/captions.ass")
    args = parser.parse_args()

    cfg = load_style_config(args.style_config)
    sb = json.loads(Path(args.storyboard).read_text(encoding="utf-8"))
    ass = generate_ass(cfg, sb.get("shots", []))
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(ass, encoding="utf-8")
    print(f"[caption_engine] Wrote kinetic ASS subtitles -> {out}")


if __name__ == "__main__":
    main()
