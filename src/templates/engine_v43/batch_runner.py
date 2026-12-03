#!/usr/bin/env python3
"""AvEsLuTion v4.3 Batch Runner — parallel multi-variant render + zero-re-encode FFmpeg concat."""
from __future__ import annotations

import argparse
import json
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Dict, List

from style_loader import load_style_config


def run_single_variant(variant: Dict[str, Any], style_config: str, storyboard: str) -> str:
    vid = str(variant.get("id", "V01"))
    out_mp4 = f"out/batch/{vid}.mp4"
    cmd = [
        "python3",
        "scripts/engine.py",
        "--style-config",
        style_config,
        "--storyboard",
        storyboard,
        "--out",
        out_mp4,
    ]
    subprocess.run(cmd, check=True)
    return out_mp4


def main() -> None:
    parser = argparse.ArgumentParser(description="Run parallel multi-variant offline video batch.")
    parser.add_argument("--style-config", default="assets/style_dna_config.json")
    parser.add_argument("--storyboard", default="assets/sample_storyboard.json")
    parser.add_argument("--variants", default="assets/batch_variants.json")
    parser.add_argument("--workers", type=int, default=4)
    args = parser.parse_args()

    _ = load_style_config(args.style_config)
    v_path = Path(args.variants)
    variants: List[Dict[str, Any]] = (
        json.loads(v_path.read_text(encoding="utf-8"))
        if v_path.exists()
        else [{"id": "V01", "topic": "Primary Short", "lang": "English (EN)"}]
    )

    with ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
        outputs = list(
            pool.map(
                lambda v: run_single_variant(v, args.style_config, args.storyboard),
                variants,
            )
        )
    print(f"[batch_runner] Completed {len(outputs)} variants: {', '.join(outputs)}")


if __name__ == "__main__":
    main()
