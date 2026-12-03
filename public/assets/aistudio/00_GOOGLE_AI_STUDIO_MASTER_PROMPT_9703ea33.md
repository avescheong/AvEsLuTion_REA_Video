# Google AI Studio Master Integration Prompt: Inkbeat 3D Toon Engine -> AvEsLuTion_REA_Video

Copy-paste the prompt below into **Google AI Studio (Build / Gemini)** with your `avescheong/AvEsLuTion_REA_Video` repo open and attach this ZIP pack (`AvEsLuTion_REA_Inkbeat_AIStudio_Pack.zip`).

---

## PROMPT TO PASTE IN GOOGLE AI STUDIO

You are upgrading **AvEsLuTion — REA Video** (`React 19 + TypeScript + Vite 8 + Tailwind 4`, offline-first browser studio) to integrate the **Inkbeat 3D Toon Engine** (both the Remotion 4 / React Three Fiber WebGL engine AND the zero-install offline Python 3D Toon engine) as a selectable export target alongside `engine_v43`.

### Existing REA Architecture to Preserve (Do NOT Break)
- `src/lib/videoAnalyzer.ts` & `src/lib/forensics.ts` (K-Means++ palette, luminance `L*`, Sobel edge density, CPM, optical-flow camera moves, BPM, audio grammar, WCAG 2.1 contrast, style archetype, production mode).
- `src/lib/pack.ts` (`createZipBytes` / `createZipBlob` zero-dependency ZIP builder).
- Gate 1 (`VO_SCRIPT_CLEAN.txt` + timed beat sheet) -> Gate 2 (3D scene composition + smooth continuous camera transitions).

### What to Build (4 Modules)
1. **Add `src/lib/inkbeatStyleMapper.ts`** (use the starter code in `02_REA_TS_BRIDGE/inkbeatStyleMapper.ts`):
   - Maps REA's `ForensicReport` directly into an `InkbeatStyleDNA` JSON contract:
     - K-Means++ palette + `L_mean` -> `moods` (`sky` 3-stop gradient, `ground`, mood-colored `ink`, `char_ink`, `key_tint`, `shade_tint`, `rim`).
     - Measured CPM + camera flow -> `camera_grammar` (`shorts_56bpm` with `0` hard cuts, continuous `3%/s` drift-push + `2 deg/s` arc, beat duration ~19 frames, vs `longform_calm` with 3-6s holds and `0` drift).
     - Sobel edge density -> `ink_px` (set ink ~3px, character hull ink 8-10px) and `texture_energy_min` (>= 0.45).
     - Audio grammar -> `audio_master` (`music_db_under_vo: -14`, `duck_db: -3`, `sfx_peak_under_vo_db: -8`, `loudnorm_lufs: -14`, `true_peak_dbtp: -1`).
     - Caption geometry -> `captions` (`y_fraction: 0.70`, `face_y_range: [0.30, 0.45]`, `font_px_1080: 92`, `lead_frames: 2`, `lowercase: true`, `max_words: 2`).

2. **Vendor the Inkbeat Engine Templates via Vite `?raw`**:
   - Place `03_INKBEAT_PYTHON_ENGINE/` files into `src/templates/engine_inkbeat_py/` and `04_INKBEAT_REMOTION_R3F_CORE/inkbeat/` files into `src/templates/engine_inkbeat_r3f/`.
   - Wire `src/lib/inkbeatTemplateRegistry.ts` (use `02_REA_TS_BRIDGE/inkbeatTemplateRegistry.ts`) using Vite's `?raw` suffix so zero network requests are ever made at runtime.

3. **Extend `src/lib/skillPackBuilder.ts` to Support `engineTarget: 'v43_chibi' | 'inkbeat_3d_dual'`**:
   - When `inkbeat_3d_dual` is selected (auto-recommended when `productionMode === 'pure_3d'` or `hybrid_3d_2d`):
     - Emit `<slug>/SKILL.md` with valid YAML frontmatter and IP-sanitized Style DNA rules.
     - Emit `<slug>/assets/inkbeat_style_dna.json` from `mapForensicsToInkbeatDNA(report)`.
     - Emit `<slug>/plan/plan_src.py` pre-populated with Gate 1's `VO_SCRIPT_CLEAN.txt` word anchors and shot moods.
     - Bundle `inkbeat_render.py`, `build_audio.py`, `scripts/flicker.py`, `scripts/analyze_pacing.py`, `scripts/gpu_lock.py`, AND `src/inkbeat/` R3F/Remotion core modules.
     - Compute `<slug>/INTEGRITY_SHA256.txt` via `crypto.subtle.digest('SHA-256', bytes)` and run the Gemini Skill Uploader preflight gate (no `.pyc` or disallowed MIME files).

4. **Update `src/components/PackStep.tsx` UI**:
   - Add an **Engine Target Selector** pill group:
     - `Cute Chibi 2.5D (v4.3)`
     - `Inkbeat 3D Toon (Remotion R3F + Offline Python)`
   - Show a live **Inkbeat QA & DNA Preview Card** displaying mapped `beats/min` target, mood palette swatches, ink width, caption safe zone (`70% H` / faces `30-45% H`), and `-14 LUFS` audio spec.
   - Wire the **Download Runnable Inkbeat 3D Pack (.zip)** button using `createZipBlob()`.

### Verification Requirements
- `npm run build` and `tsc --noEmit` must pass with 0 errors.
- Add unit tests in `src/lib/inkbeatStyleMapper.test.ts` verifying palette mapping, `0` hard cuts grammar lock, and ZIP output structure.
- Zero external CDN calls, zero telemetry, 100% offline browser execution.
