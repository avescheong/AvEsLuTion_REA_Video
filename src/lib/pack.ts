import {
  CONTINUITY_MODES,
  ExportFileKey,
  HYPERFRAMES_MIN_NODE,
  HYPERFRAMES_SHADER_MAP,
  HYPERFRAMES_VERSION,
  PaletteColors,
  PRODUCTION_MODES,
  ProductionMode,
  ProductionModeSelection,
  RenderTarget,
  SCENE_RECIPES,
  ShotItem,
  SOUND_GRAMMARS,
  SoundGrammar,
  SoundGrammarSelection,
  StoryConfig,
  StudioProject,
  StylePresetKey,
} from '../types/studio';
import {
  autoClassifyStyle,
  detectProductionMode,
  getActivePreset,
  getActiveProductionMode,
  getActiveSoundGrammar,
  getContrastRatio,
  suggestSceneRecipe,
  validateShots,
} from './forensics';
import {
  buildBatchFactorySh,
  buildCameraChoreographyJson,
  buildOfflineOpenCvRenderPy,
  computeCameraDutyCycle,
  inferRigIdFromCameraString,
  RICKS_SHADOW_BUDGET_PCT,
  VIRAL_DUTY_CYCLE_TARGET,
} from './cameraRigs';

/** Escape Markdown table cell delimiters & linebreaks so exported Markdown never corrupts */
export function escapeMdCell(value: string): string {
  return String(value ?? '')
    .replace(/\r?\n/g, ' ')
    .replace(/\|/g, '\\|')
    .trim();
}

/** Escape closing script tags and HTML comments when embedding JSON inside <script> */
export function escapeHtmlScript(json: string): string {
  return json
    .replace(/<\//g, '<\\/')
    .replace(/<!--/g, '<\\!--');
}

export function getHyperFramesShader(transition: string): { slug: string; label: string } {
  return (
    HYPERFRAMES_SHADER_MAP[transition] || {
      slug: 'cinematic-zoom',
      label: 'Cinematic Zoom',
    }
  );
}

export interface HyperFramesPreflightCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

/**
 * Evaluates real, deterministic HyperFrames v0.10.4 authoring & offline-readiness checks
 * based on the current StudioProject state.
 */
export function evaluateHyperFramesPreflight(
  project: StudioProject
): HyperFramesPreflightCheck[] {
  const issues = validateShots(project.shots);
  const contrast = getContrastRatio(project.palette.bg, project.palette.text);
  const durationValid = project.duration > 0;
  const allShadersMapped =
    project.shots.length > 0 &&
    project.shots.every((s) => Boolean(getHyperFramesShader(s.transition).slug));

  const duty = computeCameraDutyCycle(project.shots);

  return [
    {
      id: 'no-timeline-guard',
      label: '45s Timeout Guard',
      passed: durationValid,
      detail: durationValid
        ? `data-no-timeline + data-duration="${project.duration.toFixed(2)}" locked`
        : 'Duration must be > 0s for HyperFrames frame sources',
    },
    {
      id: 'wcag-contrast',
      label: 'WCAG Caption Contrast',
      passed: contrast >= 4.5,
      detail: `${contrast}:1 (hyperframes check requires >= 4.5:1)`,
    },
    {
      id: 'blank-span-guard',
      label: 'Shot Timeline Continuity',
      passed: issues.length === 0,
      detail:
        issues.length === 0
          ? `${project.shots.length} contiguous shots (0 blank_span overlaps)`
          : `${issues.length} timeline error(s) will fail hyperframes check`,
    },
    {
      id: 'camera-duty-cycle',
      label: 'Camera Duty Cycle',
      passed: duty.meetsViralTarget,
      detail: `${duty.dutyCyclePct}% active motion (Ricks Clips viral target >= ${VIRAL_DUTY_CYCLE_TARGET}%)`,
    },
    {
      id: 'shader-transitions',
      label: 'WebGL Shader Transitions',
      passed: allShadersMapped,
      detail: allShadersMapped
        ? `${project.shots.length}/${project.shots.length} mapped to @hyperframes/shader-transitions`
        : 'Add at least 1 shot to map WebGL shader transitions',
    },
    {
      id: 'air-gap-lock',
      label: 'Air-Gapped Offline Lock',
      passed: project.airGapped,
      detail: project.airGapped
        ? `Pinned v${HYPERFRAMES_VERSION} · Page network blocked · Telemetry off · Vendored Three.js`
        : 'CDN fallback enabled (turn on Air-Gap Lock for strict offline isolation)',
    },
  ];
}

export function computeStoryMetrics(project: StudioProject, story: StoryConfig) {
  const refCpm = project.duration > 0 ? (project.shots.length / project.duration) * 60 : 25;
  const dur = Math.max(5, Number(story.duration) || 60);
  const targetShots = Math.max(4, Math.round((refCpm / 60) * dur));
  const secPerShot = Number((dur / targetShots).toFixed(2));
  const [wpsStr, audioPlan] = (story.audio || '2.6|Fast viral narration').split('|');
  const wps = Number(wpsStr) || 0;
  const targetWords = wps > 0 ? Math.round(dur * wps) : 0;
  const [aspect, resolution] = (story.aspect || '9:16|1080x1920').split('|');

  return {
    refCpm: Number(refCpm.toFixed(1)),
    targetShots,
    secPerShot,
    targetWords,
    audioPlan: audioPlan || 'Custom audio plan',
    aspect: aspect || '9:16',
    resolution: resolution || '1080x1920',
  };
}

/**
 * Synthesizes a reusable 6-part Global Art-Style DNA Prefix seed bound to measured
 * K-Means++ palette hexes, Key-to-Fill contrast, and the active style archetype.
 */
export function buildGlobalStylePrefix(project: StudioProject): string {
  const preset = getActivePreset(project.stylePreset, project.detectedStyleKey);
  const mode = getActiveProductionMode(project.productionMode, project.detectedProductionMode);
  const negatives =
    mode === 'parallax_25d'
      ? 'strictly NO glossy 3D plastic, NO photoreal skin, NO text, NO captions, NO watermarks, NO split panels'
      : 'strictly NO watermarks, NO baked-in subtitles, NO split panels, NO UI overlays';
  return `${preset.stylePrefixHint}, locked color palette (background ${project.palette.bg}, primary ${project.palette.primary}, accent ${project.palette.accent}), lighting ${project.mood} (Key-to-Fill ${project.contrastRatio}), ${preset.lightingDesc}, ${negatives}.`;
}

export function buildStyleSpecMd(project: StudioProject): string {
  const preset = getActivePreset(project.stylePreset, project.detectedStyleKey);
  const prodModeKey = getActiveProductionMode(project.productionMode, project.detectedProductionMode);
  const prodMode = PRODUCTION_MODES[prodModeKey];
  const soundKey = getActiveSoundGrammar(project.soundGrammar, project.detectedSoundGrammar);
  const soundGrammar = SOUND_GRAMMARS[soundKey];
  const stylePrefix = buildGlobalStylePrefix(project);
  const isHf = project.renderTarget === 'hyperframes';
  const cpm =
    project.duration > 0
      ? ((project.shots.length / project.duration) * 60).toFixed(1)
      : '0.0';

  const rows = project.shots
    .map((s, idx) => {
      const shader = getHyperFramesShader(s.transition);
      const transCol = isHf
        ? `${escapeMdCell(s.transition)} (\`${shader.slug}\`)`
        : escapeMdCell(s.transition);
      const recipe = s.recipe || suggestSceneRecipe(s.camera, idx, project.shots.length);
      return `| ${escapeMdCell(s.id)} | ${s.start}–${s.end}s | ${escapeMdCell(s.script)} | ${escapeMdCell(s.seen)} | ${escapeMdCell(s.act)} | ${escapeMdCell(recipe)} | ${escapeMdCell(s.camera)} | ${transCol} |`;
    })
    .join('\n');

  const hfContract = isHf
    ? `\n## 3. HyperFrames v${HYPERFRAMES_VERSION} Offline Engine Lock
- **Composition Root:** \`data-composition-id="rea-scene"\` \`data-start="0"\` \`data-width="${project.width}"\` \`data-height="${project.height}"\` \`data-duration="${project.duration.toFixed(2)}"\` \`data-fps="${project.targetFps}"\` \`data-no-timeline\`
- **Frame Source API:** Register Three.js renderer via \`window.__hyperframes.registerFrameSource\` (seek-safe, deterministic PRNG; never use \`Math.random()\` or \`Date.now()\`)
- **Audio Sync:** Use \`data-media-start\` + unique \`id\` on \`<audio>\` / \`<video>\` elements (add \`data-has-audio="true"\` on audio-bearing video clips)
- **Performance Guard:** Avoid heavy \`backdrop-filter\` or large \`filter: blur()\` radii; vendor Three.js & fonts via \`window.__hyperframes.assetUrl("assets/...")\`
- **Network Isolation:** \`HYPERFRAMES_NO_TELEMETRY=1\`, \`DO_NOT_TRACK=1\`, \`PRODUCER_RESTRICT_PAGE_NETWORK=${project.airGapped ? 'true' : 'false'}\`
`
    : '';

  return `# STYLE_SPEC: ${preset.name} (AvEsLuTion REA Studio)
- **Reference File:** \`${project.fileName}\`
- **Production Mode:** ${prodMode.name} (\`${prodMode.key}\`)
- **Sound Grammar:** ${soundGrammar.name} (\`${soundGrammar.key}\`)
- **Render Target:** ${isHf ? `HyperFrames v${HYPERFRAMES_VERSION} Offline Project (Apache-2.0)` : 'Standalone Playwright + FFmpeg'}
- **Format:** ${project.width}x${project.height}, ${project.targetFps} fps, ${project.duration.toFixed(1)}s, ${cpm} cuts/min
- **Audio & Lighting DNA:** ${project.bpm ? project.bpm + ' BPM' : 'Zero-Music / Unmetered'} | ${project.mood} | Key-to-Fill \`${project.contrastRatio}\` | Edge/Flat \`${project.edgeDensity}/${project.flatRatio}\`

## 1. Visual DNA & Global Art-Style Prefix Lock
- **Palette:** BG \`${project.palette.bg}\` | Primary \`${project.palette.primary}\` | Accent \`${project.palette.accent}\` | Text \`${project.palette.text}\`
- **Materials & Staging:** ${preset.shader}
- **Z-Depth Layering:** ${prodMode.zDepthSpec}
- **Lighting Rig:** ${preset.lightingDesc}
- **2D Captions:** ${preset.captions}
- **\`GLOBAL_STYLE_PREFIX\` Seed (reuse verbatim on every image/asset prompt):**
  > ${stylePrefix}

## 2. Editing & Sound Grammar Rules
- **One Sentence = One Picture:** Match ~${cpm} CPM cadence; anchor every concrete noun/number in narration with a literal visual prop (\`PROP_XX\`).
- **Asset Batch Discipline:** Generate background sets (\`BG_XX\`, strictly empty/zero people) and chroma-key \`#00FF00\` cutouts (\`CHAR_XX\`, \`PROP_XX\`) in strict **batches of 6** to prevent request caps and style drift.
- **Sound Grammar Rule:** ${soundGrammar.rule}
${hfContract}
## ${isHf ? '4' : '3'}. Shot-by-Shot Direction Table
| Shot | Time (t) | Script Beat | \`seen\` (Sets / Props / Cast) | \`act\` (Motion) | Scene Recipe | Camera (\`shot-director\`) | ${isHf ? 'Transition (`@hyperframes/shader-transitions`)' : 'Transition'} |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
${rows}
`;
}

/**
 * Generates GEMINI_AUTONOMOUS_DIRECTOR.md — the 4-phase autonomous state-machine prompt
 * designed to be dropped alongside the exported ZIP straight into Gemini web chat or Antigravity.
 */
export function buildGeminiAutonomousDirectorMd(
  project: StudioProject,
  story?: StoryConfig
): string {
  const preset = getActivePreset(project.stylePreset, project.detectedStyleKey);
  const prodModeKey = getActiveProductionMode(project.productionMode, project.detectedProductionMode);
  const prodMode = PRODUCTION_MODES[prodModeKey];
  const soundKey = getActiveSoundGrammar(project.soundGrammar, project.detectedSoundGrammar);
  const soundGrammar = SOUND_GRAMMARS[soundKey];
  const stylePrefix = buildGlobalStylePrefix(project);
  const isHf = project.renderTarget === 'hyperframes';
  const topic = story?.topic?.trim() || '[INSERT YOUR NEW VIDEO TOPIC]';
  const duration = story?.duration || Math.max(30, Math.round(project.duration));
  const [aspect, resolution] = (story?.aspect || `${project.width > project.height ? '16:9' : '9:16'}|${project.width}x${project.height}`).split('|');
  const lang = story?.lang || 'English (EN)';
  const refCpm = project.duration > 0 ? ((project.shots.length / project.duration) * 60).toFixed(1) : '30.0';
  const targetShots = Math.max(6, Math.round((Number(refCpm) / 60) * duration));
  const recipeList = SCENE_RECIPES.map((r, i) => `${i + 1}. ${r}`).join('\n');

  return `# GEMINI AUTONOMOUS DIRECTOR — 4-Phase Style-Locked Video Pipeline
I have attached my AvEsLuTion REA Studio style pack containing \`spec/STYLE_SPEC.md\`, \`VIDEO.md\`, \`assets/ASSET_MANIFEST_TEMPLATE.json\`, \`refs/sheets/storyboard_contact_sheet.png\`, and \`refs/timeline.json\`.

## MISSION: AUTONOMOUS STYLE-LOCKED STORY, CHARACTER, SCENE & VIDEO PRODUCTION
You are my autonomous 2.5D/3D Animation Director. Your core law: **"Copy the grammar, never the video."** Replicate the attached reference's **visual style, editing grammar, camera continuity, and sound design 1-of-1** for my new topic below.

### MY NEW VIDEO BRIEF
- **Topic:** ${topic}
- **Length & Format:** ${duration}s (~${targetShots} shots @ ${refCpm} CPM) | ${aspect} (${resolution}) @ ${project.targetFps} fps
- **Production Mode:** ${prodMode.name} (\`${prodMode.key}\`)
- **Sound Grammar:** ${soundGrammar.name} (\`${soundGrammar.key}\`)
- **Render Engine:** ${isHf ? `HyperFrames v${HYPERFRAMES_VERSION} Offline (\`index.html\` + \`registerFrameSource\`)` : 'Standalone Three.js + Playwright + FFmpeg'}
- **Language:** ${lang}

---

### PHASE 1 — DECODE VISUAL DNA & LOCK GLOBAL STYLE PREFIX
Inspect \`refs/sheets/storyboard_contact_sheet.png\`, \`spec/STYLE_SPEC.md\`, and \`refs/timeline.json\`. Output:
1. **\`GLOBAL_STYLE_PREFIX\`** (1 dense paragraph reused verbatim on EVERY image/asset prompt, refined from the measured seed below):
   - Measured Seed: \`${stylePrefix}\`
   - Lock all 6 parts: (1) Medium & Linework, (2) Character Proportions, (3) Color & Lighting Lock (\`${project.palette.bg}\` / \`${project.palette.primary}\` / \`${project.palette.accent}\`, Key-to-Fill \`${project.contrastRatio}\`), (4) Framing & Lens Grammar, (5) Caption Spec (${preset.captions}), (6) Explicit Negative Constraints.
2. **\`EDITING_GRAMMAR\`**:
   - **One sentence = one picture** (~${(duration / targetShots).toFixed(2)}s avg shot).
   - **Literal visual anchoring**: every concrete noun or number spoken in narration MUST appear on screen as a dedicated prop or scene action.
   - **Recurrence cadence**: bring the primary subject / antagonist back every 5–10 seconds; give victims/reactions tight close-ups; give crowds a slow sideways sweep.
   - **Sound Grammar Lock**: ${soundGrammar.rule}

---

### PHASE 2 — GATE 1: CLEAN VO SCRIPT + AUTONOMOUS CAST, SET, PROP & SFX MANIFEST (STOP FOR APPROVAL)
Before generating images or code, output these 5 deliverables and **STOP for my approval**:

1. **\`VO_SCRIPT_CLEAN.txt\`**: 100% pure spoken narration ONLY — zero timestamps, zero shot numbers, zero \`[SFX]\` tags (cold open hits in second 1; ready for ${isHf ? 'offline Kokoro-82M via `npx hyperframes tts VO_SCRIPT_CLEAN.txt`' : 'ElevenLabs / TTS'}).
2. **\`CHARACTER_BIBLE.md\` (\`CHAR_01\`…\`CHAR_M\`)**: Lock immutable Face/Body DNA, immutable Outfit DNA (palette hexes), and exact required poses/expressions (\`CHAR_01_NEUTRAL\`, \`CHAR_01_WALK\`, \`CHAR_01_REACTION\`).
3. **\`SCENE_SETS_PROMPTS.md\` (\`BG_01\`…\`BG_N\`) & \`PROP_ANCHORS.md\` (\`PROP_01\`…\`PROP_K\`)**:
   - Every unique background set — strictly **empty (ZERO people/characters)** with wide parallax headroom.
   - Every literal visual-anchor prop mentioned in the VO (nouns, numbers, documents, objects).
4. **\`SFX_HIT_MAP.md\`**: Map every shot cut and literal prop beat to a crisp local SFX hit (whooshes, paper slaps, doors, impacts) + ducking spec (${soundGrammar.shortName}).
5. **\`SHOT_DIRECTOR_TABLE\`**: 1 row per sentence linking \`Shot ID | Est. Time | Spoken Line | BG_ID | CHAR_ID + Pose | PROP_ID | Scene Recipe | Camera Move + Bridge | SFX Hit\`.

#### 12 Reusable Scene Recipes (assign 1 per shot)
${recipeList}

**STOP after Phase 2 and ask: "Approve VO & Manifest (or reply with your voiceover audio/transcript duration) to begin Phase 3 autonomous asset generation?"**

---

### PHASE 3 — AUTONOMOUS ASSET GENERATION (STRICT BATCHES OF 6)
Once approved, generate assets (or output copy-ready prompts) in strict **batches of 6** with deterministic filenames to prevent request caps and download drops:

- **Empty Background Set Template (\`BG_XX.png\`)**:
  \`[GLOBAL_STYLE_PREFIX], empty environment scene of [SET DESCRIPTION], [CAMERA ANGLE & LENS], [LIGHTING DIRECTION matching ${project.contrastRatio} Key-to-Fill], wide composition with parallax headroom, atmospheric depth layers, strictly NO people, NO characters, NO text, NO watermarks.\`
- **Character Cutout Template (\`CHAR_XX_POSE.png\`)**:
  \`[GLOBAL_STYLE_PREFIX], [IMMUTABLE CHARACTER FACE + OUTFIT DNA], performing [POSE & FACIAL EXPRESSION], [SHOT FRAMING: waist-up / full-body], isolated centered subject on a pure flat solid chroma-key bright green background (#00FF00), crisp clean outer silhouette edges, zero green spill, NO floor shadow, NO props unless specified, NO text, NO watermarks.\`
- **Literal Prop Cutout Template (\`PROP_XX.png\`)**:
  \`[GLOBAL_STYLE_PREFIX], single isolated object: [PROP DESCRIPTION], crisp silhouette on pure flat solid chroma-key bright green background (#00FF00), matching scene lighting direction, NO hands, NO text, NO watermarks.\`

---

### PHASE 4 — GATE 2: 2.5D / 3D PARALLAX ASSEMBLY & ZERO-FROZEN-FEEL CAMERA CODE
Once assets are ready:
1. Chroma-key \`#00FF00\` cutouts into clean transparent RGBA PNGs (zero green fringe).
2. Assemble in deterministic Three.js / ${isHf ? `HyperFrames v${HYPERFRAMES_VERSION} (\`data-no-timeline\` + \`window.__hyperframes.registerFrameSource\`)` : 'Playwright HTML (`window.__renderFrame(t)`)'} using **${prodMode.zDepthSpec}**.
3. **Eliminate the Frozen Flat Slideshow Feel (5 Mandatory Cinema Camera Rules)**:
   - NEVER use timid 2–5% frontal Ken Burns zooms; drive \`>=20%\` parallax separation or decisive Z/altitude travel on every active shot.
   - Use **360° Crane Orbits & Balcony Pull-Backs** (\`pitch -10° -> -44°\`) over hero objects and wide crowds.
   - Use **Foreground Depth-Gate Occlusion** (\`Z = +1.8\` blurred wooden gate bars, pillars, or foreground shoulders passing IN FRONT of moving subjects).
   - Bridge major scene changes with **Circular Reflection / Eye-Pupil Match-Cut Portals** instead of disconnected hard cuts.
   - Include at least one **X-Ray Top-Down Cutaway (\`-90°\`)** or **Underground Strata Cross-Section** paired with stateless \`Trauma²\` collapse camera shake.
4. Sync cuts to word-level VO timestamps, mix audio strictly following **${soundGrammar.name}**, overlay style-matched captions, and run QA (\`${isHf ? 'npx hyperframes check && npx hyperframes snapshot && npx hyperframes render --gpu' : '2 fps Playwright contact sheet QA -> FFmpeg MP4'}\`).
`;
}

/**
 * Generates assets/ASSET_MANIFEST_TEMPLATE.json — machine-readable Character Bible,
 * Empty Sets, Literal Prop Anchors, Z-Depth Layering, Batch-of-6 queue, and SFX Hit Map.
 */
export function buildAssetManifestTemplateJson(
  project: StudioProject,
  story?: StoryConfig
): string {
  const preset = getActivePreset(project.stylePreset, project.detectedStyleKey);
  const prodModeKey = getActiveProductionMode(project.productionMode, project.detectedProductionMode);
  const soundKey = getActiveSoundGrammar(project.soundGrammar, project.detectedSoundGrammar);

  const shotLinks = project.shots.map((s, idx) => ({
    shotId: s.id,
    start: s.start,
    end: s.end,
    spokenBeat: s.script,
    bgId: `BG_${String((idx % 4) + 1).padStart(2, '0')}`,
    charId: idx % 2 === 0 ? 'CHAR_01_NEUTRAL' : 'CHAR_02_REACTION',
    propId: `PROP_${String(idx + 1).padStart(2, '0')}`,
    sceneRecipe: s.recipe || suggestSceneRecipe(s.camera, idx, project.shots.length),
    camera: s.camera,
    transition: s.transition,
    sfxHit: idx === 0 ? 'sfx_stinger_open.wav' : idx % 2 === 1 ? 'sfx_paper_slap.wav' : 'sfx_whoosh_cut.wav',
  }));

  return JSON.stringify(
    {
      schemaVersion: 1,
      generator: 'AvEsLuTion — REA Video Studio',
      referenceFile: project.fileName,
      topic: story?.topic?.trim() || 'New Story Topic',
      productionMode: prodModeKey,
      productionSpec: PRODUCTION_MODES[prodModeKey],
      soundGrammar: soundKey,
      soundRule: SOUND_GRAMMARS[soundKey].rule,
      assetGenerationRules: {
        batchSize: 6,
        chromaKeyHex: '#00FF00',
        zeroPeopleInBackgrounds: true,
        deterministicFilenames: true,
      },
      zDepthLayers: {
        backgroundSetZ: -6.0,
        literalPropZ: -2.0,
        characterCutoutZ: 0.0,
        foregroundOccluderZ: 1.5,
      },
      microMotionDefaults: {
        breathingAmplitude: 0.018,
        breathingFreqRad: 2.2,
        weightSwayRad: 0.03,
        continuousCameraSpline: 'centripetal',
      },
      globalStylePrefixSeed: buildGlobalStylePrefix(project),
      styleArchetype: preset.name,
      palette: project.palette,
      contrastRatio: project.contrastRatio,
      sceneRecipes: [...SCENE_RECIPES],
      characterBible: [
        {
          id: 'CHAR_01',
          role: 'Lead / Narrated Subject',
          immutableFaceBodyDna: 'Lock age, facial features, hair silhouette, and proportions in Phase 2',
          immutableOutfitDna: `Primary garment ${project.palette.primary}, accent detail ${project.palette.accent}`,
          poses: ['CHAR_01_NEUTRAL', 'CHAR_01_WALK', 'CHAR_01_SMIRK'],
          chromaKey: '#00FF00',
        },
        {
          id: 'CHAR_02',
          role: 'Witness / Reaction Character',
          immutableFaceBodyDna: 'Lock contrasting silhouette and facial traits in Phase 2',
          immutableOutfitDna: `Muted vintage clothing harmonized with ${project.palette.bg}`,
          poses: ['CHAR_02_REACTION', 'CHAR_02_CLOSEUP'],
          chromaKey: '#00FF00',
        },
      ],
      emptySets: [
        { id: 'BG_01', description: 'Opening establishing location (empty, zero characters, wide parallax headroom)' },
        { id: 'BG_02', description: 'Primary dramatic action set (empty, matching Key-to-Fill lighting)' },
        { id: 'BG_03', description: 'Secondary wide crowd/corridor environment (empty for sideways sweep)' },
        { id: 'BG_04', description: 'Climactic payoff set (empty, dramatic chiaroscuro depth)' },
      ],
      propAnchors: project.shots.map((s, idx) => ({
        id: `PROP_${String(idx + 1).padStart(2, '0')}`,
        linkedShot: s.id,
        literalAnchorCue: s.seen,
        chromaKey: '#00FF00',
      })),
      sfxHitMap: {
        allowBackgroundMusic: soundKey !== 'zero_music_sfx',
        roomToneLufs: soundKey === 'zero_music_sfx' ? -34 : -42,
        sfxDuckUnderVoiceDb: -14,
        cues: shotLinks.map((l) => ({
          shotId: l.shotId,
          timeSec: l.start,
          sfxFile: l.sfxHit,
        })),
      },
      shotBindings: shotLinks,
    },
    null,
    2
  );
}

export function buildVideoMd(project: StudioProject): string {
  const preset = getActivePreset(project.stylePreset, project.detectedStyleKey);
  const isHf = project.renderTarget === 'hyperframes';
  const lines = project.shots
    .map((s) => {
      const shaderNote = isHf ? ` | hf_shader: \`${getHyperFramesShader(s.transition).slug}\`` : '';
      return `- **${s.id}** (${s.start}s–${s.end}s) | made~: \`${s.label}\` | camera: ${s.camera} | transition: ${s.transition}${shaderNote} | seen: ${s.seen} | act: ${s.act} | story: ${s.script}`;
    })
    .join('\n');

  return `---
brand: "AvEsLuTion — REA Video"
source: "${project.fileName.replace(/"/g, '\\"')}"
render_target: "${project.renderTarget}"
hyperframes_version: "${isHf ? HYPERFRAMES_VERSION : 'none'}"
air_gapped: ${project.airGapped}
style: "${preset.name.replace(/"/g, '\\"')}"
resolution: "${project.width}x${project.height}"
duration_s: ${project.duration.toFixed(2)}
shots: ${project.shots.length}
bpm: ${project.bpm}
contrast_ratio: "${project.contrastRatio}"
mood: "${project.mood.replace(/"/g, '\\"')}"
---

# VIDEO.md — Offline Forensic Breakdown

## Overview
- **Mood:** ${project.mood}
- **Palette:** BG ${project.palette.bg}, Primary ${project.palette.primary}, Accent ${project.palette.accent}, Text ${project.palette.text}
- **Contact Sheet:** \`refs/sheets/storyboard_contact_sheet.png\`

## Timeline (\`refs/timeline.json\`)
${lines}
`;
}

/**
 * Generates either:
 * 1) A HyperFrames v0.10.4-compliant `index.html` composition (with `data-composition-id`,
 *    `data-no-timeline`, `data-duration`, `window.__hyperframes.registerFrameSource`,
 *    `data-media-start` audio element, deterministic PRNG, and vendored `assetUrl` option), OR
 * 2) A Standalone Playwright + FFmpeg Three.js WebGL `rea_3d_starter.html`.
 */
export function buildStarterHtml(project: StudioProject): string {
  const preset = getActivePreset(project.stylePreset, project.detectedStyleKey);
  const prodModeKey = getActiveProductionMode(project.productionMode, project.detectedProductionMode);
  const is25D = prodModeKey === 'parallax_25d';
  const isHf = project.renderTarget === 'hyperframes';
  const cleanShots = project.shots.map(({ thumb: _thumb, ...rest }) => ({
    ...rest,
    ...(isHf ? { shaderTransition: getHyperFramesShader(rest.transition).slug } : {}),
  }));
  const shotsJson = escapeHtmlScript(JSON.stringify(cleanShots, null, 2));
  const paletteJson = escapeHtmlScript(JSON.stringify(project.palette));
  const contrastNum = Math.max(1.5, parseFloat(project.contrastRatio) || 4.0);
  const fillIntensity = Number((2.2 / contrastNum).toFixed(2));
  const totalDur = Math.max(1, Number(project.duration.toFixed(2)));
  const slugId =
    project.fileName
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .toLowerCase() || 'rea-scene';

  const importMapTarget =
    isHf && project.airGapped
      ? './assets/vendor/three.module.min.js'
      : 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

  const bodyAttrs = isHf
    ? ` data-composition-id="${slugId}" data-start="0" data-width="${project.width}" data-height="${project.height}" data-duration="${totalDur}" data-fps="${project.targetFps}" data-no-timeline`
    : '';

  const hfAudioHook = isHf
    ? `\n  <!-- HyperFrames audio graph: always use unique id + data-media-start (never data-playback-start) -->\n  <!-- <audio id="vo-master" src="assets/audio/vo_master.wav" data-media-start="0" data-volume="1.0"></audio> -->`
    : '';

  const hfBridgeCode = isHf
    ? `
// Register seek-safe Three.js frame source with HyperFrames v${HYPERFRAMES_VERSION} (prevents 45s timeline timeout)
const hfBridge = window.__hyperframes || window.__hf;
if (hfBridge && typeof hfBridge.registerFrameSource === 'function') {
  hfBridge.registerFrameSource({
    id: '${slugId}-three',
    seek: async (tSeconds) => {
      window.__renderFrame(tSeconds);
    },
  });
}
`
    : '';

  const hfHudClassNote = isHf
    ? `if (window.__hyperframes || window.__hf || new URLSearchParams(location.search).get('capture') === '1') {\n  document.body.classList.add('capture-mode');\n}`
    : `if (new URLSearchParams(location.search).get('capture') === '1') {\n  document.body.classList.add('capture-mode');\n}`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>AvEsLuTion REA 3D Scene — ${project.fileName.replace(/</g, '&lt;')}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 100%; height: 100%; background: ${project.palette.bg}; color: ${project.palette.text}; font-family: system-ui, -apple-system, sans-serif; overflow: hidden; }
  #stage-root { position: relative; width: 100%; height: 100%; }
  #viewport { width: 100%; height: 100%; display: block; }
  /* Perf guard: no heavy backdrop-filter or large blur radii (keeps 1080p render <10s) */
  #caption {
    position: fixed; left: 8%; right: 8%; bottom: 16%;
    text-align: center; font: 800 clamp(22px, 3.8vw, 52px)/1.18 system-ui, sans-serif;
    color: ${project.palette.text};
    text-shadow: 0 3px 10px rgba(0, 0, 0, 0.85), 0 0 2px #000;
    pointer-events: none; z-index: 10;
  }
  #hud {
    position: fixed; left: 16px; right: 16px; bottom: 16px; z-index: 20;
    display: flex; align-items: center; gap: 12px; padding: 10px 14px;
    background: rgba(15, 23, 42, 0.92);
    border: 1px solid rgba(148, 163, 184, 0.25); border-radius: 10px; color: #f8fafc;
    font: 600 12px ui-monospace, monospace;
  }
  #hud button { background: ${project.palette.primary}; color: #fff; border: 0; border-radius: 6px; padding: 6px 12px; cursor: pointer; font-weight: 700; }
  #hud input[type="range"] { flex: 1; accent-color: ${project.palette.accent}; }
  body.capture-mode #hud { display: none; }
</style>
<script type="importmap">
{
  "imports": {
    "three": "${importMapTarget}"
  }
}
</script>
</head>
<body${bodyAttrs}>
<div id="stage-root"${bodyAttrs}>${hfAudioHook}
  <canvas id="viewport"></canvas>
  <div id="caption"></div>
</div>
<div id="hud">
  <button id="playBtn" type="button">Pause</button>
  <input id="scrubber" type="range" min="0" max="1000" value="0" />
  <span id="readout">0.00s / ${totalDur}s • S01</span>
</div>
<script type="module">
import * as THREE from 'three';

export const META = {
  source: ${escapeHtmlScript(JSON.stringify(project.fileName))},
  renderTarget: ${escapeHtmlScript(JSON.stringify(project.renderTarget))},
  hyperframesVersion: ${escapeHtmlScript(JSON.stringify(isHf ? HYPERFRAMES_VERSION : null))},
  style: ${escapeHtmlScript(JSON.stringify(preset.name))},
  width: ${project.width},
  height: ${project.height},
  fps: ${project.targetFps},
  duration: ${totalDur},
  contrastRatio: ${escapeHtmlScript(JSON.stringify(project.contrastRatio))}
};
export const PALETTE = ${paletteJson};
export const SHOTS = ${shotsJson};

// Deterministic Mulberry32 PRNG (never use unseeded Math.random() or Date.now() in renders)
export function seededRand(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const canvas = document.getElementById('viewport');
const captionEl = document.getElementById('caption');
const readoutEl = document.getElementById('readout');
const scrubberEl = document.getElementById('scrubber');
const playBtn = document.getElementById('playBtn');

${hfHudClassNote}

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;

const scene = new THREE.Scene();
scene.background = new THREE.Color(PALETTE.bg);
scene.fog = new THREE.FogExp2(PALETTE.bg, 0.045);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 100);

// Studio 3-point lighting calibrated to measured Key-to-Fill contrast (${project.contrastRatio})
const hemi = new THREE.HemisphereLight(PALETTE.accent, PALETTE.bg, ${fillIntensity});
scene.add(hemi);

const keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
keyLight.position.set(5, 8, 6);
keyLight.castShadow = true;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(PALETTE.accent, 1.8);
rimLight.position.set(-6, 4, -5);
scene.add(rimLight);

// Ground studio stage & perspective grid
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(40, 40),
  new THREE.MeshStandardMaterial({ color: PALETTE.bg, roughness: 0.78, metalness: 0.12 })
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -1.2;
floor.receiveShadow = true;
scene.add(floor);

const grid = new THREE.GridHelper(28, 28, PALETTE.accent, PALETTE.primary);
grid.position.y = -1.19;
grid.material.opacity = 0.25;
grid.material.transparent = true;
scene.add(grid);

// Stateless Trauma-Squared Camera Shake (Squirrel Eiserloh GDC model: shake = trauma^2, 100% seek-safe)
const IMPACTS = SHOTS.filter((s) => s.impactShake || s.camera.includes('Crash') || s.camera.includes('Dutch')).map((s) => ({
  t0: Number((s.start + (s.end - s.start) * 0.3).toFixed(2)),
  amount: 0.72,
  decay: 1.75,
}));
function detNoise(ch, x) {
  return (Math.sin(x * 1.13 + ch * 17.31) + Math.sin(x * 2.41 + ch * 31.73) * 0.5) / 1.5;
}
function getShake(t, impacts) {
  let trauma = 0;
  for (const { t0, amount, decay } of impacts) {
    if (t >= t0) trauma += Math.max(0, amount - decay * (t - t0));
  }
  const s = Math.min(1, trauma) ** 2;
  return {
    dx: 0.18 * s * detNoise(1, t * 28),
    dy: 0.24 * s * detNoise(2, t * 28),
    roll: 0.08 * s * detNoise(3, t * 24),
  };
}
const _lookMat = new THREE.Matrix4();
const _qStart = new THREE.Quaternion();
const _qTarget = new THREE.Quaternion();

${
  is25D || prodModeKey === 'hybrid_3d_2d'
    ? `// 2.5D / Hybrid 3D+2D Multi-Plane Parallax Stage (BG Z=-6, Props Z=-2, Billboard Char Z=0, FG Occluder Z=+1.5)
// 2D Billboard + Real 3D Cast Shadows: alphaTest=0.5, depthWrite=true, DoubleSide, RGBADepthPacking customDepthMaterial
const bgPlane = new THREE.Mesh(
  new THREE.PlaneGeometry(14, 18),
  new THREE.MeshStandardMaterial({ color: PALETTE.bg, roughness: 0.92, metalness: 0.04 })
);
bgPlane.position.set(0, 0.5, -6.0);
bgPlane.receiveShadow = true;
scene.add(bgPlane);

const propAnchor = new THREE.Mesh(
  new THREE.PlaneGeometry(2.6, 1.8),
  new THREE.MeshStandardMaterial({ color: PALETTE.accent, roughness: 0.65, metalness: 0.05 })
);
propAnchor.position.set(1.4, -0.35, -2.0);
propAnchor.castShadow = true;
scene.add(propAnchor);

const charGroup = new THREE.Group();
const charCutout = new THREE.Mesh(
  new THREE.PlaneGeometry(2.2, 3.6),
  new THREE.MeshStandardMaterial({
    color: PALETTE.primary,
    roughness: 0.72,
    metalness: 0.05,
    transparent: false,
    alphaTest: 0.5,
    depthWrite: true,
    side: THREE.DoubleSide,
  })
);
charCutout.castShadow = true;
charCutout.customDepthMaterial = new THREE.MeshDepthMaterial({
  depthPacking: THREE.RGBADepthPacking,
  alphaTest: 0.5,
});
charCutout.position.y = 0.2;
charGroup.add(charCutout);
charGroup.position.set(-0.3, -0.1, 0.0);
scene.add(charGroup);

// Multi-bar blurred foreground depth-gate occluder (Ancient Jar wooden gate bars / boardwalk posts at Z=+1.5)
const fgOccluder = new THREE.Group();
for (let b = -1; b <= 1; b++) {
  const bar = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 6.2, 0.25),
    new THREE.MeshStandardMaterial({ color: '#0b090c', roughness: 0.92 })
  );
  bar.position.set(b * 2.15, 0.2, 1.5);
  fgOccluder.add(bar);
}
scene.add(fgOccluder);

// Continuous Centripetal CatmullRomCurve3 2.5D/Hybrid Cinema Camera (crane altitude + deep Z travel, never flat 2% slides)
const waypoints = (SHOTS.length >= 2 ? SHOTS : [{ camera: 'Low-Angle Power Push' }, { camera: 'Orbit / Arc 35deg' }]).map((s, i) => {
  const dir = i % 2 === 0 ? -1.0 : 1.0;
  const c = (s.camera || '').toLowerCase();
  const z = c.includes('dolly-in') || c.includes('crash') || c.includes('low-angle') ? 3.6 : c.includes('dolly-out') || c.includes('truck') ? 7.0 : 5.4;
  const x = c.includes('truck') || c.includes('foreground') || c.includes('orbit') ? dir * 2.1 : dir * 0.75;
  const y = c.includes('top-down') || c.includes('orbit') ? 2.65 : c.includes('low-angle') ? 0.18 : 0.65 + (i % 3) * 0.28;
  return new THREE.Vector3(x, y, z);
});
const camCurve = new THREE.CatmullRomCurve3(waypoints, false, 'centripetal');
camCurve.arcLengthDivisions = 1000;

window.__ready = true;
window.__renderFrame = (t) => {
  const clamped = Math.max(0, Math.min(META.duration, t));
  const u = META.duration > 0 ? clamped / META.duration : 0;
  const shot = SHOTS.find((s) => clamped >= s.start && clamped < s.end) || SHOTS[SHOTS.length - 1] || { id: 'S01', script: '', camera: 'Dolly-In', start: 0, end: META.duration };
  const localP = Math.min(1, Math.max(0, (clamped - shot.start) / Math.max(0.01, shot.end - shot.start)));
  const shake = getShake(clamped, IMPACTS);

  const pos = camCurve.getPointAt(Math.min(1, Math.max(0, u)));
  camera.position.set(pos.x + shake.dx, pos.y + shake.dy, pos.z);
  camera.fov = shot.camera.includes('Crash') ? 45 - localP * 12 : shot.camera.includes('Vertigo') ? 32 + localP * 30 : 45 - Math.sin(localP * Math.PI) * 3;
  camera.updateProjectionMatrix();

  // Gimbal-safe Quaternion SLERP lookAt + Trauma roll
  _lookMat.lookAt(camera.position, new THREE.Vector3(pos.x * 0.25, 0.15, -0.5), camera.up);
  _qTarget.setFromRotationMatrix(_lookMat);
  camera.quaternion.slerpQuaternions(_qStart.copy(_qTarget), _qTarget, 1.0);
  camera.rotateZ(shake.roll + (shot.camera.includes('Dutch') ? 0.21 * localP : 0));

  // Cylindrical Y-axis billboarding keeps 2D characters upright during crane-ups
  charGroup.rotation.y = Math.atan2(camera.position.x - charGroup.position.x, camera.position.z - charGroup.position.z);

  // Zero-frozen-feel micro-life: breathing scale + subtle weight sway
  const breath = 1 + 0.018 * Math.sin(clamped * 2.2);
  charGroup.scale.set(1 / Math.sqrt(breath), breath, 1);
  charGroup.rotation.z = Math.sin(clamped * 1.4) * 0.03;
  propAnchor.position.y = -0.35 + Math.sin(clamped * 3.1) * 0.06;

  renderer.render(scene, camera);
  captionEl.textContent = shot.script || '';
  readoutEl.textContent = \`\${clamped.toFixed(2)}s / \${META.duration}s • \${shot.id} • 2.5D/Hybrid • \${shot.camera.split('(')[0].trim()}\`;
  scrubberEl.value = String(Math.round(u * 1000));
};`
    : `// Hero 3D sculptural assembly (replace with your vendored GLB via window.__hyperframes.assetUrl)
const heroGroup = new THREE.Group();
const coreMesh = new THREE.Mesh(
  new THREE.BoxGeometry(1.5, 1.5, 1.5),
  new THREE.MeshStandardMaterial({ color: PALETTE.primary, roughness: 0.32, metalness: 0.45 })
);
coreMesh.castShadow = true;
heroGroup.add(coreMesh);

const haloRing = new THREE.Mesh(
  new THREE.TorusGeometry(1.55, 0.07, 18, 64),
  new THREE.MeshStandardMaterial({ color: PALETTE.accent, emissive: PALETTE.accent, emissiveIntensity: 0.45, roughness: 0.2 })
);
haloRing.rotation.x = Math.PI * 0.35;
heroGroup.add(haloRing);
scene.add(heroGroup);

// Continuous Centripetal CatmullRomCurve3 camera path across shots (C1 momentum carryover)
const waypoints = (SHOTS.length >= 2 ? SHOTS : [{ camera: 'Dolly-In' }, { camera: 'Orbit' }]).map((s, i) => {
  const angle = (i / Math.max(2, SHOTS.length)) * Math.PI * 1.4 - 0.6;
  const dist = s.camera.includes('Dolly-In') || s.camera.includes('Crash') ? 3.8 : s.camera.includes('Dolly-Out') ? 7.2 : 5.4;
  const height = s.camera.includes('Tilt') ? 2.4 : s.camera.includes('Pedestal') ? 0.5 : 1.4;
  return new THREE.Vector3(Math.sin(angle) * dist, height, Math.cos(angle) * dist);
});
const camCurve = new THREE.CatmullRomCurve3(waypoints, false, 'centripetal');
camCurve.arcLengthDivisions = 1000;

window.__ready = true;
window.__renderFrame = (t) => {
  const clamped = Math.max(0, Math.min(META.duration, t));
  const u = META.duration > 0 ? clamped / META.duration : 0;
  const shot = SHOTS.find((s) => clamped >= s.start && clamped < s.end) || SHOTS[SHOTS.length - 1] || { id: 'S01', script: '', camera: 'Static', start: 0, end: META.duration };
  const localP = Math.min(1, Math.max(0, (clamped - shot.start) / Math.max(0.01, shot.end - shot.start)));
  const shake = getShake(clamped, IMPACTS);

  const pos = camCurve.getPointAt(Math.min(1, Math.max(0, u)));
  camera.position.set(pos.x + shake.dx, pos.y + shake.dy, pos.z);
  const targetFov = shot.camera.includes('Dolly-In') || shot.camera.includes('Crash') ? 45 - localP * 9 : 45 + Math.sin(localP * Math.PI) * 3;
  camera.fov = targetFov;
  camera.updateProjectionMatrix();

  // Gimbal-safe Quaternion SLERP lookAt + Trauma-Squared roll
  _lookMat.lookAt(camera.position, new THREE.Vector3(0, 0.15, 0), camera.up);
  _qTarget.setFromRotationMatrix(_lookMat);
  camera.quaternion.slerpQuaternions(_qStart.copy(_qTarget), _qTarget, 1.0);
  camera.rotateZ(shake.roll);

  heroGroup.rotation.y = clamped * 0.75;
  heroGroup.position.y = Math.sin(clamped * 2.2) * 0.16;
  haloRing.rotation.z = -clamped * 1.1;

  renderer.render(scene, camera);
  captionEl.textContent = shot.script || '';
  readoutEl.textContent = \`\${clamped.toFixed(2)}s / \${META.duration}s • \${shot.id} • \${shot.camera.split('(')[0].trim()}\`;
  scrubberEl.value = String(Math.round(u * 1000));
};`
}
${hfBridgeCode}
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  window.__renderFrame(curTime);
});

let playing = !document.body.classList.contains('capture-mode');
let curTime = 0;
let lastTs = 0;
playBtn.addEventListener('click', () => { playing = !playing; playBtn.textContent = playing ? 'Pause' : 'Play'; });
scrubberEl.addEventListener('input', (e) => { curTime = (Number(e.target.value) / 1000) * META.duration; window.__renderFrame(curTime); });

function tick(ts) {
  if (!lastTs) lastTs = ts;
  const dt = Math.min(0.1, (ts - lastTs) / 1000);
  lastTs = ts;
  if (playing) {
    curTime = (curTime + dt) % META.duration;
    window.__renderFrame(curTime);
  }
  requestAnimationFrame(tick);
}
window.__renderFrame(0);
if (!document.body.classList.contains('capture-mode')) {
  requestAnimationFrame(tick);
}
<\/script>
</body>
</html>`;
}

export function buildHyperFramesPackageJson(project: StudioProject): string {
  const pkgName =
    project.fileName
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .toLowerCase() || 'aveslution-rea-project';

  return JSON.stringify(
    {
      name: `rea-${pkgName}`,
      version: '1.0.0',
      private: true,
      type: 'module',
      engines: {
        node: `>=${HYPERFRAMES_MIN_NODE}`,
      },
      scripts: {
        'setup:offline': 'bash scripts/setup_offline.sh',
        preview: 'HYPERFRAMES_NO_TELEMETRY=1 DO_NOT_TRACK=1 hyperframes preview',
        play: 'HYPERFRAMES_NO_TELEMETRY=1 DO_NOT_TRACK=1 hyperframes play',
        tts: 'HYPERFRAMES_NO_TELEMETRY=1 hyperframes tts VO_SCRIPT_CLEAN_TEMPLATE.txt',
        transcribe: 'HYPERFRAMES_NO_TELEMETRY=1 hyperframes transcribe assets/audio/vo_master.wav',
        check: 'HYPERFRAMES_NO_TELEMETRY=1 PRODUCER_RESTRICT_PAGE_NETWORK=true hyperframes lint && HYPERFRAMES_NO_TELEMETRY=1 PRODUCER_RESTRICT_PAGE_NETWORK=true hyperframes check',
        snapshot: 'HYPERFRAMES_NO_TELEMETRY=1 PRODUCER_RESTRICT_PAGE_NETWORK=true hyperframes snapshot',
        render: 'bash scripts/render_and_mux.sh',
      },
      dependencies: {
        hyperframes: HYPERFRAMES_VERSION,
        '@hyperframes/shader-transitions': HYPERFRAMES_VERSION,
        three: '0.170.0',
      },
    },
    null,
    2
  );
}

export function buildOfflineSetupSh(project: StudioProject): string {
  return `#!/usr/bin/env bash
set -euo pipefail
# AvEsLuTion — REA Video x HyperFrames v${HYPERFRAMES_VERSION} One-Time Air-Gap Setup
# Requires: Node.js >= ${HYPERFRAMES_MIN_NODE} and FFmpeg >= 5.0

export HYPERFRAMES_NO_TELEMETRY=1
export DO_NOT_TRACK=1

echo "[1/5] Installing pinned local packages (hyperframes@${HYPERFRAMES_VERSION}, three)..."
npm install

echo "[2/5] Permanently disabling PostHog telemetry..."
npx --no-install hyperframes telemetry disable || true

echo "[3/5] Pre-caching chrome-headless-shell locally (~2.3x faster than system Chromium)..."
npx --no-install hyperframes browser ensure

echo "[4/5] Pre-caching local AI models (Kokoro-82M TTS, Parakeet/whisper.cpp, u2net_human_seg)..."
npx --no-install hyperframes models

echo "[5/5] Vendoring Three.js locally into assets/vendor/ for 100% air-gapped renders..."
mkdir -p assets/vendor assets/audio out
cp node_modules/three/build/three.module.min.js assets/vendor/three.module.min.js

echo "Air-gap setup complete! Disconnect from the internet and run: npm run render"
echo "Target format: ${project.width}x${project.height} @ ${project.targetFps}fps (${project.duration.toFixed(1)}s)"
`;
}

export function buildPipelineSh(project: StudioProject): string {
  if (project.renderTarget === 'hyperframes') {
    const netLock = project.airGapped ? 'true' : 'false';
    return `#!/usr/bin/env bash
set -euo pipefail
# AvEsLuTion — REA Video x HyperFrames v${HYPERFRAMES_VERSION} 4-Stage Offline Pipeline
# Skip HeyGen Cloud/Pro ($25/mo) — runs 100% locally via chrome-headless-shell + FFmpeg

export HYPERFRAMES_NO_TELEMETRY=1
export DO_NOT_TRACK=1
export PRODUCER_RESTRICT_PAGE_NETWORK=${netLock}

# STAGE 2 (Optional Gate 1 Audio): Local Kokoro-82M TTS + Parakeet/whisper.cpp word timestamps
if [ -f "VO_SCRIPT_CLEAN.txt" ]; then
  echo "[Stage 2] Synthesizing local Kokoro-82M voiceover + word timestamps..."
  npx --no-install hyperframes tts VO_SCRIPT_CLEAN.txt --output assets/audio/vo_master.wav
  npx --no-install hyperframes transcribe assets/audio/vo_master.wav --output assets/audio/transcript.json
fi

# STAGE 4A: Automated Offline QA Critique Gate (runtime errors, overlap, WCAG contrast, 9:16 safe zones, blank_span)
echo "[Stage 4A] Running HyperFrames lint, check & QA contact-sheet snapshot..."
npx --no-install hyperframes lint index.html
npx --no-install hyperframes check index.html
npx --no-install hyperframes snapshot index.html --output out/qa_contact_sheet.png

# STAGE 4B: GPU-Accelerated Local Render (NVENC / VideoToolbox / AMF / VAAPI / QSV)
# For Docker builds, pass --shm-size=512m and use: npx --no-install hyperframes render --docker
echo "[Stage 4B] Rendering ${project.width}x${project.height} @ ${project.targetFps}fps via GPU..."
mkdir -p out
npx --no-install hyperframes render index.html --gpu --output out/final_video.mp4

echo "Done! Preview or tweak locally anytime via: npm run preview (port 3002)"
`;
  }

  return `#!/usr/bin/env bash
set -euo pipefail
# AvEsLuTion — REA Video Standalone Playwright + FFmpeg mux script
FPS=${project.targetFps}
WIDTH=${project.width}
HEIGHT=${project.height}

mkdir -p out
ffmpeg -y -framerate "$FPS" -i out/frames/frame_%05d.png -i assets/audio/master_mix.wav \\
  -vf "scale=\${WIDTH}:\${HEIGHT}:flags=lanczos" \\
  -c:v libx264 -crf 18 -pix_fmt yuv420p -c:a aac -b:a 192k -shortest \\
  out/final_video.mp4
echo "Rendered out/final_video.mp4 (\${WIDTH}x\${HEIGHT} @ \${FPS}fps)"
`;
}

export function buildNewStoryPrompt(project: StudioProject, story: StoryConfig): string {
  const preset = getActivePreset(project.stylePreset, project.detectedStyleKey);
  const prodModeKey = getActiveProductionMode(project.productionMode, project.detectedProductionMode);
  const prodMode = PRODUCTION_MODES[prodModeKey];
  const soundKey = getActiveSoundGrammar(project.soundGrammar, project.detectedSoundGrammar);
  const soundGrammar = SOUND_GRAMMARS[soundKey];
  const stylePrefix = buildGlobalStylePrefix(project);
  const isHf = project.renderTarget === 'hyperframes';
  const is25D = prodModeKey === 'parallax_25d' || prodModeKey === 'hybrid_3d_2d';
  const metrics = computeStoryMetrics(project, story);
  const topic = story.topic.trim() || 'Untitled 3D Story';
  const hook = story.hook.trim();
  const notes = story.notes.trim();
  const cont = CONTINUITY_MODES[story.continuity] || CONTINUITY_MODES.spline_momentum;

  const camSet =
    [...new Set(project.shots.map((x) => x.camera))].slice(0, 6).join(', ') ||
    'Dolly-In, Truck, Orbit, Crash Zoom';
  const transSet =
    [...new Set(project.shots.map((x) => x.transition))].slice(0, 5).join(', ') ||
    'Match-on-Action, Whip-Pan Blur, Dolly-Through';
  const shaderSet = [
    ...new Set(project.shots.map((x) => getHyperFramesShader(x.transition).slug)),
  ].join(', ');

  const modeStep = isHf
    ? story.agent === 'demo_first'
      ? `Build a 12-second HyperFrames v${HYPERFRAMES_VERSION} QA clip first, run \`npx hyperframes check && npx hyperframes snapshot\`, verify against \`refs/sheets/storyboard_contact_sheet.png\`, then extend to full duration and run \`npx hyperframes render --gpu\`.`
      : `Build the offline HyperFrames v${HYPERFRAMES_VERSION} composition (\`index.html\` + Three.js \`registerFrameSource\` + \`@hyperframes/shader-transitions\`), run \`npx hyperframes lint && npx hyperframes check && npx hyperframes snapshot\` to verify zero overlaps/WCAG/safe-zone/blank_span issues, then render via \`npx hyperframes render --gpu\`.`
    : story.agent === 'demo_first'
    ? 'Build a 12-second QA demo first, verify frames against `refs/sheets/storyboard_contact_sheet.png`, then extend to full duration.'
    : story.agent === 'general'
    ? 'Deliver: (1) single-file deterministic Three.js HTML scene (`window.__renderFrame(t)`), and (2) FFmpeg render + VO mux commands.'
    : 'Use `threejs-skills` (`three@0.186`), `shot-director`, and `webapp-testing` to build the full deterministic Three.js scene, run a 2 fps Playwright QA contact-sheet critique against `refs/sheets/storyboard_contact_sheet.png`, fix defects, then render full frames and mux with the VO audio into MP4.';

  const gate1TtsHint = isHf
    ? ` (ready for offline Kokoro-82M TTS via \`npx hyperframes tts VO_SCRIPT_CLEAN.txt && npx hyperframes transcribe\`)`
    : ` (ready to paste directly into ElevenLabs / TTS)`;

  const assetManifestGateLines = is25D
    ? `
3. Output **\`CHARACTER_BIBLE.md\` (\`CHAR_01\`…\`CHAR_M\`)**: Lock immutable Face/Body DNA, Outfit DNA, and poses for \`#00FF00\` chroma-key cutouts.
4. Output **\`SCENE_SETS_PROMPTS.md\` (\`BG_01\`…\`BG_N\`)** (strictly empty sets, ZERO characters, wide parallax headroom) + **\`PROP_ANCHORS.md\` (\`PROP_01\`…\`PROP_K\`)** (literal visual cutouts for every concrete noun/number spoken in the VO) + **\`SFX_HIT_MAP.md\`**.`
    : '';

  const voGateSection =
    story.voGate === 'vo_only'
      ? `## MANDATORY GATE 1 — CLEAN VOICEOVER SCRIPT & ASSET MANIFEST FIRST (DO NOT WRITE CODE YET)
1. Output **\`VO_SCRIPT_CLEAN.txt\`**: 100% pure spoken narration ONLY (~${metrics.targetWords || 130} words for ${story.duration}s, ${story.lang}). Strictly NO timestamps, NO shot numbers, NO [SFX] tags, NO stage directions${gate1TtsHint}.
2. Output **\`VO_TIMED_BEAT_SHEET.md\`**: Map each spoken sentence (1 sentence = 1 shot) to exact estimated timestamps, \`BG_ID\` / \`CHAR_ID\` / \`PROP_ID\` or \`seen\` props, Scene Recipe, \`act\` motion, \`shot-director\` camera move, and connecting bridge.${assetManifestGateLines}
3. **STOP HERE** and wait for my approval before generating assets or scene code.`
      : story.voGate === 'video_from_vo'
      ? `## GATE 2 — BUILD SCENE LOCKED TO APPROVED VOICEOVER
Use the approved clean VO script (or attached \`vo_master.wav\` + \`transcript.json\` word timestamps) in the Notes below as the master clock. Sync every shot cut, caption pop, SFX hit, and camera bridge to exact spoken beat timestamps.`
      : `## MANDATORY 2-GATE WORKFLOW (CLEAN VO & MANIFEST FIRST, THEN ASSETS & VIDEO)
### GATE 1 — GENERATE CLEAN VO SCRIPT & AUTONOMOUS MANIFEST, THEN STOP FOR APPROVAL
Before generating images or scene code:
1. Write **\`VO_SCRIPT_CLEAN.txt\`**: 100% clean spoken narration ONLY (~${metrics.targetWords || 130} words for ${story.duration}s in ${story.lang}). Zero timestamps, zero scene labels, zero bracketed [SFX] or camera cues${gate1TtsHint}.
2. Write **\`VO_TIMED_BEAT_SHEET.md\`**: Table linking each spoken sentence (1 sentence = 1 picture) to its timestamp window, scene assets (\`seen\`), Scene Recipe, motion (\`act\`), camera move, connecting bridge, and SFX hit.${assetManifestGateLines}
3. **STOP AND ASK FOR MY APPROVAL** (so I can confirm the script or run offline Kokoro-82M TTS + Parakeet/whisper.cpp transcription).

### GATE 2 — AUTONOMOUS ASSET GENERATION (BATCHES OF 6) & VIDEO BUILD (ONLY AFTER GATE 1 APPROVAL)
Once I reply "Approved" (or attach the VO audio/transcript), lock all shot timings to the approved VO and execute the production pipeline below.`;

  const productionBlock = is25D
    ? `## 3. AUTONOMOUS 2.5D PARALLAX & ASSET GENERATION PROTOCOL (COPY THE GRAMMAR, NEVER THE VIDEO)
- **Production Mode:** ${prodMode.name} (\`${prodMode.zDepthSpec}\`)
- **\`GLOBAL_STYLE_PREFIX\` (reuse verbatim on EVERY generated image):**
  > ${stylePrefix}
- **Batch-of-6 Generation Discipline:** Generate Empty Background Sets (\`BG_XX.png\` — strictly ZERO people/text), Chroma-Key \`#00FF00\` Character Cutouts (\`CHAR_XX_POSE.png\`), and Chroma-Key \`#00FF00\` Literal Prop Cutouts (\`PROP_XX.png\`) in strict **batches of 6** (see \`GEMINI_AUTONOMOUS_DIRECTOR.md\` & \`assets/ASSET_MANIFEST_TEMPLATE.json\`).
- **Zero-Frozen-Feel Micro-Life:** Never let cutouts sit static; drive breathing scale (\`1 + 0.018 * sin(t * 2.2)\`), subtle weight sway (\`sin(t * 1.4) * 0.03\`), and continuous Z-depth camera parallax across every cut.
- **12 Reusable Scene Recipes:** ${SCENE_RECIPES.slice(0, 6).join(', ')}, ${SCENE_RECIPES.slice(6).join(', ')}.`
    : `## 3. SMOOTH SCENE TRANSITION & CAMERA CONTINUITY LAWS (NO RAGGED TELEPORT CUTS)
- **Production Mode:** ${prodMode.name}
- **Active Continuity Mode:** ${cont.name}
- **Mandatory Connecting Camera Rule:** ${cont.rule}
- **Three.js Continuity Checklist:**
  1. Use \`THREE.CatmullRomCurve3(waypoints, false, 'centripetal')\` + \`getPointAt(u)\` for smooth multi-shot camera & \`lookAt\` splines.
  2. Enforce **C1 velocity handoff** across shot cuts (exit motion vector of Shot N continues into Shot N+1).
  3. Anchor \`lookAt\` eye-trace on the same screen-space zone across transitions and obey the 180-degree spatial axis rule.
  4. Apply smooth \`MathUtils.smootherstep\` FOV ramps + \`camera.updateProjectionMatrix()\` and 180°/360° sub-frame shutter blur on whip-pans/portals.`;

  const hfExecutionBlock = isHf
    ? `- **Render Target:** HyperFrames v${HYPERFRAMES_VERSION} Offline Project (Apache-2.0, zero cloud credits)
- **Mandatory Authoring Contract:**
  1. Set \`data-composition-id\`, \`data-start="0"\`, \`data-width\`, \`data-height\`, \`data-duration\`, \`data-fps\`, AND \`data-no-timeline\` on the root composition (prevents the 45-second \`window.__timelines\` timeout trap).
  2. Register Three.js via \`window.__hyperframes.registerFrameSource\` + deterministic \`window.__renderFrame(t)\` with seeded PRNG (no unseeded \`Math.random()\` or \`Date.now()\`).
  3. Wire audio with unique \`id\` + \`data-media-start\` (never \`data-playback-start\`); mark audio-bearing video with \`data-has-audio="true"\`.
  4. Map shot transitions to \`@hyperframes/shader-transitions\` WebGL shaders: \`${shaderSet || 'cinematic-zoom, whip-pan, cross-warp-morph'}\`.
  5. Avoid heavy \`backdrop-filter\` or large \`filter: blur()\` radii; vendor Three.js & fonts via \`window.__hyperframes.assetUrl("assets/...")\`.
  6. Run offline QA & render with \`HYPERFRAMES_NO_TELEMETRY=1 PRODUCER_RESTRICT_PAGE_NETWORK=${project.airGapped ? 'true' : 'false'}\`: \`npx hyperframes lint && npx hyperframes check && npx hyperframes snapshot && npx hyperframes render --gpu\`.`
    : `- **Render Target:** Standalone Playwright + FFmpeg
- **Deterministic Contract:** Render purely from timestamp \`t\` via \`window.__renderFrame(t)\`.`;

  const packContentsDesc = isHf
    ? '`index.html` (HyperFrames v' + HYPERFRAMES_VERSION + ' composition), `GEMINI_AUTONOMOUS_DIRECTOR.md`, `assets/ASSET_MANIFEST_TEMPLATE.json`, `package.json`, `scripts/setup_offline.sh`, `scripts/render_and_mux.sh`, `spec/STYLE_SPEC.md`, `VIDEO.md`, `refs/sheets/storyboard_contact_sheet.png`, and `refs/timeline.json`'
    : '`GEMINI_AUTONOMOUS_DIRECTOR.md`, `assets/ASSET_MANIFEST_TEMPLATE.json`, `spec/STYLE_SPEC.md`, `VIDEO.md`, `refs/sheets/storyboard_contact_sheet.png`, `refs/timeline.json`, and `src/rea_3d_starter.html`';

  return `I have attached my AvEsLuTion REA Studio style pack (\`rea_style_pack.zip\`, containing ${packContentsDesc}).

## OBJECTIVE: NEW STORY IN 1-OF-1 LOCKED REFERENCE STYLE
Create a **brand-new video** on the topic below while keeping the visual look, lighting, pacing, camera language, and sound grammar **1-of-1 identical** to \`${project.fileName}\`. Replace 100% of the reference story — keep 100% of the visual & editing DNA.

${voGateSection}

## 1. NEW STORY BRIEF
- **Topic / Title:** ${topic}
- **Production Mode:** ${prodMode.name}
- **Target Duration:** ${story.duration}s (${metrics.targetShots} shots @ ~${metrics.secPerShot}s/shot, matching ref ${metrics.refCpm} CPM)
- **Clean VO Budget:** ${metrics.targetWords ? `~${metrics.targetWords} spoken words (${metrics.audioPlan})` : metrics.audioPlan}
- **Sound Grammar Lock:** ${soundGrammar.name} — ${soundGrammar.rule}
- **Format:** ${metrics.aspect} (${metrics.resolution}) @ ${project.targetFps} fps
- **Language & Captions:** ${story.lang}
- **Tone & Pacing:** ${story.tone}
- **0–3s Hook:** ${hook || "Design an immediate 0–3s visual + curiosity hook matching the reference's opening energy."}
${notes ? `- **Approved VO / Story Beats / Facts:** ${notes}\n` : ''}
## 2. LOCKED STYLE DNA (FROM ATTACHED PACK)
- **Archetype / Shader:** ${preset.name} — ${preset.shader}
- **Color Palette:** BG \`${project.palette.bg}\` | Primary \`${project.palette.primary}\` | Accent \`${project.palette.accent}\` | Text \`${project.palette.text}\`
- **Lighting & Contrast:** ${project.mood} | Key-to-Fill \`${project.contrastRatio}\`
- **Camera Vocabulary (\`shot-director\`):** ${camSet}
- **Connecting Bridges:** ${transSet}${isHf ? ` (HyperFrames WebGL shaders: \`${shaderSet || 'cinematic-zoom, whip-pan'}\`)` : ''}
- **2D Captions:** ${preset.captions}
- **Audio BPM:** ${project.bpm ? project.bpm + ' BPM' : 'Zero-Music / Dry VO'}

${productionBlock}

## 4. CINEMA CAMERA CHOREOGRAPHY & ANTI-FLAT-SLIDESHOW LAWS (GATE 2)
- **Anti-Flat-Slideshow Rule:** Strictly FORBID timid 2–5% frontal Ken Burns slides. Every shot must deliver real 3D spatial depth: combine **360° hero crane orbits** (\`-10° -> -44°\` pitch), **foreground depth-gate occlusion** (blurred wooden bars, arches, or foreground shoulders at \`Z = +1.8\` in front of moving subjects), **circular reflection / pupil match-cut portals**, and **X-ray \`-90°\` top-down cutaways or underground strata cross-sections** with stateless Trauma² shake.
- **Camera Duty Cycle Target:** Keep camera moving >= ${VIRAL_DUTY_CYCLE_TARGET}% of runtime (currently ${computeCameraDutyCycle(project.shots).dutyCyclePct}% in \`assets/CAMERA_RIGS_DSL.json\`). Sync movement beats to exact spoken words (WhisperX / Silero VAD forced alignment).
- **2.5D/3D Craft Locks:** Hold ~${RICKS_SHADOW_BUDGET_PCT}% warm-gray directional shadow budget (avoid muddy global bloom haze); use cylindrical Y-axis billboarding (\`atan2(dx, dz)\`) + \`customDepthMaterial\` (\`RGBADepthPacking\`) + \`alphaTest: 0.5\`; swap multi-angle 2D sprites past 45° orbit; prevent 2D-in-3D "ice skating" by matching 1s pose cadence during fast orbits; use \`Quaternion.slerpQuaternions\` on crane orbits and stateless Trauma-Squared shake (\`shake = trauma²\`) on impact beats.
- **Offline Render Engine Options (11.5x faster than MoviePy):** Use \`index.html\` (HyperFrames Chromium \`seek(t)\`), \`scripts/render_25d_opencv.py\` (OpenCV 4.11 + NumPy + FFmpeg pipe), or \`scripts/batch_factory.sh\` (parallel chunked batching + zero-re-encode \`ffmpeg -f concat -c copy\` + 2-pass \`-14 LUFS / -1.0 dBTP\` linear \`loudnorm\`).
- **Scene Continuity:** ${cont.name}
- **3D Engine & Assets:** ${story.engine}
${hfExecutionBlock}
- **Workflow:** ${modeStep}
`;
}

export function getExportFiles(
  project: StudioProject,
  story?: StoryConfig
): Record<ExportFileKey, { name: string; content: string; mime: string }> {
  const isHf = project.renderTarget === 'hyperframes';
  return {
    styleSpec: { name: 'STYLE_SPEC.md', content: buildStyleSpecMd(project), mime: 'text/markdown' },
    videoMd: { name: 'VIDEO.md', content: buildVideoMd(project), mime: 'text/markdown' },
    geminiDirector: {
      name: 'GEMINI_AUTONOMOUS_DIRECTOR.md',
      content: buildGeminiAutonomousDirectorMd(project, story),
      mime: 'text/markdown',
    },
    assetManifest: {
      name: 'ASSET_MANIFEST_TEMPLATE.json',
      content: buildAssetManifestTemplateJson(project, story),
      mime: 'application/json',
    },
    cameraRigsDsl: {
      name: 'CAMERA_RIGS_DSL.json',
      content: buildCameraChoreographyJson(project),
      mime: 'application/json',
    },
    starterHtml: {
      name: isHf ? 'index.html' : 'rea_3d_starter.html',
      content: buildStarterHtml(project),
      mime: 'text/html',
    },
    opencvRenderPy: {
      name: 'render_25d_opencv.py',
      content: buildOfflineOpenCvRenderPy(project),
      mime: 'text/x-python',
    },
    batchFactorySh: {
      name: 'batch_factory.sh',
      content: buildBatchFactorySh(project, story),
      mime: 'text/x-shellscript',
    },
    pipelineSh: {
      name: 'render_and_mux.sh',
      content: buildPipelineSh(project),
      mime: 'text/x-shellscript',
    },
    hyperframesPkg: {
      name: 'package.json',
      content: buildHyperFramesPackageJson(project),
      mime: 'application/json',
    },
    offlineSetupSh: {
      name: 'setup_offline.sh',
      content: buildOfflineSetupSh(project),
      mime: 'text/x-shellscript',
    },
  };
}

// --- ZERO-DEPENDENCY STORE-MODE ZIP WRITER + STORE & DEFLATE ZIP READER ---

const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export interface ZipEntryInput {
  name: string;
  data: string | Uint8Array;
}

export function createZipBytes(entries: ZipEntryInput[]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const { name, data } of entries) {
    const nameBytes = enc.encode(name);
    const body = data instanceof Uint8Array ? data : enc.encode(data);
    const crc = crc32(body);

    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);
    lh.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lh.setUint16(8, 0, true); // Store
    lh.setUint32(14, crc, true);
    lh.setUint32(18, body.length, true);
    lh.setUint32(22, body.length, true);
    lh.setUint16(26, nameBytes.length, true);
    parts.push(new Uint8Array(lh.buffer), nameBytes, body);

    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true);
    ch.setUint16(4, 20, true);
    ch.setUint16(6, 20, true);
    ch.setUint16(8, 0x0800, true);
    ch.setUint16(10, 0, true);
    ch.setUint32(16, crc, true);
    ch.setUint32(20, body.length, true);
    ch.setUint32(24, body.length, true);
    ch.setUint16(28, nameBytes.length, true);
    ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), nameBytes);

    offset += 30 + nameBytes.length + body.length;
  }

  const cdSize = central.reduce((a, b) => a + b.length, 0);
  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0, 0x06054b50, true);
  eocd.setUint16(8, entries.length, true);
  eocd.setUint16(10, entries.length, true);
  eocd.setUint32(12, cdSize, true);
  eocd.setUint32(16, offset, true);

  const all = [...parts, ...central, new Uint8Array(eocd.buffer)];
  const totalLen = all.reduce((a, b) => a + b.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const chunk of all) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out;
}

export function createZipBlob(entries: ZipEntryInput[]): Blob {
  const bytes = createZipBytes(entries);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer], { type: 'application/zip' });
}

export function buildPackZipEntries(
  project: StudioProject,
  story: StoryConfig,
  contactSheetPngBytes: Uint8Array
): ZipEntryInput[] {
  const files = getExportFiles(project, story);
  const isHf = project.renderTarget === 'hyperframes';

  const baseEntries: ZipEntryInput[] = [
    { name: 'spec/STYLE_SPEC.md', data: files.styleSpec.content },
    { name: 'VIDEO.md', data: files.videoMd.content },
    { name: 'GEMINI_AUTONOMOUS_DIRECTOR.md', data: files.geminiDirector.content },
    { name: 'assets/ASSET_MANIFEST_TEMPLATE.json', data: files.assetManifest.content },
    { name: 'assets/CAMERA_RIGS_DSL.json', data: files.cameraRigsDsl.content },
    { name: 'refs/sheets/storyboard_contact_sheet.png', data: contactSheetPngBytes },
    { name: 'refs/timeline.json', data: buildTimelineManifestJson(project, story) },
    {
      name: isHf ? 'index.html' : 'src/rea_3d_starter.html',
      data: files.starterHtml.content,
    },
    { name: 'scripts/render_25d_opencv.py', data: files.opencvRenderPy.content },
    { name: 'scripts/batch_factory.sh', data: files.batchFactorySh.content },
    { name: 'scripts/render_and_mux.sh', data: files.pipelineSh.content },
    { name: 'NEW_STORY_PROMPT.md', data: buildNewStoryPrompt(project, story) },
    {
      name: 'VO_SCRIPT_CLEAN_TEMPLATE.txt',
      data: isHf
        ? 'Paste your approved Gate 1 clean spoken narration here (zero timestamps, zero [SFX] tags), then save as VO_SCRIPT_CLEAN.txt and run: npm run render\n'
        : 'Paste your approved Gate 1 clean spoken narration here (zero timestamps, zero [SFX] tags) before running TTS / Gate 2 3D render.\n',
    },
  ];

  if (isHf) {
    baseEntries.push(
      { name: 'package.json', data: files.hyperframesPkg.content },
      { name: 'scripts/setup_offline.sh', data: files.offlineSetupSh.content }
    );
  }

  return baseEntries;
}

async function inflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    const copy = new Uint8Array(compressed.byteLength);
    copy.set(compressed);
    writer.write(copy);
    writer.close();
    const reader = ds.readable.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.length;
    }
    const result = new Uint8Array(total);
    let pos = 0;
    for (const c of chunks) {
      result.set(c, pos);
      pos += c.length;
    }
    return result;
  }
  throw new Error('Deflate decompression is not supported in this runtime.');
}

export interface ParsedZipPack {
  fileName: string;
  width: number;
  height: number;
  duration: number;
  targetFps: number;
  bpm: number;
  mood: string;
  contrastRatio: string;
  edgeDensity: number;
  flatRatio: number;
  detectedStyleKey: StylePresetKey;
  detectedProductionMode: ProductionMode;
  productionMode: ProductionModeSelection;
  detectedSoundGrammar: SoundGrammar;
  soundGrammar: SoundGrammarSelection;
  renderTarget: RenderTarget;
  airGapped: boolean;
  palette: PaletteColors;
  shots: ShotItem[];
  story?: Partial<StoryConfig>;
}

/**
 * Parses a ZIP archive via its Central Directory (supporting BOTH Store=0 and Deflate=8,
 * as well as data-descriptor ZIPs created by macOS Finder, Windows Explorer, and Python).
 */
export async function parseZipArchive(bytes: Uint8Array): Promise<Record<string, Uint8Array>> {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dec = new TextDecoder();

  let eocdPos = -1;
  const searchStart = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= searchStart; i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos < 0) {
    throw new Error('Invalid ZIP file: End of Central Directory not found.');
  }

  const totalEntries = dv.getUint16(eocdPos + 10, true);
  const cdOffset = dv.getUint32(eocdPos + 16, true);

  const files: Record<string, Uint8Array> = {};
  let pos = cdOffset;

  for (let i = 0; i < totalEntries; i++) {
    if (pos + 46 > bytes.length || dv.getUint32(pos, true) !== 0x02014b50) break;
    const compMethod = dv.getUint16(pos + 10, true);
    const compSize = dv.getUint32(pos + 20, true);
    const nameLen = dv.getUint16(pos + 28, true);
    const extraLen = dv.getUint16(pos + 30, true);
    const commentLen = dv.getUint16(pos + 32, true);
    const localOffset = dv.getUint32(pos + 42, true);

    const name = dec.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith('/')) continue;
    if (localOffset + 30 > bytes.length || dv.getUint32(localOffset, true) !== 0x04034b50) {
      continue;
    }

    const lhNameLen = dv.getUint16(localOffset + 26, true);
    const lhExtraLen = dv.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + lhNameLen + lhExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compSize);

    if (compMethod === 0) {
      files[name] = rawSlice;
    } else if (compMethod === 8) {
      files[name] = await inflateRaw(rawSlice);
    }
  }

  return files;
}

export function buildTimelineManifestJson(project: StudioProject, story: StoryConfig): string {
  const preset = getActivePreset(project.stylePreset, project.detectedStyleKey);
  const activeProdMode = getActiveProductionMode(
    project.productionMode,
    project.detectedProductionMode
  );
  const activeSound = getActiveSoundGrammar(project.soundGrammar, project.detectedSoundGrammar);
  return JSON.stringify(
    {
      schemaVersion: 4,
      fileName: project.fileName,
      renderTarget: project.renderTarget,
      hyperframesVersion: project.renderTarget === 'hyperframes' ? HYPERFRAMES_VERSION : null,
      airGapped: project.airGapped,
      style: preset.name,
      detectedStyleKey: project.detectedStyleKey,
      detectedProductionMode: project.detectedProductionMode,
      productionMode: project.productionMode,
      activeProductionMode: activeProdMode,
      detectedSoundGrammar: project.detectedSoundGrammar,
      soundGrammar: project.soundGrammar,
      activeSoundGrammar: activeSound,
      globalStylePrefixSeed: buildGlobalStylePrefix(project),
      width: project.width,
      height: project.height,
      duration: project.duration,
      targetFps: project.targetFps,
      bpm: project.bpm,
      mood: project.mood,
      contrastRatio: project.contrastRatio,
      edgeDensity: project.edgeDensity,
      flatRatio: project.flatRatio,
      palette: project.palette,
      shots: project.shots.map((s) => ({
        ...s,
        shaderTransition: getHyperFramesShader(s.transition).slug,
      })),
      story,
    },
    null,
    2
  );
}

export async function parseStylePackZip(
  bytes: Uint8Array,
  fallbackName = 'imported_pack.zip'
): Promise<ParsedZipPack> {
  const files = await parseZipArchive(bytes);
  const timelineKey = Object.keys(files).find((k) => k.endsWith('timeline.json'));
  if (!timelineKey) {
    throw new Error('Could not find refs/timeline.json inside ZIP archive.');
  }

  const dec = new TextDecoder();
  const parsed = JSON.parse(dec.decode(files[timelineKey]));

  const width = Number(parsed.width) || 1080;
  const height = Number(parsed.height) || 1920;
  const duration = Number(parsed.duration) || 12;
  const bpm = Number(parsed.bpm) || 0;
  const edgeDensity = Number(parsed.edgeDensity) || 0.14;
  const flatRatio = Number(parsed.flatRatio) || 0.4;
  const shots: ShotItem[] = Array.isArray(parsed.shots)
    ? parsed.shots.map((s: Partial<ShotItem>, i: number) => ({
        id: s.id || 'S' + String(i + 1).padStart(2, '0'),
        start: Number(s.start) || 0,
        end: Number(s.end) || Number(s.start || 0) + 2,
        script: s.script || `Beat ${i + 1}`,
        seen: s.seen || '3D hero subject + environment',
        act: s.act || 'Continuous motion',
        camera: s.camera || 'Static Lock (FOV 45)',
        rigId: s.rigId || inferRigIdFromCameraString(s.camera || 'Static Lock (FOV 45)', s.transition || ''),
        impactShake: Boolean(s.impactShake),
        label: s.label || 'cg_3d',
        transition: s.transition || 'Match-on-Action (C1 Velocity Carryover)',
        recipe: s.recipe || suggestSceneRecipe(s.camera || 'Static Lock (FOV 45)', i, parsed.shots.length),
        thumb: s.thumb || '',
      }))
    : [];

  const validStyleKeys: StylePresetKey[] = ['zelva', 'rick', 'vox', 'pixel', 'roblox', 'zack', 'fern'];
  const detectedStyleKey: StylePresetKey = validStyleKeys.includes(parsed.detectedStyleKey)
    ? parsed.detectedStyleKey
    : autoClassifyStyle(width, height, duration, shots.length, 95, bpm, edgeDensity, flatRatio);

  const validProdModes: ProductionMode[] = ['pure_3d', 'parallax_25d', 'hybrid_3d_2d'];
  const detectedProductionMode: ProductionMode = validProdModes.includes(
    parsed.detectedProductionMode
  )
    ? parsed.detectedProductionMode
    : detectProductionMode(edgeDensity, flatRatio, detectedStyleKey);
  const productionMode: ProductionModeSelection =
    parsed.productionMode === 'auto' || validProdModes.includes(parsed.productionMode)
      ? parsed.productionMode
      : 'auto';

  const validSounds: SoundGrammar[] = ['zero_music_sfx', 'beat_synced_bgm', 'ambient_doc'];
  const detectedSoundGrammar: SoundGrammar = validSounds.includes(parsed.detectedSoundGrammar)
    ? parsed.detectedSoundGrammar
    : bpm === 0
    ? 'zero_music_sfx'
    : 'beat_synced_bgm';
  const soundGrammar: SoundGrammarSelection =
    parsed.soundGrammar === 'auto' || validSounds.includes(parsed.soundGrammar)
      ? parsed.soundGrammar
      : 'auto';

  const renderTarget: RenderTarget =
    parsed.renderTarget === 'standalone' ? 'standalone' : 'hyperframes';

  return {
    fileName: parsed.fileName || fallbackName,
    width,
    height,
    duration,
    targetFps: Number(parsed.targetFps) || 30,
    bpm,
    mood: parsed.mood || 'High-Contrast Studio',
    contrastRatio: parsed.contrastRatio || '4.2:1',
    edgeDensity,
    flatRatio,
    detectedStyleKey,
    detectedProductionMode,
    productionMode,
    detectedSoundGrammar,
    soundGrammar,
    renderTarget,
    airGapped: typeof parsed.airGapped === 'boolean' ? parsed.airGapped : true,
    palette: {
      bg: parsed.palette?.bg || '#0f172a',
      primary: parsed.palette?.primary || '#2563eb',
      accent: parsed.palette?.accent || '#60a5fa',
      text: parsed.palette?.text || '#f8fafc',
    },
    shots,
    story: parsed.story,
  };
}
