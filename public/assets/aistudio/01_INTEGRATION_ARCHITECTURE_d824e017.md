# Integration Architecture: Inkbeat 3D Toon Engine x AvEsLuTion_REA_Video

## Why This Hybrid Engine Upgrade Works
| Capability | REA Video (Current) | Inkbeat 3D Engine Pack (New) | Combined Result |
| :--- | :--- | :--- | :--- |
| **Style Extraction** | Offline browser forensics (`videoAnalyzer.ts`, `forensics.ts`) | Manual 5-10 frame study | **Automated**: REA measures reference -> outputs `inkbeat_style_dna.json` |
| **Gate 1 Script & Timing** | `VO_SCRIPT_CLEAN.txt` + timed beat sheet | Word-anchored `plan/plan_src.py` -> `plan.json` + `src/plan.gen.ts` | **Zero-Drift Sync**: Every camera beat, caption, and SFX locks to exact spoken words |
| **3D Visuals & Ink** | Generic Three.js prompts | Custom post-process Normal+Depth+ObjectID ink, 6 moods, texel-snapped PCF shadows, 3/4 egg-head cast | **Crisp Toon Look**: Consistent character family, colored shadows, unlit sound-off tags |
| **Offline Sandbox Render** | Requires local Node/Blender | `inkbeat_render.py` + `build_audio.py` (Python + NumPy + OpenCV + FFmpeg) | **Dual Backend**: Render instantly in offline Python OR full WebGL in Remotion 4 / R3F |
| **Automated QA Gate** | Visual checklist | `flicker.py` (stride test), `analyze_pacing.py` (BPM, % still/fast, hard cuts, L*), `ebur128` (-14 LUFS), 2 fps muted contact sheet | **Deterministic Proof**: Rejects flicker, hard cuts, loudness drift, and muted-readability bugs |

## Data Flow Inside AvEsLuTion_REA_Video
1. **Upload Reference Video** -> `forensics.ts` extracts palette, `L*`, edge density, CPM, camera flow, audio grammar.
2. **Map Style DNA** -> `inkbeatStyleMapper.ts` converts forensic metrics into `inkbeat_style_dna.json` (moods, ink width, beat cadence, caption rules).
3. **Gate 1 (VO & Beats)** -> User approves script & word timings (`vo/timings.json`).
4. **Gate 2 (Pack & Render)** -> `PackStep.tsx` exports `aveslution-<slug>-inkbeat-3d.zip`:
   - **Fast Offline / Sandbox Path**: Run `python3 plan/plan_src.py` -> `python3 build_audio.py` -> `python3 inkbeat_render.py render` -> `scripts/flicker.py` + `scripts/analyze_pacing.py`.
   - **Full WebGL / Remotion Path**: Run `npm install` -> `npx remotion still Demo` -> `python3 scripts/gpu_lock.py -- npx remotion render ...` + FFmpeg `tmix` 4x motion blur.
