# Deep Research: Turning AvEsLuTion REA Video Into a 1-Click Runnable Skill Pack Factory

**Live Reference Repo:** `https://github.com/avescheong/AvEsLuTion_REA_Video` (`main` branch, React 19 \+ TypeScript \+ Vite 8 \+ Tailwind 4\) **Target Skill Architecture:** `aveslution-what-if-born-v4.3-skill.zip` (`1FSh43VnVgZ_gWJIg6HbSDuYaXN5MzDMQ` — 14 Python engines) **Date:** 2026-12-02

## Executive Finding

`AvEsLuTion_REA_Video` already contains **85% of what is needed** to automatically mint runnable, Gemini-uploadable Skill Package `.zip` files completely offline inside the browser:

- `src/lib/videoAnalyzer.ts` \+ `src/lib/forensics.ts` already extract K-Means++ palette hexes, luminance, Sobel edge density, flat-color ratio, cuts per minute (CPM), camera flow, BPM, audio grammar (`zero_music_sfx` / `beat_synced_bgm` / ambient), WCAG 2.1 contrast, style archetype (`zelva`, `fern`, `vox`, `roblox`, `pixel`, `zack`, `rick`), and production mode (`parallax_25d`, `hybrid_3d_2d`, `pure_3d`).  
- `src/lib/pack.ts` already implements a zero-dependency pure-TypeScript ZIP writer (`createZipBytes` / `createZipBlob`) and reader (`parseZipArchive`).

## The Missing Bridge: 3 New Modules Inside REA

1. **Data-Driven `style_dna_config.json` Contract:** Refactor 5 v4.3 Python scripts (`reference_scout.py`, `alpha_clean.py`, `cinema_fx.py`, `audio_engine.py`, `engine.py`) to accept `--style-config assets/style_dna_config.json` so palette, caption RGBs, set luminance floor, CPM shot pacing, camera zoom/transitions, BPM, and audio grammar come dynamically from REA's forensic scan instead of hardcoded Cute Chibi constants.  
2. **Offline Vite `?raw` Engine Vault (`src/templates/engine_v43/` \+ `src/lib/skillTemplateRegistry.ts`):** Import all 14 generalized Python files via Vite's native `?raw` suffix (\~48 KB gzipped) so REA can assemble the entire Python runtime into a `.zip` with zero network calls.  
3. **Skill Pack Compiler & Preflight Gate (`src/lib/skillPackBuilder.ts` \+ button in `PackStep.tsx`):**  
   - Emits `<slug>/SKILL.md` with valid YAML frontmatter (`name`, `description`, `allowed-tools`) and IP-sanitized Global Style Prefix.  
   - Emits `<slug>/assets/style_dna_config.json` and `<slug>/assets/sample_storyboard.json`.  
   - Computes `<slug>/INTEGRITY_SHA256.txt` via native Web Crypto `crypto.subtle.digest('SHA-256', bytes)`.  
   - Enforces a strict Gemini Skill Uploader Preflight Gate (valid YAML frontmatter, zero `.sha256` or `.pyc` disallowed MIME files, clean root `<slug>/SKILL.md`).  
   - Packs into `aveslution-<style-slug>-skill.zip` via REA's existing `createZipBlob()`.

## 4-Phase Implementation Plan

- **Phase 1:** Parameterize the 5 core v4.3 Python scripts to read `style_dna_config.json` (with Cute Chibi v4.3 fallback).  
- **Phase 2:** Vendor the 14 generalized scripts into `src/templates/engine_v43/` via Vite `?raw`.  
- **Phase 3:** Implement `src/lib/skillPackBuilder.ts` \+ unit tests (`skillPackBuilder.test.ts`).  
- **Phase 4:** Wire **"Download Runnable Skill Pack (.zip)"** \+ Skill Preflight UI into `src/components/PackStep.tsx`.