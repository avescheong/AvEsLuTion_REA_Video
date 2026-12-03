import {
  SkillEngineTarget,
  StoryConfig,
  StudioProject,
} from '../types/studio';
import {
  getActivePreset,
  getActiveProductionMode,
  getActiveSoundGrammar,
  getContrastRatio,
  hexToRgb,
} from './forensics';
import { computeCameraDutyCycle } from './cameraRigs';

export type InkbeatMoodKey = 'day' | 'dusk' | 'cold' | 'lamp' | 'golden' | 'storm';

export interface InkbeatMoodPalette {
  key: InkbeatMoodKey;
  label: string;
  sky: [string, string, string];
  ground: [string, string];
  ink: string;
  char_ink: string;
  key_tint: [number, number, number];
  shade_tint: [number, number, number];
  rim: string;
}

export interface InkbeatCameraGrammar {
  mode: 'shorts_56bpm' | 'longform_calm';
  target_beats_per_min: number;
  hard_cuts: 0;
  drift_push_pct_per_sec: number;
  arc_deg_per_sec: number;
  beat_duration_frames: number;
  hold_range_sec: [number, number];
  subsamples_motion_blur: number;
  measured_cpm: number;
  camera_duty_cycle_pct: number;
}

export interface InkbeatInkSurfaceSpec {
  ink_px: number;
  char_hull_ink_px: number;
  texture_energy_min: number;
  sobel_edge_density: number;
  l_mean: number;
  l_mean_target_min: number;
}

export interface InkbeatAudioMasterSpec {
  music_db_under_vo: number;
  duck_db: number;
  sfx_peak_under_vo_db: number;
  sfx_100ms_rms_under_vo_db: number;
  loudnorm_lufs: number;
  true_peak_dbtp: number;
  lra_max: number;
  sample_rate_hz: number;
  allow_music_bed: boolean;
}

export interface InkbeatCaptionSpec {
  y_fraction: number;
  face_y_range: [number, number];
  font_family: string;
  font_px_1080: number;
  stroke_px_1080: number;
  lead_frames: number;
  lowercase: boolean;
  max_words: number;
  default_color: string;
  accent_color: string;
}

export interface InkbeatQaGateTargets {
  beats_per_min_range: [number, number];
  still_pct_range: [number, number];
  fast_pct_max: number;
  hard_cuts_max: 0;
  l_mean_min: number;
  flicker_stride_exit_code: 0;
}

export interface InkbeatStyleDNA {
  schema_version: string;
  engine_target: 'inkbeat_3d_dual';
  production_mode: string;
  sound_grammar: string;
  canvas: {
    width: number;
    height: number;
    fps: number;
    duration_s: number;
    aspect_label: '9:16' | '16:9' | '1:1';
  };
  source_palette: {
    bg: string;
    primary: string;
    accent: string;
    text: string;
    wcag_contrast: number;
    l_mean: number;
  };
  moods: Record<InkbeatMoodKey, InkbeatMoodPalette>;
  camera_grammar: InkbeatCameraGrammar;
  ink_and_surface: InkbeatInkSurfaceSpec;
  audio_master: InkbeatAudioMasterSpec;
  captions: InkbeatCaptionSpec;
  qa_gate: InkbeatQaGateTargets;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function rgbToHex(r: number, g: number, b: number): string {
  const toByte = (n: number) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

function blendHex(hexA: string, hexB: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const a = clamp(t, 0, 1);
  return rgbToHex(r1 + (r2 - r1) * a, g1 + (g2 - g1) * a, b1 + (b2 - b1) * a);
}

/** Approximate CIE L* (0..100) from an sRGB hex color (D65). */
export function computeHexLStar(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const f = y > 216 / 24389 ? Math.cbrt(y) : (24389 / 27 * y + 16) / 116;
  return Number((116 * f - 16).toFixed(1));
}

/** Compute weighted average CIE L* across the extracted K-Means++ palette. */
export function estimateProjectLMean(project: StudioProject): number {
  const lBg = computeHexLStar(project.palette.bg);
  const lPri = computeHexLStar(project.palette.primary);
  const lAcc = computeHexLStar(project.palette.accent);
  const lTxt = computeHexLStar(project.palette.text);
  const weighted = lBg * 0.32 + lPri * 0.34 + lAcc * 0.24 + lTxt * 0.10;
  return Number(clamp(weighted, 18, 92).toFixed(1));
}

/** Recommend Inkbeat 3D Toon automatically for Pure 3D and Hybrid 3D+2D pipelines. */
export function recommendSkillEngineTarget(project: StudioProject): SkillEngineTarget {
  const prodMode = getActiveProductionMode(
    project.productionMode,
    project.detectedProductionMode
  );
  return prodMode === 'pure_3d' || prodMode === 'hybrid_3d_2d'
    ? 'inkbeat_3d_dual'
    : 'v43_chibi';
}

function buildMoodPalettes(
  project: StudioProject,
  lMean: number
): Record<InkbeatMoodKey, InkbeatMoodPalette> {
  const { bg, primary, accent } = project.palette;
  // Brightness lift keeps dark references readable inside toon mood presets
  const lift = lMean < 45 ? 0.22 : 0.12;

  return {
    day: {
      key: 'day',
      label: 'Daylight Hero',
      sky: [
        blendHex('#2b7cd3', primary, 0.25),
        blendHex('#7ec4f2', primary, 0.15),
        blendHex('#f9dfa8', accent, 0.22),
      ],
      ground: [blendHex('#c97b42', accent, 0.18), blendHex('#9e5326', bg, 0.22)],
      ink: blendHex('#1a1424', bg, 0.28),
      char_ink: blendHex('#1b1a2a', bg, 0.2),
      key_tint: [0.94, 0.98, 1.04],
      shade_tint: [0.76, 0.72, 0.68],
      rim: blendHex('#fff4cf', accent, 0.2),
    },
    dusk: {
      key: 'dusk',
      label: 'Warm Dusk',
      sky: [
        blendHex('#3a2c6e', bg, 0.25),
        blendHex('#c95d4a', accent, 0.26),
        blendHex('#f8b354', accent, 0.25),
      ],
      ground: [blendHex('#b86332', primary, 0.16), blendHex('#783a22', bg, 0.25)],
      ink: blendHex('#1e0f14', bg, 0.25),
      char_ink: blendHex('#1b1424', bg, 0.2),
      key_tint: [0.85, 0.94, 1.1],
      shade_tint: [0.82, 0.62, 0.66],
      rim: blendHex('#ffd27a', accent, 0.25),
    },
    cold: {
      key: 'cold',
      label: 'Crisp Cold',
      sky: [
        blendHex('#213b61', bg, 0.3),
        blendHex('#5784b3', primary, 0.32),
        blendHex('#b8d6eb', accent, 0.18),
      ],
      ground: [blendHex('#b5744a', primary, 0.2), blendHex('#7f4b32', bg, 0.28)],
      ink: blendHex('#0a1420', bg, 0.3),
      char_ink: blendHex('#141a2b', bg, 0.24),
      key_tint: [1.06, 1.01, 0.94],
      shade_tint: [0.84, 0.72, 0.64],
      rim: blendHex('#dff2ff', primary, 0.18),
    },
    lamp: {
      key: 'lamp',
      label: 'Lamp Night',
      sky: [
        blendHex('#141a5a', bg, 0.35),
        blendHex('#2a3a9a', primary, 0.3),
        blendHex('#5a6ad0', primary, lift),
      ],
      ground: [blendHex('#7d4d32', bg, 0.25), blendHex('#472c24', bg, 0.32)],
      ink: blendHex('#160c10', bg, 0.26),
      char_ink: blendHex('#111022', bg, 0.2),
      key_tint: [0.82, 0.94, 1.12],
      shade_tint: [0.95, 0.66, 0.56],
      rim: blendHex('#ffbe5e', accent, 0.28),
    },
    golden: {
      key: 'golden',
      label: 'Golden Payoff',
      sky: [
        blendHex('#453878', primary, 0.2),
        blendHex('#e57a42', accent, 0.28),
        blendHex('#ffe082', accent, 0.2),
      ],
      ground: [blendHex('#c97b38', accent, 0.22), blendHex('#804322', bg, 0.25)],
      ink: blendHex('#1e1008', bg, 0.24),
      char_ink: blendHex('#1d131a', bg, 0.18),
      key_tint: [0.84, 0.97, 1.12],
      shade_tint: [0.82, 0.66, 0.68],
      rim: blendHex('#ffe694', accent, 0.25),
    },
    storm: {
      key: 'storm',
      label: 'Storm Tension',
      sky: [
        blendHex('#121830', bg, 0.38),
        blendHex('#2b3c60', primary, 0.3),
        blendHex('#697c9e', primary, 0.2),
      ],
      ground: [blendHex('#544f5c', bg, 0.3), blendHex('#322c38', bg, 0.35)],
      ink: blendHex('#0c1020', bg, 0.35),
      char_ink: blendHex('#101428', bg, 0.28),
      key_tint: [1.08, 1.02, 0.92],
      shade_tint: [0.88, 0.72, 0.62],
      rim: blendHex('#d8e4ff', accent, 0.16),
    },
  };
}

/**
 * Convert REA's measured forensic project metrics into an Inkbeat 3D Toon Style DNA contract.
 */
export function mapForensicsToInkbeatDNA(
  project: StudioProject,
  _story?: StoryConfig
): InkbeatStyleDNA {
  const prodMode = getActiveProductionMode(
    project.productionMode,
    project.detectedProductionMode
  );
  const soundGrammar = getActiveSoundGrammar(
    project.soundGrammar,
    project.detectedSoundGrammar
  );
  const preset = getActivePreset(project.stylePreset, project.detectedStyleKey);

  const width = project.width || 1080;
  const height = project.height || 1920;
  const fps = project.targetFps || 30;
  const duration_s = Number(Math.max(1, project.duration).toFixed(2));
  const shotCount = Math.max(1, project.shots.length);
  const measuredCpm = Number(((shotCount / duration_s) * 60).toFixed(1));
  const duty = computeCameraDutyCycle(project.shots);

  const lMean = estimateProjectLMean(project);
  const wcag = getContrastRatio(project.palette.bg, project.palette.text);
  const edgeDensity = Number(clamp(project.edgeDensity || 0.14, 0.02, 0.6).toFixed(4));
  const flatRatio = Number(clamp(project.flatRatio || 0.42, 0.05, 0.95).toFixed(4));

  const isLongformCalm =
    (measuredCpm < 12 && width > height && duration_s >= 45) ||
    preset.key === 'fern';

  const camera_grammar: InkbeatCameraGrammar = isLongformCalm
    ? {
        mode: 'longform_calm',
        target_beats_per_min: 18,
        hard_cuts: 0,
        drift_push_pct_per_sec: 0,
        arc_deg_per_sec: 0,
        beat_duration_frames: Math.round(fps * 4.0),
        hold_range_sec: [3.0, 6.0],
        subsamples_motion_blur: 4,
        measured_cpm: measuredCpm,
        camera_duty_cycle_pct: duty.dutyCyclePct,
      }
    : {
        mode: 'shorts_56bpm',
        target_beats_per_min: 56,
        hard_cuts: 0,
        drift_push_pct_per_sec: 3.0,
        arc_deg_per_sec: 2.0,
        beat_duration_frames: Math.max(12, Math.round(fps * 0.633)), // ~19 frames @ 30fps
        hold_range_sec: [0.45, 0.75],
        subsamples_motion_blur: 4,
        measured_cpm: measuredCpm,
        camera_duty_cycle_pct: duty.dutyCyclePct,
      };

  // Sobel edge density -> set ink (~3px) & character hull ink (8..10px)
  const inkPx = Number(clamp(2.4 + edgeDensity * 5.0, 2.5, 4.0).toFixed(1));
  const charHullInkPx = Number(clamp(8.0 + edgeDensity * 9.0, 8.0, 10.0).toFixed(1));
  const textureEnergyMin = Number(clamp(0.45 + (1 - flatRatio) * 0.22, 0.45, 0.72).toFixed(2));

  const aspect_label: '9:16' | '16:9' | '1:1' =
    width === height ? '1:1' : width > height ? '16:9' : '9:16';

  return {
    schema_version: '1.0-inkbeat-rea',
    engine_target: 'inkbeat_3d_dual',
    production_mode: prodMode,
    sound_grammar: soundGrammar,
    canvas: {
      width,
      height,
      fps,
      duration_s,
      aspect_label,
    },
    source_palette: {
      bg: project.palette.bg,
      primary: project.palette.primary,
      accent: project.palette.accent,
      text: project.palette.text,
      wcag_contrast: wcag,
      l_mean: lMean,
    },
    moods: buildMoodPalettes(project, lMean),
    camera_grammar,
    ink_and_surface: {
      ink_px: inkPx,
      char_hull_ink_px: charHullInkPx,
      texture_energy_min: textureEnergyMin,
      sobel_edge_density: edgeDensity,
      l_mean: lMean,
      l_mean_target_min: 50,
    },
    audio_master: {
      music_db_under_vo: -14,
      duck_db: -3,
      sfx_peak_under_vo_db: -8,
      sfx_100ms_rms_under_vo_db: -6.5,
      loudnorm_lufs: -14,
      true_peak_dbtp: -1,
      lra_max: 7,
      sample_rate_hz: 48000,
      allow_music_bed: soundGrammar !== 'zero_music_sfx',
    },
    captions: {
      y_fraction: 0.7,
      face_y_range: [0.3, 0.45],
      font_family: 'Poppins ExtraBold',
      font_px_1080: 92,
      stroke_px_1080: 14,
      lead_frames: 2,
      lowercase: true,
      max_words: 2,
      default_color: '#FFFFFF',
      accent_color: project.palette.accent,
    },
    qa_gate: {
      beats_per_min_range: isLongformCalm ? [12, 24] : [52, 60],
      still_pct_range: [5, 20],
      fast_pct_max: 35,
      hard_cuts_max: 0,
      l_mean_min: 50,
      flicker_stride_exit_code: 0,
    },
  };
}

interface AnchorWordRow {
  w: string;
  t: number;
  end: number;
  shotIndex: number;
}

const MOOD_PROGRESSION: InkbeatMoodKey[] = ['day', 'day', 'dusk', 'cold', 'lamp', 'golden'];
const BEAT_KINDS = ['PUSH', 'ORBIT', 'PUNCH', 'MACRO', 'PULL', 'DOLLY', 'CRANE', 'WHIP', 'TILT', 'SHAKE'] as const;
const SFX_KINDS = [
  'war_horn',
  'whoosh_sprint',
  'bolt_cock',
  'record_scratch',
  'gun_jam_clank',
  'victory_ding',
] as const;

function sanitizeTokenWord(raw: string): string {
  return raw.replace(/["'\\]/g, '').trim();
}

function buildTimedWordsFromProject(project: StudioProject): AnchorWordRow[] {
  const rows: AnchorWordRow[] = [];
  const shots = project.shots.length > 0 ? project.shots : [];
  shots.forEach((shot, sIdx) => {
    const start = Number(shot.start || 0);
    const end = Math.max(start + 0.6, Number(shot.end || start + 2.0));
    const cleanScript = (shot.script || `Scene ${sIdx + 1} action beat`)
      .replace(/^[^:]{1,24}:\s*/i, '')
      .trim();
    const rawTokens = cleanScript
      .split(/\s+/)
      .map(sanitizeTokenWord)
      .filter(Boolean);
    const tokens = rawTokens.length > 0 ? rawTokens : [`Beat`, `${sIdx + 1}`, `reveal.`];
    const span = (end - start) / tokens.length;
    tokens.forEach((tok, idx) => {
      const wt = Number((start + idx * span).toFixed(3));
      const we = Number((start + (idx + 1) * span - 0.02).toFixed(3));
      rows.push({
        w: tok,
        t: wt,
        end: Math.max(wt + 0.08, we),
        shotIndex: sIdx,
      });
    });
  });
  return rows;
}

/** Generate Gate 1 clean VO script for Inkbeat voice synthesis. */
export function buildInkbeatVoScriptTxt(project: StudioProject): string {
  const words = buildTimedWordsFromProject(project);
  return `NARRATOR: ${words.map((w) => w.w).join(' ')}\n`;
}

/** Generate Gate 1 word-level timings JSON (`vo/timings.json`) synced to REA shots. */
export function buildInkbeatTimingsJson(project: StudioProject): string {
  const words = buildTimedWordsFromProject(project);
  return (
    JSON.stringify(
      {
        turns: [
          {
            turn: 1,
            words: words.map(({ w, t, end }) => ({ w, t, end })),
          },
        ],
      },
      null,
      2
    ) + '\n'
  );
}

/**
 * Generate a word-anchored `plan/plan_src.py` pre-populated with Gate 1's VO script word anchors,
 * mapped shot moods, camera beats, sound-off tags, and SFX cues.
 */
export function buildInkbeatPlanSrcPy(
  project: StudioProject,
  story: StoryConfig | undefined,
  dna: InkbeatStyleDNA
): string {
  const words = buildTimedWordsFromProject(project);
  const fps = dna.canvas.fps;
  const topic = (story?.topic || project.fileName || 'Stylized 3D Short').replace(/["'\\]/g, '');

  const norm = (w: string) => w.toLowerCase().replace(/[^a-z0-9'-]/g, '');
  const seenCounts = new Map<string, number>();
  const indexedWords = words.map((row) => {
    const key = norm(row.w);
    const nth = (seenCounts.get(key) || 0) + 1;
    seenCounts.set(key, nth);
    return { ...row, nth };
  });

  const shotLines = project.shots.map((shot, idx) => {
    const firstWord = indexedWords.find((w) => w.shotIndex === idx) || indexedWords[0];
    const mood = MOOD_PROGRESSION[idx % MOOD_PROGRESSION.length];
    const note = `${shot.camera} — ${shot.seen}`.replace(/["\\]/g, '').slice(0, 96);
    const wd = (firstWord?.w || 'Scene').replace(/["\\]/g, '');
    const nth = firstWord?.nth || 1;
    return `    (${JSON.stringify(shot.id)}, (1, ${JSON.stringify(wd)}, ${nth}), ${JSON.stringify(mood)}, ${JSON.stringify(note)}),`;
  });

  // Target ~56 beats/min for Shorts or ~18 beats/min for calm longform
  const desiredBeats = Math.max(
    project.shots.length * 2,
    Math.min(
      indexedWords.length,
      Math.round((dna.canvas.duration_s / 60) * dna.camera_grammar.target_beats_per_min)
    )
  );
  const stride = Math.max(1, Math.floor(indexedWords.length / Math.max(1, desiredBeats)));
  const beatRows: string[] = [];
  for (let i = 0; i < indexedWords.length && beatRows.length < desiredBeats; i += stride) {
    const row = indexedWords[i];
    const kind = BEAT_KINDS[beatRows.length % BEAT_KINDS.length];
    const dur =
      kind === 'PUNCH'
        ? 0.22
        : kind === 'WHIP'
          ? 0.28
          : kind === 'SHAKE'
            ? 0.35
            : Number((dna.camera_grammar.beat_duration_frames / fps).toFixed(2));
    const amt =
      kind === 'ORBIT' || kind === 'WHIP'
        ? 18.0
        : kind === 'TILT'
          ? 14.0
          : kind === 'PULL'
            ? -0.2
            : kind === 'SHAKE'
              ? 0.003
              : 0.16;
    beatRows.push(
      `    (1, ${JSON.stringify(row.w)}, ${row.nth}, ${JSON.stringify(kind)}, ${dur}, ${amt}),`
    );
  }

  const accentWords = indexedWords
    .filter((_, i) => i % Math.max(3, Math.floor(indexedWords.length / 4)) === 0)
    .slice(0, 4)
    .map((row) => `(1, ${JSON.stringify(row.w)})`);

  const tagRows = project.shots.slice(0, 4).map((shot, idx) => {
    const firstWord = indexedWords.find((w) => w.shotIndex === idx) || indexedWords[0];
    const labelText = (shot.id + ' ' + (shot.recipe || 'KEY BEAT')).toUpperCase().slice(0, 18);
    return `    (1, ${JSON.stringify(firstWord?.w || 'Beat')}, ${JSON.stringify(labelText)}, "unlit in-world sound-off prop tag"),`;
  });

  const sfxRows = project.shots.map((_shot, idx) => {
    const firstWord = indexedWords.find((w) => w.shotIndex === idx) || indexedWords[0];
    const kind = SFX_KINDS[idx % SFX_KINDS.length];
    return `    (1, ${JSON.stringify(firstWord?.w || 'Beat')}, ${JSON.stringify(kind)}),`;
  });

  return `"""Word-anchored Inkbeat 3D plan source auto-generated by AvEsLuTion REA Studio.
Topic: ${topic}
Camera Grammar: ${dna.camera_grammar.mode} (${dna.camera_grammar.target_beats_per_min} beats/min target, ${dna.camera_grammar.hard_cuts} hard cuts)
"""
import json
import re
import sys
from pathlib import Path

FPS = ${fps}
LEAD = ${dna.captions.lead_frames}

SHOTS = [
${shotLines.join('\n')}
]

ACCENT = {${accentWords.join(', ')}}

TAGS = [
${tagRows.join('\n')}
]

BEATS = [
${beatRows.join('\n')}
]

SFX_CUES = [
${sfxRows.join('\n')}
]


def norm(w):
    return re.sub(r"[^a-z0-9'-]", "", w.lower())


def load(p):
    words = []
    for tr in json.loads(Path(p).read_text(encoding="utf8"))["turns"]:
        for w in tr["words"]:
            words.append({"turn": tr["turn"], "w": w["w"], "t": w["t"], "end": w["end"]})
    if not words:
        raise SystemExit(f"no words in {p}")
    return words


def find(words, turn, word, nth=1):
    k = 0
    for w in words:
        if w["turn"] == turn and norm(w["w"]) == norm(word):
            k += 1
            if k == nth:
                return w
    return words[0]


def main(p, out):
    out = Path(out)
    words = load(p)
    total = round(words[-1]["end"] + 0.7, 3)
    shots = []
    for i, (sid, (tn, wd, nth), mood, note) in enumerate(SHOTS):
        t0 = 0.0 if i == 0 else find(words, tn, wd, nth)["t"]
        shots.append({"id": sid, "t": round(t0, 3), "mood": mood, "note": note})
    for a, b in zip(shots, shots[1:] + [{"t": total}]):
        a["end"] = round(b["t"], 3)
    accent_words = sorted({norm(wd) for _, wd in ACCENT})
    tags = [{"text": tx, "t": round(find(words, tn, wd)["t"], 3), "note": nt} for tn, wd, tx, nt in TAGS]
    beats = []
    for tn, wd, nth, kind, dur, amt in BEATS:
        t0 = max(0.0, round(find(words, tn, wd, nth)["t"] - 6 / FPS, 3))
        beats.append({"t": t0, "kind": kind, "dur": dur, "amt": amt, "word": wd})
    sfx = [{"t": round(find(words, tn, wd)["t"], 3), "kind": kind, "word": wd} for tn, wd, kind in SFX_CUES]

    rows = [[w["w"], round(w["t"], 3), round(w["end"], 3)] for w in words]
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(
        "// generated by plan/plan_src.py; do not edit\\n"
        f"export const FPS = {FPS};\\nexport const DURATION = {round(total * FPS)};\\n"
        f"export const SHOTS = {json.dumps(shots)} as const;\\n"
        f"export const BEATS = {json.dumps(beats)} as const;\\n"
        f"export const WORDS = {json.dumps(rows)} as const;\\n"
        f"export const ACCENT_WORDS = {json.dumps(accent_words)} as const;\\n"
        f"export const TAGS = {json.dumps(tags)} as const;\\n"
        f"export const SFX = {json.dumps(sfx)} as const;\\n",
        encoding="utf8",
    )
    plan = out.parent.parent / "plan.json"
    plan.write_text(
        json.dumps(
            {
                "fps": FPS,
                "duration_s": total,
                "shots": shots,
                "beats": beats,
                "words": rows,
                "accent_words": accent_words,
                "tags": tags,
                "sfx": sfx,
            },
            indent=2,
        ),
        encoding="utf8",
    )
    print("wrote", out, "and", plan)


if __name__ == "__main__":
    main(
        sys.argv[1] if len(sys.argv) > 1 else "vo/timings.json",
        sys.argv[2] if len(sys.argv) > 2 else "src/plan.gen.ts",
    )
`;
}
