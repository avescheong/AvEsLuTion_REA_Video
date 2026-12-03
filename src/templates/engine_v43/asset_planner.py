#!/usr/bin/env python3
"""AvEsLuTion v4.3 Asset Planner — builds batched (max 6/batch) IP-safe image prompts."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Dict, List

from style_loader import load_style_config


def build_asset_batches(cfg: Dict[str, Any], storyboard: Dict[str, Any], batch_size: int = 6) -> Dict[str, Any]:
    prefix = cfg["globalStylePrefix"]
    key_hex = cfg["chromaKey"]["keyHex"]
    shots = storyboard.get("shots", [])

    prompts: List[Dict[str, str]] = []
    for idx, shot in enumerate(shots):
        sid = shot.get("id", f"S{idx + 1:02d}")
        seen = shot.get("seen", "stylized environment set")
        prompts.append({
            "assetId": f"BG_{idx + 1:02d}",
            "layer": "empty_set_z_minus_6",
            "prompt": f"{prefix}. Empty wide-angle architectural set for {sid}: {seen}. Strictly zero characters, zero text, zero watermarks.",
        })
        prompts.append({
            "assetId": f"CHAR_{idx + 1:02d}",
            "layer": "character_cutout_z_0",
            "prompt": f"{prefix}. Isolated full-body character pose for {sid} on flat uniform {key_hex} green screen background, crisp silhouette edges, zero cast shadows on backdrop.",
        })

    batches = [prompts[i : i + batch_size] for i in range(0, len(prompts), batch_size)]
    return {
        "skillSlug": cfg["skillSlug"],
        "batchSize": batch_size,
        "totalAssets": len(prompts),
        "batches": batches,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate batched IP-safe asset prompts from Style DNA.")
    parser.add_argument("--style-config", default="assets/style_dna_config.json")
    parser.add_argument("--storyboard", default="assets/sample_storyboard.json")
    parser.add_argument("--out", default="out/asset_batches.json")
    args = parser.parse_args()

    cfg = load_style_config(args.style_config)
    sb = json.loads(Path(args.storyboard).read_text(encoding="utf-8"))
    plan = build_asset_batches(cfg, sb)
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(plan, indent=2), encoding="utf-8")
    print(f"[asset_planner] Planned {plan['totalAssets']} assets in {len(plan['batches'])} batches -> {out}")


if __name__ == "__main__":
    main()
