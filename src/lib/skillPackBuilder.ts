import {
  PRODUCTION_MODES,
  SkillEngineTarget,
  SOUND_GRAMMARS,
  StoryConfig,
  StudioProject,
  StylePresetKey,
} from '../types/studio';
import {
  getActivePreset,
  getActiveProductionMode,
  getActiveSoundGrammar,
  getContrastRatio,
  hexToRgb,
} from './forensics';
import {
  computeCameraDutyCycle,
  inferRigIdFromCameraString,
  RICKS_SHADOW_BUDGET_PCT,
} from './cameraRigs';
import {
  buildInkbeatPlanSrcPy,
  buildInkbeatTimingsJson,
  buildInkbeatVoScriptTxt,
  InkbeatStyleDNA,
  mapForensicsToInkbeatDNA,
} from './inkbeatStyleMapper';
import { createZipBlob } from './pack';

export interface SkillZipEntry {
  name: string;
  data: Uint8Array;
}

function srgbLuminance([r, g, b]: [number, number, number]): number {
  const lin = [r, g, b].map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

export const CORE_PARAMETERIZED_SCRIPTS = [
  'reference_scout.py',
  'alpha_clean.py',
  'cinema_fx.py',
  'audio_engine.py',
  'engine.py',
] as const;

export const EXPECTED_ENGINE_COUNT = 14;

/** Disallowed MIME / artifact extensions rejected by Gemini Skill Uploader */
const DISALLOWED_FILE_PATTERNS: RegExp[] = [
  /\.sha256$/i,
  /\.pyc$/i,
  /\.pyo$/i,
  /\.exe$/i,
  /\.dll$/i,
  /\.so$/i,
  /\.ds_store$/i,
  /(^|\/)__pycache__(\/|$)/i,
];

/** IP / Trademark & Creator brand scrub rules for clean, policy-safe Global Style Prefixes */
const IP_SCRUB_RULES: Array<{ pattern: RegExp; replacement: string; label: string }> = [
  { pattern: /\bzelva\s+studio\b/gi, replacement: 'retro hand-inked editorial studio', label: 'Zelva Studio' },
  { pattern: /\bzelva\b/gi, replacement: 'retro hand-inked editorial', label: 'Zelva' },
  { pattern: /\bzack\s+d\.?\s*films\b/gi, replacement: 'photoreal 3D science explainer', label: 'Zack D. Films' },
  { pattern: /\bzack\s+d\b/gi, replacement: 'photoreal 3D explainer', label: 'Zack D' },
  { pattern: /\bricks?\s+clips\b/gi, replacement: 'hybrid 3D-world 2D-character', label: 'Ricks Clips' },
  { pattern: /\bvox\s+media\b/gi, replacement: 'editorial documentary motion', label: 'Vox Media' },
  { pattern: /\bvox\b/gi, replacement: 'editorial motion-graphics', label: 'Vox' },
  { pattern: /\broblox\b/gi, replacement: 'stylized blocky toy-world', label: 'Roblox' },
  { pattern: /\bfern\b/gi, replacement: 'moody low-poly noir', label: 'Fern' },
  { pattern: /\bpixar\b/gi, replacement: 'soft-shaded stylized 3D', label: 'Pixar' },
  { pattern: /\bdisney\b/gi, replacement: 'classic theatrical animated', label: 'Disney' },
  { pattern: /\bstudio\s+ghibli\b/gi, replacement: 'painterly hand-drawn pastoral', label: 'Studio Ghibli' },
  { pattern: /\bghibli\b/gi, replacement: 'painterly hand-drawn', label: 'Ghibli' },
  { pattern: /\bmarvel\b/gi, replacement: 'high-contrast comic cinematic', label: 'Marvel' },
  { pattern: /\bnintendo\b/gi, replacement: 'vibrant arcade stylized', label: 'Nintendo' },
  { pattern: /\bminecraft\b/gi, replacement: 'voxel block-world', label: 'Minecraft' },
  { pattern: /\blego\b/gi, replacement: 'plastic brick-built', label: 'Lego' },
  { pattern: /\bsimpsons\b/gi, replacement: 'bold-outline satirical cartoon', label: 'Simpsons' },
  { pattern: /\bsouth\s+park\b/gi, replacement: 'cut-paper flat-shaded satire', label: 'South Park' },
];

export interface SkillPackPreflightCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface StyleDnaConfig {
  schemaVersion: string;
  skillSlug: string;
  styleArchetype: string;
  productionMode: string;
  soundGrammar: string;
  canvas: {
    width: number;
    height: number;
    fps: number;
    durationSec: number;
  };
  palette: {
    bgHex: string;
    primaryHex: string;
    accentHex: string;
    textHex: string;
    bgRgb: [number, number, number];
    primaryRgb: [number, number, number];
    accentRgb: [number, number, number];
    textRgb: [number, number, number];
    wcagContrast: number;
  };
  lighting: {
    setLuminanceFloor: number;
    shadowBudgetPct: number;
    contrastRatio: string;
    mood: string;
  };
  captions: {
    fillRgb: [number, number, number];
    strokeRgb: [number, number, number];
    strokePx: number;
    fontSizePx: number;
    safeYRatio: number;
    maxWordsPerPop: number;
  };
  pacing: {
    cpm: number;
    avgShotSec: number;
    cameraDutyCyclePct: number;
    defaultZoomRange: [number, number];
    preferredTransitions: string[];
  };
  audio: {
    bpm: number;
    allowBackgroundMusic: boolean;
    targetLufs: number;
    truePeakDb: number;
    voWordsPerSec: number;
  };
  chromaKey: {
    keyHex: string;
    keyRgb: [number, number, number];
    despillStrength: number;
    featherPx: number;
  };
  forensics: {
    edgeDensity: number;
    flatRatio: number;
    referenceFile: string;
  };
  globalStylePrefix: string;
  scrubbedIpCount: number;
}

export interface CompiledSkillFile {
  path: string;
  shortName: string;
  content: string;
  sha256: string;
  bytes: number;
}

export interface CompiledSkillPack {
  slug: string;
  zipFileName: string;
  engineTarget: SkillEngineTarget;
  config: StyleDnaConfig;
  inkbeatDna?: InkbeatStyleDNA;
  files: CompiledSkillFile[];
  entries: SkillZipEntry[];
  integrityText: string;
  preflight: SkillPackPreflightCheck[];
  allPassed: boolean;
  scrubbedIpTerms: string[];
}

const ARCHETYPE_NEUTRAL_SLUG: Record<StylePresetKey, string> = {
  zelva: 'retro-ink-25d',
  rick: 'hybrid-3d-2d-story',
  vox: 'editorial-motion-doc',
  zack: 'photoreal-3d-explainer',
  fern: 'noir-lowpoly-3d',
  pixel: 'kinetic-arcade-25d',
  roblox: 'blocky-toyworld-3d',
};

export function sanitizeIpStyleText(input: string): {
  sanitized: string;
  scrubbedTerms: string[];
} {
  let out = input;
  const scrubbed: string[] = [];
  for (const rule of IP_SCRUB_RULES) {
    if (rule.pattern.test(out)) {
      scrubbed.push(rule.label);
      out = out.replace(rule.pattern, rule.replacement);
    }
    rule.pattern.lastIndex = 0;
  }
  return {
    sanitized: out.replace(/\s{2,}/g, ' ').trim(),
    scrubbedTerms: Array.from(new Set(scrubbed)),
  };
}

export function buildSkillSlug(
  project: StudioProject,
  customSlug?: string,
  engineTarget: SkillEngineTarget = 'v43_chibi'
): string {
  const raw = (customSlug || '').trim();
  const suffix = engineTarget === 'inkbeat_3d_dual' ? 'inkbeat-3d' : 'v43';
  const base = raw
    ? raw
    : `aveslution-${ARCHETYPE_NEUTRAL_SLUG[getActivePreset(project.stylePreset, project.detectedStyleKey).key] || 'style-dna'}-${suffix}`;

  const cleaned = sanitizeIpStyleText(base)
    .sanitized.toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 56);

  return cleaned || `aveslution-rea-style-${suffix}`;
}

export function buildStyleDnaConfig(
  project: StudioProject,
  story?: StoryConfig,
  customSlug?: string,
  engineTarget: SkillEngineTarget = 'v43_chibi'
): { config: StyleDnaConfig; scrubbedIpTerms: string[] } {
  const preset = getActivePreset(project.stylePreset, project.detectedStyleKey);
  const prodMode = getActiveProductionMode(project.productionMode, project.detectedProductionMode);
  const soundGrammar = getActiveSoundGrammar(project.soundGrammar, project.detectedSoundGrammar);
  const slug = buildSkillSlug(project, customSlug, engineTarget);

  const bgRgb = hexToRgb(project.palette.bg);
  const primaryRgb = hexToRgb(project.palette.primary);
  const accentRgb = hexToRgb(project.palette.accent);
  const textRgb = hexToRgb(project.palette.text);
  const wcag = getContrastRatio(project.palette.bg, project.palette.text);

  const bgLuma = srgbLuminance(bgRgb);
  const setLuminanceFloor = Number(Math.max(0.08, Math.min(0.32, bgLuma + 0.09)).toFixed(3));

  const shotCount = Math.max(1, project.shots.length);
  const durationSec = Number(Math.max(1, project.duration).toFixed(2));
  const cpm = Number(((shotCount / durationSec) * 60).toFixed(1));
  const avgShotSec = Number((durationSec / shotCount).toFixed(2));
  const duty = computeCameraDutyCycle(project.shots);

  const uniqueTransitions = Array.from(
    new Set(project.shots.map((s) => s.transition).filter(Boolean))
  ).slice(0, 4);

  const rawPrefix = [
    preset.stylePrefixHint,
    `Shader/surface: ${preset.shader}`,
    `Lighting: ${preset.lightingDesc} (${project.contrastRatio} contrast, ${RICKS_SHADOW_BUDGET_PCT}% shadow budget)`,
    `Locked palette: BG ${project.palette.bg}, Primary ${project.palette.primary}, Accent ${project.palette.accent}, Text ${project.palette.text}`,
    'Zero embedded text, zero watermarks, clean silhouettes optimized for mobile framing.',
  ].join('. ');

  const { sanitized: globalStylePrefix, scrubbedTerms: prefixScrubbed } =
    sanitizeIpStyleText(rawPrefix);
  const { sanitized: safeMood, scrubbedTerms: moodScrubbed } = sanitizeIpStyleText(project.mood);
  const { sanitized: safeRefSpace, scrubbedTerms: refScrubbed } = sanitizeIpStyleText(
    project.fileName.replace(/[_]+/g, ' ')
  );
  const safeReferenceFile = safeRefSpace.replace(/\s+/g, '_');

  const voRateRaw = story?.audio ? Number(story.audio.split('|')[0]) : 2.6;
  const voWordsPerSec = Number.isFinite(voRateRaw) && voRateRaw > 0 ? voRateRaw : 2.6;
  const scrubbedIpTerms = Array.from(
    new Set([...prefixScrubbed, ...moodScrubbed, ...refScrubbed])
  );

  const config: StyleDnaConfig = {
    schemaVersion: '4.3-rea',
    skillSlug: slug,
    styleArchetype: ARCHETYPE_NEUTRAL_SLUG[preset.key] || preset.key,
    productionMode: prodMode,
    soundGrammar,
    canvas: {
      width: project.width || 1080,
      height: project.height || 1920,
      fps: project.targetFps || 30,
      durationSec,
    },
    palette: {
      bgHex: project.palette.bg,
      primaryHex: project.palette.primary,
      accentHex: project.palette.accent,
      textHex: project.palette.text,
      bgRgb,
      primaryRgb,
      accentRgb,
      textRgb,
      wcagContrast: wcag,
    },
    lighting: {
      setLuminanceFloor,
      shadowBudgetPct: RICKS_SHADOW_BUDGET_PCT,
      contrastRatio: project.contrastRatio || '4.6:1',
      mood: safeMood,
    },
    captions: {
      fillRgb: accentRgb,
      strokeRgb: [10, 12, 18],
      strokePx: 5,
      fontSizePx: 64,
      safeYRatio: 0.72,
      maxWordsPerPop: 4,
    },
    pacing: {
      cpm,
      avgShotSec,
      cameraDutyCyclePct: duty.dutyCyclePct,
      defaultZoomRange: prodMode === 'parallax_25d' ? [1.0, 1.22] : [1.0, 1.16],
      preferredTransitions:
        uniqueTransitions.length > 0
          ? uniqueTransitions
          : ['Match-on-Action (C1 Velocity Carryover)', 'Whip-Pan Blur Bridge (360° Shutter)'],
    },
    audio: {
      bpm: soundGrammar === 'zero_music_sfx' ? 0 : project.bpm || 120,
      allowBackgroundMusic: soundGrammar !== 'zero_music_sfx',
      targetLufs: -14.0,
      truePeakDb: -1.0,
      voWordsPerSec,
    },
    chromaKey: {
      keyHex: '#00FF00',
      keyRgb: [0, 255, 0],
      despillStrength: 0.65,
      featherPx: 2,
    },
    forensics: {
      edgeDensity: Number((project.edgeDensity || 0.14).toFixed(4)),
      flatRatio: Number((project.flatRatio || 0.42).toFixed(4)),
      referenceFile: safeReferenceFile,
    },
    globalStylePrefix,
    scrubbedIpCount: scrubbedIpTerms.length,
  };

  return { config, scrubbedIpTerms };
}

export function buildSampleStoryboardJson(
  project: StudioProject,
  story?: StoryConfig
): string {
  const safeTopic = sanitizeIpStyleText(story?.topic || 'Untitled Viral Story').sanitized;
  return JSON.stringify(
    {
      schemaVersion: '4.3-rea',
      topic: safeTopic,
      durationSec: project.duration,
      fps: project.targetFps,
      shots: project.shots.map((s) => ({
        id: s.id,
        start: s.start,
        end: s.end,
        script: sanitizeIpStyleText(s.script).sanitized,
        seen: sanitizeIpStyleText(s.seen).sanitized,
        act: sanitizeIpStyleText(s.act).sanitized,
        camera: s.camera,
        rigId: s.rigId || inferRigIdFromCameraString(s.camera, s.transition),
        transition: s.transition,
        recipe: s.recipe || 'Hero Story Beat',
        impactShake: Boolean(s.impactShake),
      })),
    },
    null,
    2
  );
}

export function buildSkillMd(
  project: StudioProject,
  config: StyleDnaConfig,
  story?: StoryConfig
): string {
  const prodLabel = sanitizeIpStyleText(
    PRODUCTION_MODES[
      getActiveProductionMode(project.productionMode, project.detectedProductionMode)
    ].name
  ).sanitized;
  const soundLabel = sanitizeIpStyleText(
    SOUND_GRAMMARS[getActiveSoundGrammar(project.soundGrammar, project.detectedSoundGrammar)].name
  ).sanitized;
  const safeTopic = sanitizeIpStyleText(story?.topic || 'New Stylized Short').sanitized;

  const description = sanitizeIpStyleText(
    `Offline data-driven v4.3 video factory skill minted by AvEsLuTion REA (${config.styleArchetype}, ${config.productionMode}, ${config.pacing.cpm} CPM, ${config.pacing.cameraDutyCyclePct}% camera duty cycle). Runs 14 parameterized Python engines using assets/style_dna_config.json.`
  ).sanitized;

  return `---
name: ${config.skillSlug}
description: "${description.replace(/"/g, "'")}"
allowed-tools:
  - Bash
  - Read
  - Write
  - Edit
  - Glob
---

# ${config.skillSlug} — Runnable Offline Video Factory Skill

> Auto-minted by **AvEsLuTion REA Studio** (100% offline forensic extraction · v4.3 14-Engine Python Runtime).

## 1. IP-Sanitized Global Style Prefix (Mandatory on Every Asset Prompt)

\`\`\`text
${config.globalStylePrefix}
\`\`\`

## 2. Forensic Style DNA Lock (\`assets/style_dna_config.json\`)

- **Production Mode:** ${prodLabel} (\`${config.productionMode}\`)
- **Sound Grammar:** ${soundLabel} (\`${config.soundGrammar}\` · BGM allowed: \`${config.audio.allowBackgroundMusic}\` · BPM: \`${config.audio.bpm}\`)
- **Canvas & Pacing:** ${config.canvas.width}x${config.canvas.height} @ ${config.canvas.fps} fps · ${config.pacing.cpm} CPM (${config.pacing.avgShotSec}s/shot) · **${config.pacing.cameraDutyCyclePct}% active camera motion**
- **Locked Palette:** BG \`${config.palette.bgHex}\` · Primary \`${config.palette.primaryHex}\` · Accent \`${config.palette.accentHex}\` · Text \`${config.palette.textHex}\` (WCAG ${config.palette.wcagContrast}:1)
- **Lighting & Shadow Budget:** Set luminance floor \`${config.lighting.setLuminanceFloor}\` · Warm-gray shadow budget \`${config.lighting.shadowBudgetPct}%\`
- **Anti-Flat-Slideshow Camera Standard:** Never use timid 2–5% Ken Burns slides; combine 360° crane orbits (\`-10° -> -44°\`), blurred foreground depth-gate occluders (\`Z=+1.8\`), circular reflection/iris match-cuts, X-ray \`-90°\` top-down cutaways, and stateless Trauma² collapse shake.
- **Sample Story Brief:** ${safeTopic}

## 3. Runnable 14-Engine Offline Pipeline

All 5 core scripts accept \`--style-config assets/style_dna_config.json\` (and gracefully fall back to the built-in v4.3 defaults):

\`\`\`bash
# 1. Validate storyboard pacing & >=75% active camera motion
python3 scripts/storyboard_compiler.py \\
  --style-config assets/style_dna_config.json \\
  --storyboard assets/sample_storyboard.json

# 2. Generate IP-safe batched asset prompts (max 6 per batch) + audit local sets
python3 scripts/asset_planner.py --style-config assets/style_dna_config.json
python3 scripts/reference_scout.py --style-config assets/style_dna_config.json

# 3. Clean #00FF00 character & prop cutouts to transparent RGBA PNGs
python3 scripts/alpha_clean.py --style-config assets/style_dna_config.json

# 4. Build kinetic captions, VO timing sheet, and audio mastering plan (-14 LUFS)
python3 scripts/caption_engine.py --style-config assets/style_dna_config.json
python3 scripts/tts_bridge.py --style-config assets/style_dna_config.json
python3 scripts/audio_engine.py --style-config assets/style_dna_config.json

# 5. Render deterministic frames directly into FFmpeg stdin + run QA audit
python3 scripts/engine.py \\
  --style-config assets/style_dna_config.json \\
  --storyboard assets/sample_storyboard.json \\
  --out out/final_video.mp4
python3 scripts/qa_auditor.py --style-config assets/style_dna_config.json
python3 scripts/contact_sheet.py --style-config assets/style_dna_config.json
\`\`\`

## 4. Bundled 14-Engine Inventory

- \`scripts/style_loader.py\` — Deep-merges \`assets/style_dna_config.json\` over v4.3 fallback defaults.
- \`scripts/reference_scout.py\` — Audits local sets for luminance floor & 23% shadow budget.
- \`scripts/alpha_clean.py\` — \`#00FF00\` chroma-key despill & alpha feathering.
- \`scripts/cinema_fx.py\` — 16-rig camera math, Trauma-Squared impact shake, whip-pan & rack-focus.
- \`scripts/audio_engine.py\` — Sound grammar lock + 2-pass linear \`-14 LUFS / -1.0 dBTP\` mastering.
- \`scripts/engine.py\` — Main multi-plane 2.5D/3D FFmpeg stdin pipe renderer.
- \`scripts/storyboard_compiler.py\`, \`scripts/asset_planner.py\`, \`scripts/caption_engine.py\`, \`scripts/tts_bridge.py\`, \`scripts/transition_fx.py\`, \`scripts/qa_auditor.py\`, \`scripts/contact_sheet.py\`, \`scripts/batch_runner.py\`.
`;
}

export function buildInkbeatSkillMd(
  project: StudioProject,
  config: StyleDnaConfig,
  dna: InkbeatStyleDNA,
  story?: StoryConfig
): string {
  const prodLabel = sanitizeIpStyleText(
    PRODUCTION_MODES[
      getActiveProductionMode(project.productionMode, project.detectedProductionMode)
    ].name
  ).sanitized;
  const soundLabel = sanitizeIpStyleText(
    SOUND_GRAMMARS[getActiveSoundGrammar(project.soundGrammar, project.detectedSoundGrammar)].name
  ).sanitized;
  const safeTopic = sanitizeIpStyleText(story?.topic || 'New Inkbeat 3D Toon Short').sanitized;

  const description = sanitizeIpStyleText(
    `Offline Inkbeat 3D Toon dual-engine video skill minted by AvEsLuTion REA Studio (${dna.camera_grammar.mode}, ${dna.camera_grammar.target_beats_per_min} beats/min, 0 hard cuts, -14 LUFS). Includes both zero-install Python 3D Toon renderer and Remotion 4 / React Three Fiber WebGL core.`
  ).sanitized;

  return `---
name: ${config.skillSlug}
description: "${description.replace(/"/g, "'")}"
allowed-tools:
  - Bash
  - Read
  - Write
  - Edit
  - Glob
---

# ${config.skillSlug} — Inkbeat 3D Toon Dual-Engine Skill Pack

> Auto-minted by **AvEsLuTion REA Studio** (100% offline forensic extraction · Remotion 4 R3F WebGL + Offline Python 3D Toon Dual Backend).

## 1. IP-Sanitized Global Style Prefix

\`\`\`text
${config.globalStylePrefix}
\`\`\`

## 2. Mapped Inkbeat Style DNA (\`assets/inkbeat_style_dna.json\`)

- **Production Mode:** ${prodLabel} (\`${dna.production_mode}\`)
- **Sound Grammar & Mastering:** ${soundLabel} · Music \`${dna.audio_master.music_db_under_vo} dB\` under VO (\`${dna.audio_master.duck_db} dB\` ducking) · SFX peak \`${dna.audio_master.sfx_peak_under_vo_db} dB\` · Master \`${dna.audio_master.loudnorm_lufs} LUFS / ${dna.audio_master.true_peak_dbtp} dBTP\`
- **Canvas & Camera Grammar:** ${dna.canvas.width}x${dna.canvas.height} @ ${dna.canvas.fps} fps · Mode \`${dna.camera_grammar.mode}\` · **${dna.camera_grammar.target_beats_per_min} beats/min target** · **${dna.camera_grammar.hard_cuts} hard cuts** · Continuous drift \`${dna.camera_grammar.drift_push_pct_per_sec}%/s\` push + \`${dna.camera_grammar.arc_deg_per_sec} deg/s\` arc · Beat duration \`${dna.camera_grammar.beat_duration_frames}\` frames · \`${dna.camera_grammar.subsamples_motion_blur}x\` 180° shutter motion blur
- **Ink & Surface Spec:** Set ink \`${dna.ink_and_surface.ink_px}px\` · Character inverted-hull ink \`${dna.ink_and_surface.char_hull_ink_px}px\` · Texture energy floor \`>= ${dna.ink_and_surface.texture_energy_min}\` · CIE L* target \`>= ${dna.qa_gate.l_mean_min}\`
- **Caption Safe Geometry:** \`${Math.round(dna.captions.y_fraction * 100)}% H\` baseline · Faces framed at \`${Math.round(dna.captions.face_y_range[0] * 100)}–${Math.round(dna.captions.face_y_range[1] * 100)}% H\` · \`${dna.captions.font_family}\` \`${dna.captions.font_px_1080}px\` (\`${dna.captions.lead_frames}\` frames early, lowercase, max \`${dna.captions.max_words}\` words)
- **Sample Story Brief:** ${safeTopic}

## 3. Fast Offline Python Sandbox Pipeline (Zero WebGL Required)

\`\`\`bash
# Gate 1 -> Compile word-anchored plan.json & src/plan.gen.ts from vo/timings.json
python3 plan/plan_src.py vo/timings.json src/plan.gen.ts

# Master 48kHz VO + ducked music + SFX to -14 LUFS / -1 dBTP
python3 build_audio.py

# Render 6-shot look-dev contact sheet, then full 4x motion-blurred video
python3 inkbeat_render.py lookdev
python3 inkbeat_render.py render out/picture.mp4

# Deterministic QA Gates (zero flicker stride, 56±4 beats/min, 0 hard cuts, L* >= 50)
python3 scripts/flicker.py out/picture.mp4
python3 scripts/analyze_pacing.py out/picture.mp4 --fps ${dna.canvas.fps}
\`\`\`

## 4. Full WebGL Remotion 4 / React Three Fiber Path

\`\`\`bash
npm install
python3 scripts/gpu_lock.py -- npx remotion still src/index.ts Demo out/demo.jpg --gl=angle --timeout=240000
python3 scripts/gpu_lock.py -- npx remotion render build DemoSub out/sub.mp4 --gl=angle --timeout=240000
ffmpeg -y -i out/sub.mp4 -vf "tmix=frames=4:weights='1 1 1 1',select='eq(mod(n\\,4)\\,3)',setpts=N/${dna.canvas.fps}/TB" -r ${dna.canvas.fps} out/picture_r3f.mp4
\`\`\`

## 5. Bundled Dual-Engine Inventory

- \`assets/inkbeat_style_dna.json\` — Forensic Style DNA (6 act moods, ink widths, camera grammar, audio & caption locks).
- \`plan/plan_src.py\`, \`vo/script.txt\`, \`vo/timings.json\` — Gate 1 word-anchored script, timings, shot moods, and camera beats.
- \`inkbeat_render.py\`, \`build_audio.py\` — Offline Python 3D Toon renderer & deterministic 48kHz \`-14 LUFS\` audio master.
- \`scripts/flicker.py\`, \`scripts/analyze_pacing.py\`, \`scripts/gpu_lock.py\` — Automated flicker stride detector, pacing/L* analyzer, and GPU render lock.
- \`src/inkbeat/\` — Remotion 4 / R3F toon core (\`Character3D.tsx\`, \`Inked.tsx\`, \`handProps.tsx\`, \`View.tsx\`, \`PostFX.tsx\`, \`LookRig.tsx\`, \`captions.tsx\`, \`castLight.tsx\`, \`frame.tsx\`, \`kit.tsx\`, \`liquid.tsx\`, \`sky.tsx\`, \`glow.tsx\`, \`components.tsx\`).
`;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto API (crypto.subtle) is required to compute SHA-256 checksums.');
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function validateYamlFrontmatter(skillMd: string): { valid: boolean; reason: string } {
  if (!skillMd.startsWith('---\n')) {
    return { valid: false, reason: 'Missing opening YAML frontmatter (---)' };
  }
  const endIdx = skillMd.indexOf('\n---\n', 4);
  if (endIdx < 0) {
    return { valid: false, reason: 'Missing closing YAML frontmatter delimiter (---)' };
  }
  const fm = skillMd.slice(4, endIdx);
  const hasName = /^name:\s+[a-z0-9][a-z0-9-]{1,62}$/m.test(fm);
  const hasDesc = /^description:\s+.+/m.test(fm);
  const hasTools = /^allowed-tools:\s*$/m.test(fm);
  if (!hasName || !hasDesc || !hasTools) {
    return {
      valid: false,
      reason: `Frontmatter missing required fields (name=${hasName}, description=${hasDesc}, allowed-tools=${hasTools})`,
    };
  }
  return { valid: true, reason: 'Valid YAML frontmatter (name, description, allowed-tools)' };
}

export function evaluateSkillPackPreflight(
  slug: string,
  files: CompiledSkillFile[],
  integrityText: string,
  engineTarget: SkillEngineTarget = 'v43_chibi'
): SkillPackPreflightCheck[] {
  const skillMdFile = files.find((f) => f.path === `${slug}/SKILL.md`);
  const configFile =
    files.find((f) => f.path === `${slug}/assets/inkbeat_style_dna.json`) ||
    files.find((f) => f.path === `${slug}/assets/style_dna_config.json`);

  // 1. Valid YAML Frontmatter
  const fmCheck = skillMdFile
    ? validateYamlFrontmatter(skillMdFile.content)
    : { valid: false, reason: `Missing ${slug}/SKILL.md` };

  // 2. Clean Root Folder Structure
  const allInsideRoot =
    files.length > 0 &&
    files.every(
      (f) =>
        f.path.startsWith(`${slug}/`) &&
        !f.path.includes('..') &&
        !f.path.startsWith('/')
    );
  const rootPassed = Boolean(skillMdFile && allInsideRoot);

  // 3. Zero Disallowed MIME Extensions (.sha256, .pyc, etc.)
  const disallowed = files
    .map((f) => f.path)
    .filter((p) => DISALLOWED_FILE_PATTERNS.some((re) => re.test(p)));
  const mimePassed = disallowed.length === 0;

  // 4. IP-Sanitized Prefix Check (zero trademark leaks in SKILL.md or Style DNA JSON)
  const ipTextToAudit = `${skillMdFile?.content || ''}\n${configFile?.content || ''}`;
  const remainingLeaks = IP_SCRUB_RULES.filter((r) => {
    const hit = r.pattern.test(ipTextToAudit);
    r.pattern.lastIndex = 0;
    return hit;
  }).map((r) => r.label);
  const ipPassed = remainingLeaks.length === 0;

  // 5. Engine Vault Contract (v4.3 14-Engine Python Vault OR Inkbeat 3D Dual Vault)
  let engineLabel = '14-Engine Vault';
  let enginesPassed = false;
  let engineDetail = '';

  if (engineTarget === 'inkbeat_3d_dual') {
    engineLabel = 'Inkbeat Dual Vault';
    const requiredInkbeat = [
      'assets/inkbeat_style_dna.json',
      'plan/plan_src.py',
      'inkbeat_render.py',
      'build_audio.py',
      'scripts/flicker.py',
      'scripts/analyze_pacing.py',
      'scripts/gpu_lock.py',
      'src/inkbeat/core/View.tsx',
      'src/inkbeat/post/PostFX.tsx',
      'src/inkbeat/character/Character3D.tsx',
    ];
    const missing = requiredInkbeat.filter(
      (rel) => !files.some((f) => f.path === `${slug}/${rel}`)
    );
    const r3fCount = files.filter(
      (f) => f.path.startsWith(`${slug}/src/inkbeat/`) && f.path.endsWith('.tsx')
    ).length;
    const pyCount = files.filter((f) => f.path.endsWith('.py')).length;
    enginesPassed = missing.length === 0 && r3fCount >= 10 && pyCount >= 6;
    engineDetail = enginesPassed
      ? `${pyCount} Python/QA scripts + ${r3fCount} Remotion R3F modules + word-anchored plan_src.py`
      : `Missing Inkbeat core files: ${missing.join(', ') || `r3f=${r3fCount}, py=${pyCount}`}`;
  } else {
    const pyFiles = files.filter(
      (f) => f.path.startsWith(`${slug}/scripts/`) && f.path.endsWith('.py')
    );
    const missingCore = CORE_PARAMETERIZED_SCRIPTS.filter((scriptName) => {
      const found = pyFiles.find((f) => f.path === `${slug}/scripts/${scriptName}`);
      return !found || !found.content.includes('--style-config');
    });
    enginesPassed = pyFiles.length === EXPECTED_ENGINE_COUNT && missingCore.length === 0;
    engineDetail = enginesPassed
      ? `${pyFiles.length}/${EXPECTED_ENGINE_COUNT} Python engines · 5 core scripts support --style-config`
      : `Expected ${EXPECTED_ENGINE_COUNT} engines (got ${pyFiles.length}); missing --style-config in: ${missingCore.join(', ') || 'none'}`;
  }

  // 6. SHA-256 Integrity Manifest Check (INTEGRITY_SHA256.txt covers all non-manifest files)
  const manifestLines = integrityText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^[a-f0-9]{64}\s{2}.+$/.test(l));
  const expectedHashedCount = files.filter((f) => f.path !== `${slug}/INTEGRITY_SHA256.txt`).length;
  const shaPassed = manifestLines.length === expectedHashedCount && expectedHashedCount > 0;

  return [
    {
      id: 'yaml-frontmatter',
      label: 'YAML Frontmatter',
      passed: fmCheck.valid,
      detail: fmCheck.reason,
    },
    {
      id: 'root-structure',
      label: 'Clean Skill Root',
      passed: rootPassed,
      detail: rootPassed
        ? `Single root ${slug}/SKILL.md (${files.length} files)`
        : 'Files must live cleanly under a single <slug>/ root folder',
    },
    {
      id: 'mime-allowlist',
      label: 'Gemini MIME Gate',
      passed: mimePassed,
      detail: mimePassed
        ? 'Zero .sha256, .pyc, or disallowed binary files'
        : `Disallowed files detected: ${disallowed.join(', ')}`,
    },
    {
      id: 'ip-sanitizer',
      label: 'IP-Safe Style Prefix',
      passed: ipPassed,
      detail: ipPassed
        ? 'Zero studio/IP brand leaks in SKILL.md & Style DNA JSON'
        : `Unscrubbed IP terms found: ${remainingLeaks.join(', ')}`,
    },
    {
      id: 'python-vault',
      label: engineLabel,
      passed: enginesPassed,
      detail: engineDetail,
    },
    {
      id: 'sha256-integrity',
      label: 'Web Crypto SHA-256',
      passed: shaPassed,
      detail: shaPassed
        ? `INTEGRITY_SHA256.txt verified across ${manifestLines.length} artifacts`
        : `Manifest mismatch (${manifestLines.length}/${expectedHashedCount} files hashed)`,
    },
  ];
}

export async function compileSkillPack(
  project: StudioProject,
  story: StoryConfig | undefined,
  engineFiles: Record<string, string>,
  customSlug?: string,
  engineTarget: SkillEngineTarget = 'v43_chibi'
): Promise<CompiledSkillPack> {
  const encoder = new TextEncoder();
  const { config, scrubbedIpTerms } = buildStyleDnaConfig(
    project,
    story,
    customSlug,
    engineTarget
  );
  const slug = config.skillSlug;

  let rawFiles: Array<{ relPath: string; shortName: string; content: string }>;
  let inkbeatDna: InkbeatStyleDNA | undefined;

  if (engineTarget === 'inkbeat_3d_dual') {
    inkbeatDna = mapForensicsToInkbeatDNA(project, story);
    const skillMd = buildInkbeatSkillMd(project, config, inkbeatDna, story);
    const dnaJson = JSON.stringify(inkbeatDna, null, 2) + '\n';
    const planSrcPy = buildInkbeatPlanSrcPy(project, story, inkbeatDna);
    const voScriptTxt = buildInkbeatVoScriptTxt(project);
    const voTimingsJson = buildInkbeatTimingsJson(project);

    rawFiles = [
      { relPath: 'SKILL.md', shortName: 'SKILL.md', content: skillMd },
      {
        relPath: 'assets/inkbeat_style_dna.json',
        shortName: 'inkbeat_style_dna.json',
        content: dnaJson,
      },
      {
        relPath: 'plan/plan_src.py',
        shortName: 'plan_src.py',
        content: planSrcPy,
      },
      {
        relPath: 'vo/script.txt',
        shortName: 'vo/script.txt',
        content: voScriptTxt,
      },
      {
        relPath: 'vo/timings.json',
        shortName: 'vo/timings.json',
        content: voTimingsJson,
      },
      ...Object.keys(engineFiles)
        .sort()
        .map((relPath) => ({
          relPath,
          shortName: relPath.split('/').pop() || relPath,
          content: engineFiles[relPath],
        })),
    ];
  } else {
    const skillMd = buildSkillMd(project, config, story);
    const styleConfigJson = JSON.stringify(config, null, 2) + '\n';
    const sampleStoryboardJson = buildSampleStoryboardJson(project, story) + '\n';

    rawFiles = [
      { relPath: 'SKILL.md', shortName: 'SKILL.md', content: skillMd },
      {
        relPath: 'assets/style_dna_config.json',
        shortName: 'style_dna_config.json',
        content: styleConfigJson,
      },
      {
        relPath: 'assets/sample_storyboard.json',
        shortName: 'sample_storyboard.json',
        content: sampleStoryboardJson,
      },
      ...Object.keys(engineFiles)
        .sort()
        .map((name) => ({
          relPath: `scripts/${name}`,
          shortName: name,
          content: engineFiles[name],
        })),
    ];
  }

  const compiledFiles: CompiledSkillFile[] = [];
  const manifestRows: string[] = [];

  for (const item of rawFiles) {
    const bytes = encoder.encode(item.content);
    const digest = await sha256Hex(bytes);
    const fullPath = `${slug}/${item.relPath}`;
    compiledFiles.push({
      path: fullPath,
      shortName: item.shortName,
      content: item.content,
      sha256: digest,
      bytes: bytes.byteLength,
    });
    manifestRows.push(`${digest}  ${item.relPath}`);
  }

  const integrityText =
    `# AvEsLuTion REA Studio Skill Pack SHA-256 Integrity Manifest\n` +
    `# Skill: ${slug}\n` +
    `# Engine Target: ${engineTarget}\n` +
    `# Verify locally: cd ${slug} && sha256sum -c INTEGRITY_SHA256.txt\n` +
    manifestRows.join('\n') +
    '\n';

  const integrityBytes = encoder.encode(integrityText);
  const integrityHash = await sha256Hex(integrityBytes);

  compiledFiles.push({
    path: `${slug}/INTEGRITY_SHA256.txt`,
    shortName: 'INTEGRITY_SHA256.txt',
    content: integrityText,
    sha256: integrityHash,
    bytes: integrityBytes.byteLength,
  });

  const preflight = evaluateSkillPackPreflight(
    slug,
    compiledFiles,
    integrityText,
    engineTarget
  );
  const entries: SkillZipEntry[] = compiledFiles.map((f) => ({
    name: f.path,
    data: encoder.encode(f.content),
  }));

  return {
    slug,
    zipFileName: `${slug}.zip`,
    engineTarget,
    config,
    inkbeatDna,
    files: compiledFiles,
    entries,
    integrityText,
    preflight,
    allPassed: preflight.every((c) => c.passed),
    scrubbedIpTerms,
  };
}

export function createSkillPackZipBlob(compiled: CompiledSkillPack): Blob {
  return createZipBlob(compiled.entries);
}
