# Deep Research Report: Income Shift's 2.5D Retro Workflow & Autonomous Scene/Character Generation Architecture for AvEsLuTion — REA Video

**Analyzed Reference Video:** [I made VIRAL retro 2.5D animations in Gemini for FREE (like @ZelvaStudio)](http://www.youtube.com/watch?v=-v377FB3qu0) — Income Shift (Published Nov 29, 2026; 11m40s)  
**Target Product:** **AvEsLuTion — REA Video Offline Studio** (Current: v5 → Planned Upgrade: v6 Autonomous Gemini Asset Engine)  
**Workspace:** [Google Drive — 08\_REA\_Video](https://www.google.com/search?q=https://drive.google.com/drive/folders/1l27to9cYwvnKSMl5EmN7pipq9sQ4GtVO)

---

## 1. Deep Research: What Income Shift Actually Built (and Why It Works)

In [this breakdown](http://www.youtube.com/watch?v=-v377FB3qu0), Income Shift reverse-engineered `@ZelvaStudio`'s viral hand-inked, caricature-style true-story shorts and built an automated free pipeline in Gemini Antigravity without hiring an animator, video editor, or paying for AI video generators. The final 60-second demo runs **33 shots** (~1.8 seconds per shot), zero music, yellow captions, and continuous camera motion.

His central thesis: **"The prompt is the easy part — the rules behind the prompt are the product. Copy the grammar, never the video."**

### The 5 Mistakes & Breakthrough Fixes Taught in the Video

| # | Mistake | Symptom Measured | Breakthrough Fix |
| :--- | :--- | :--- | :--- |
| **1** | **Trusting pure code to draw everything** | Hand-coded ink strokes, plaid shirts, and rooms looked like a stiff paper-puppet show (~40% movement richness, flat faces, empty rooms, cloned crowds). | **"Style is cheap, detail is expensive."** Stop drawing characters/sets in code. Generate **every background set** and **every character on flat green screen** as locked-style still images (56 images generated free/unlimited in Google Flow / Gemini), cut them out, and animate them in front of the set. |
| **2** | **The "Frozen" Feel** | Technically zero frozen frames, yet whole seconds felt dead because characters only bobbed and cameras only pushed. | **"If it feels frozen, it's not the frames — it's the meaning."** Give characters purposeful micro-motion (breathing, weight shifts, subtle sway), keep the camera moving continuously *even across cuts*, and place cutouts at real **Z-depth layers inside a 3D camera** so backgrounds parallax slower than foregrounds (movement jumped **40% → 77%**). |
| **3** | **Polishing a broken visual source** | 3 render rounds in a row produced the same flat score despite heavier code polish. | **"If the picture is the problem, change who makes the picture."** Switching from code-drawn art to AI-generated locked-style stills instantly delivered light shafts, real crowds, and faces with wrinkles and stubble. |
| **4** | **Assuming tools & batch limits stay static** | Google Flow redesigned its UI mid-project, hit a 24-image request cap, and dropped large downloads halfway. | Split asset generation into **safe batches of 6 images** with deterministic filenames; let the agent adapt to UI/tool limits automatically. |
| **5** | **Adding default background music** | Even "good" music ruined the reference feel because `@ZelvaStudio` uses **zero music**. | Match the reference's **exact sound grammar**: dry voiceover + low room-tone bed + **19 locally synthesized SFX** (gunshots, whooshes, fires, doors, paper slaps — generated locally in ~25s, always ducked *under* the voice). |

### The Hidden System Inside His Skill
Before writing a single line of animation code, he had the agent measure the reference **with numbers instead of feelings**:
1. **Editing Grammar (24 rules)**: *One sentence = one picture*; **literal visual anchoring** (narrator says "candy" → show candy; says "21 times" → 21 case files slam on a table); villain reappears every **5–10 seconds**; victims get tight close-ups; crowds get a slow sideways sweep.
2. **Script Formula**: Cold open that hits in second 1, punchy short clauses, character-split dialogue for TTS/ElevenLabs, then word-level transcription so every cut lands on the exact spoken word.
3. **12 Reusable Scene Recipes**: Named, repeatable 2.5D staging templates (e.g., *Villain Walking at Camera*, *Crowd Sideways Sweep*, *Evidence Slam on Table*, *Victim Tight Close-Up*, *Looming Silhouette*).

---

## 2. Gap Analysis: What AvEsLuTion — REA Video (v5) Is Missing

Our current **AvEsLuTion — REA Video (v5)** already nails offline browser forensics (HSV Bhattacharyya adaptive cuts, optical-flow camera detection, K-Means++ palettes, Key-to-Fill contrast, Sobel edge/flat ratios, smooth Three.js camera continuity, and VO-First Gate 1). However, comparing v5 against Income Shift's breakthrough reveals **6 critical product gaps**:

| Gap | What v5 Currently Does | Why It Fails on Stylized / Character Stories | What We Must Add |
| :--- | :--- | :--- | :--- |
| **1. No Visual Production Mode Router** | Assumes pure Three.js 3D code + CC0 low-poly GLBs for every style. | Fails on illustrated, retro 2.5D, caricature, anime, or storybook styles (triggers Mistake #1: stiff puppet look). | Auto-route into **3 Modes**: `Pure 3D Code` (Zack D./Roblox), `2.5D Parallax Cutouts` (Zelva/Retro/Storybook), or `Hybrid 3D World + 2D Characters` (Rick Clips). |
| **2. Missing Global Art-Style DNA Lock** | Extracts hex palette + lighting contrast ratio, but no reusable image-generation style prefix. | Dropping our pack into Gemini web chat produces inconsistent art styles across scenes and characters. | Add **`STYLE_DNA_PREFIX`** extraction instructions so Gemini decodes medium, brushwork/ink weight, shading, lens, and palette from `storyboard_contact_sheet.png` once and reuses it verbatim on every image. |
| **3. Missing Character Bible & Green-Screen Prompt Engine** | No structured character extraction or pose/expression sheet prompts. | Characters drift in face, outfit, and proportions from shot to shot, and cannot be cleanly layered over backgrounds. | Add **`CHARACTER_BIBLE.md`** + **Chroma-Key (`#00FF00`) Character Pose Prompt Generator** with locked immutable traits (`CHAR_01`, `CHAR_02`...) and batch-of-6 generation rules. |
| **4. Missing Empty-Set Background & Z-Layer Prompt Engine** | `seen` column only holds generic text (`"3D hero subject + props"`). | AI generates backgrounds *with* baked-in frozen characters, breaking 2.5D parallax and camera motion. | Add **`SCENE_SETS_PROMPTS.md`**: auto-generate **character-free, text-free empty sets** (`BG_01`…`BG_N`) + foreground occluder layers (`FG_01`…) with matching camera angle and lighting direction. |
| **5. Missing Literal-Anchor Prop & Scene Recipe Engine** | No mapping from spoken nouns/numbers to visual props or reusable staging recipes. | Scenes feel generic and disconnected from narration beats. | Add **`PROP_ANCHORS.md`** (green-screen prop cutouts for every concrete noun/number in the VO) + **12 Scene Recipes** (`Villain Approach`, `Crowd Sweep`, `Evidence Slam`, `Close-Up Reaction`, etc.). |
| **6. Missing Sound Grammar Detector (Music vs. Zero-Music)** | Detects BPM, but assumes BGM is always wanted. | Forces music onto dry-VO + SFX-hit styles (Mistake #5). | Detect **Music vs. Dry-VO + Room-Tone** energy profile and generate an explicit **`SFX_HIT_MAP.md`** (every beat hit mapped to local SFX + ducking rules). |

---

## 3. How to Pick Up Every Detail From the Reference Video

When the user drops `rea_style_pack.zip` into **Gemini web chat**, two layers work together: **what our offline app measures mathematically**, and **what Gemini's multimodal vision decodes from `storyboard_contact_sheet.png`**.

### Layer A — Measured Automatically by AvEsLuTion Offline App (`refs/timeline.json` + `STYLE_SPEC.md`)
* **Pacing Grammar**: Exact shot count, duration, Cuts/Min (CPM), average seconds per shot, and shot-duration variance (e.g., short 1.2s action beats vs. 2.5s reaction holds).
* **Camera Grammar**: Measured optical-flow distribution (`% Dolly-In`, `% Truck/Pan`, `% Static`, `% Handheld`) + connecting bridge types (`Match-on-Action`, `Whip-Pan`, `Dolly-Through`, `Eye-Trace`).
* **Color & Lighting DNA**: Exact 4-color **K-Means++ hex palette**, **$P_{90}/P_{10}$ Key-to-Fill contrast ratio**, luminance mood, and **Sobel edge/flat ratio** (which predicts whether the reference is `2.5D Illustrated`, `Code/Motion`, `CG 3D`, or `Live Action`).
* **Audio Bed Profile**: Estimated BPM + spectral flatness/silence ratio to flag **`Zero-Music / Room-Tone + SFX`** vs. **`Beat-Synced BGM`**.

### Layer B — Decoded Automatically by Gemini Web Chat from `storyboard_contact_sheet.png`
Our bundle's master prompt instructs Gemini to inspect the contact sheet and lock a **6-part Visual Style DNA Formula** before generating a single asset:
1. **Medium & Linework**: e.g., *1960s hand-inked editorial illustration, variable-width black ink outlines, cross-hatched shadows, subtle paper grain*.
2. **Character Proportions**: e.g., *exaggerated caricature heads (1:3.5 head-to-body ratio), expressive brow/jaw wrinkles, muted vintage clothing*.
3. **Color & Lighting Lock**: Bind directly to our measured K-Means++ hex codes and Key-to-Fill contrast ratio (e.g., *4.6:1 dramatic top-left warm key `#ff9a00`, deep slate shadows `#1d1c29`*).
4. **Framing & Lens Grammar**: Typical shot scale (`MCU`, `Tight CU`, `Wide Crowd`), horizon height, and recurring composition geometry.
5. **Caption & Overlay Spec**: Font family/weight, fill color (e.g., bold yellow `#FACC15`), black outline thickness, vertical safe-zone (`Y=72%`), and word-chunk size (2–4 words per pop).
6. **Negative Style Constraints**: Explicit bans (`no 3D glossy plastic`, `no photoreal skin`, `no text/watermarks inside art`, `no modern neon gradients`).

---

## 4. Autonomous Gemini Web Chat Pipeline (Drop Bundle → Full Asset & Scene Prompts)

When the user drops `rea_style_pack.zip` into **Gemini web chat** and pastes our upgraded **`GEMINI_AUTONOMOUS_DIRECTOR.md`** prompt, Gemini executes a **4-Phase Autonomous State Machine**:

```text
[User drops rea_style_pack.zip + Topic into Gemini Web Chat]
        │
        ▼
PHASE 1: VISUAL DNA & GRAMMAR DECODE
  • Reads STYLE_SPEC.md + timeline.json + inspects storyboard_contact_sheet.png
  • Locks GLOBAL_STYLE_PREFIX (art medium, linework, palette hexes, lighting, negatives)
  • Locks EDITING_GRAMMAR (1 sentence = 1 shot, literal visual anchors, music vs. dry-VO)
        │
        ▼
PHASE 2: GATE 1 — CLEAN VO SCRIPT + AUTONOMOUS ASSET MANIFEST (STOP FOR APPROVAL)
  • Outputs VO_SCRIPT_CLEAN.txt (pure spoken narration, zero tags, TTS-ready)
  • Auto-extracts:
      1. CAST_ROSTER (CHAR_01..CHAR_M with immutable face/outfit DNA + required poses)
      2. SET_LIST (BG_01..BG_N empty character-free backgrounds + lighting angle)
      3. PROP_LIST (PROP_01..PROP_K literal visual anchors for nouns/numbers in VO)
      4. SHOT_TABLE (1 shot/sentence linking BG + CHAR + PROP + Scene Recipe + Camera Bridge + SFX)
  • STOPS for user approval (and optional VO MP3 duration feedback)
        │
        ▼
PHASE 3: AUTONOMOUS ASSET GENERATION (BATCHES OF 6)
  • Generates/outputs ready-to-run prompts (or calls image generation directly in chat) in strict batches of 6:
      - Batch A: Empty Background Sets (BG_01..BG_N) — NO characters, NO text, wide framing for parallax
      - Batch B: Character Cutouts (CHAR_01_POSE.png) — solid #00FF00 green screen, full/waist-up, locked traits
      - Batch C: Literal Prop Cutouts (PROP_01.png) — solid #00FF00 green screen, isolated clean edges
        │
        ▼
PHASE 4: GATE 2 — 2.5D / 3D PARALLAX SCENE CODE & AUDIO ASSEMBLY
  • Builds deterministic Three.js / HyperFrames HTML (`window.__renderFrame(t)`)
  • Places BG (Z=-6), Midground/Props (Z=-2), Characters (Z=0), Foreground (Z=+1.5)
  • Adds breathing/sway micro-motion + unified CatmullRomCurve3 camera splines (zero frozen feel)
  • Wires room-tone + SFX hit map (ducked under VO) + style-matched captions -> MP4
```

---

## 5. Copy-Pasteable Autonomous Master Prompt (Ready for `rea_style_pack.zip`)

Include this file as **`GEMINI_AUTONOMOUS_DIRECTOR.md`** inside every exported `rea_style_pack.zip` so the user can drop the ZIP into Gemini web chat and run the entire pipeline autonomously:

```markdown
I have attached my AvEsLuTion — REA Video style pack (`rea_style_pack.zip`) containing `spec/STYLE_SPEC.md`, `VIDEO.md`, `refs/sheets/storyboard_contact_sheet.png`, and `refs/timeline.json`.

## MISSION: AUTONOMOUS STYLE-LOCKED STORY, CHARACTER, SCENE & VIDEO PRODUCTION
You are my autonomous 2.5D/3D Animation Director. Your job is to create a brand-new video on my topic below while replicating the attached reference's **visual style, editing grammar, camera continuity, and sound design 1-of-1**.

### MY NEW VIDEO BRIEF
- **Topic:** [INSERT TOPIC]
- **Length & Format:** [60s] | [9:16 1080x1920] @ [30 fps]
- **Production Mode:** [Auto-select: 2.5D Parallax Cutouts (Zelva/Retro) | Pure 3D Code | Hybrid 3D+2D]
- **Language:** [English (EN)]

---

### PHASE 1 — DECODE VISUAL DNA & LOCK GLOBAL STYLE PREFIX
Inspect `storyboard_contact_sheet.png`, `spec/STYLE_SPEC.md`, and `refs/timeline.json`. Output:
1. **`GLOBAL_STYLE_PREFIX`** (1 dense paragraph reused verbatim on EVERY image prompt): exact artistic medium, linework/brushwork, shading method, character proportions, measured hex palette (`BG`, `Primary`, `Accent`), Key-to-Fill lighting direction/contrast, and explicit negative constraints (`text-free, no captions, no watermarks, no split panels`).
2. **`EDITING_GRAMMAR`**: target shots (`1 sentence = 1 shot`), literal visual-anchor rule (every concrete noun/number in narration must appear visually), villain/hero recurrence cadence, and sound rule (`Zero-Music + Room-Tone + SFX hits` OR `Beat-Synced BGM`).

---

### PHASE 2 — GATE 1: CLEAN VO SCRIPT + AUTONOMOUS CAST, SET & PROP MANIFEST (STOP HERE FOR APPROVAL)
Before generating images or code, output these 4 tables and **STOP for my approval**:

1. **`VO_SCRIPT_CLEAN.txt`**: 100% pure spoken narration ONLY (zero timestamps, zero shot numbers, zero `[SFX]` tags, ready to paste straight into ElevenLabs / Kokoro TTS).
2. **`CHARACTER_BIBLE` (`CHAR_01`…`CHAR_M`)**: For every character in the new story, lock:
   - Immutable Face/Body DNA (age, facial structure, hair, expression traits)
   - Immutable Outfit DNA (exact garments + hex colors from palette)
   - Required Poses/Expressions (e.g., `CHAR_01_NEUTRAL`, `CHAR_01_ANGRY`, `CHAR_01_WALK`)
3. **`SCENE_SET_LIST` (`BG_01`…`BG_N`) & `PROP_ANCHORS` (`PROP_01`…`PROP_K`)**:
   - Every unique background set (strictly **empty — zero characters**, wide margin for 2.5D parallax camera pan/dolly)
   - Every literal visual-anchor prop mentioned in the VO (e.g., `"21 case files"`, `"candy jar"`)
4. **`SHOT_DIRECTOR_TABLE`**: 1 row per sentence mapping:
   `Shot ID | Est. Time | Spoken Line | BG_ID | CHAR_ID + Pose | PROP_ID | Scene Recipe | Camera Move + Connecting Bridge | SFX Hit`

**STOP after Phase 2 and ask: "Approve VO & Manifest (or reply with your voiceover MP3 duration) to begin Phase 3 autonomous asset generation?"**

---

### PHASE 3 — AUTONOMOUS SCENE, CHARACTER & PROP PROMPT/IMAGE GENERATION (BATCHES OF 6)
Once I approve, generate assets in strict **batches of 6** (to prevent drops and maintain 1-of-1 consistency), using these exact locked prompt templates:

- **Background Set Template (`BG_XX.png`)**:
  `[GLOBAL_STYLE_PREFIX], empty environment scene of [SET DESCRIPTION], [CAMERA ANGLE & LENS], [LIGHTING DIRECTION matching Key-to-Fill], wide composition with parallax headroom, atmospheric depth layers, strictly NO people, NO characters, NO text, NO watermarks.`
- **Character Cutout Template (`CHAR_XX_POSE.png`)**:
  `[GLOBAL_STYLE_PREFIX], [IMMUTABLE CHARACTER FACE + OUTFIT DNA], performing [POSE & FACIAL EXPRESSION], [SHOT FRAMING: waist-up / full-body], isolated centered subject on a pure flat solid chroma-key bright green background (#00FF00), crisp clean outer silhouette edges, zero green spill, NO floor shadow, NO props unless specified, NO text, NO watermarks.`
- **Literal Prop Cutout Template (`PROP_XX.png`)**:
  `[GLOBAL_STYLE_PREFIX], single isolated object: [PROP DESCRIPTION], crisp silhouette on pure flat solid chroma-key bright green background (#00FF00), matching scene lighting direction, NO hands, NO text, NO watermarks.`

---

### PHASE 4 — GATE 2: 2.5D / 3D PARALLAX ASSEMBLY & CONTINUOUS CAMERA CODE
Once assets are ready:
1. Chroma-key `#00FF00` cutouts cleanly into transparent RGBA PNGs.
2. Build a deterministic Three.js r186 / HyperFrames HTML composition (`window.__renderFrame(t)`) placing `BG_XX` at `Z = -6`, `PROP_XX` at `Z = -2`, `CHAR_XX` at `Z = 0`, and optional foreground occluders at `Z = +1.5`.
3. Enforce **Zero-Frozen-Feel Micro-Life**: subtle breathing scale (`sin(t * 2.2)`), weight sway, and continuous `THREE.CatmullRomCurve3(..., 'centripetal')` camera motion with **C1 momentum carryover** across every shot transition (no ragged teleport cuts).
4. Sync every cut to the approved VO word timestamps, layer room-tone + SFX hits ducked under voiceover, add style-matched captions, and run a 2 fps contact-sheet QA check before final 1080p MP4 render.
```

---

## 6. Recommended Next Upgrades for AvEsLuTion — REA Video (v6 Roadmap)

To make **AvEsLuTion — REA Video** generate this entire autonomous bundle automatically in one click:
1. **Auto-Detect Production Mode (`2.5D Parallax` vs. `Pure 3D Code` vs. `Hybrid`)**: Use our existing Sobel edge/flat ratio + color variance in Step 1 to recommend `2.5D Parallax Cutouts` automatically for illustrated/retro/Zelva styles and `Pure 3D Code` for Zack D./Roblox/Fern styles.
2. **Auto-Detect Sound Grammar (`Zero-Music Dry VO + SFX` vs. `Music Bed`)**: Measure low-frequency sustained energy vs. transient spikes in `analyzeAudioOffline()` to flag zero-music styles automatically.
3. **Add `GEMINI_AUTONOMOUS_DIRECTOR.md` + `ASSET_MANIFEST_TEMPLATE.json` into `rea_style_pack.zip`**: Upgrade Step 3 so clicking **1-Click Copy Prompt + Download Pack (.zip)** bundles the full 4-phase autonomous Character/Scene/Prop prompt system ready to drop straight into **Gemini web chat** or **Antigravity**.
4. **Add Dual Render Target (`HyperFrames Offline` vs. `Standalone Playwright`)**: Let users toggle HyperFrames-native `index.html` (`registerFrameSource` + local Kokoro-82M TTS + `hyperframes check`) alongside our standalone starter.
