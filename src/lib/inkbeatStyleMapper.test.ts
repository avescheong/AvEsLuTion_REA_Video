import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildInkbeatPlanSrcPy,
  computeHexLStar,
  InkbeatMoodKey,
  mapForensicsToInkbeatDNA,
  recommendSkillEngineTarget,
} from './inkbeatStyleMapper';
import {
  compileSkillPack,
  sha256Hex,
} from './skillPackBuilder';
import {
  buildAncientJarDemoProject,
  buildDemoProject,
  buildRetro25DDemoProject,
  buildRicksClipsDemoProject,
} from './demoData';
import { createZipBytes, parseZipArchive } from './pack';
import { DEFAULT_STORY_CONFIG } from '../types/studio';

function loadDiskInkbeatDualTemplates(): Record<string, string> {
  const pyRoot = path.resolve(process.cwd(), 'src/templates/engine_inkbeat_py');
  const r3fRoot = path.resolve(process.cwd(), 'src/templates/engine_inkbeat_r3f');
  const map: Record<string, string> = {
    'inkbeat_render.py': fs.readFileSync(path.join(pyRoot, 'inkbeat_render.py'), 'utf8'),
    'build_audio.py': fs.readFileSync(path.join(pyRoot, 'build_audio.py'), 'utf8'),
    'scripts/flicker.py': fs.readFileSync(path.join(pyRoot, 'scripts/flicker.py'), 'utf8'),
    'scripts/analyze_pacing.py': fs.readFileSync(path.join(pyRoot, 'scripts/analyze_pacing.py'), 'utf8'),
    'scripts/gpu_lock.py': fs.readFileSync(path.join(pyRoot, 'scripts/gpu_lock.py'), 'utf8'),
    'package.json': fs.readFileSync(path.join(r3fRoot, 'package.json'), 'utf8'),
    'tsconfig.json': fs.readFileSync(path.join(r3fRoot, 'tsconfig.json'), 'utf8'),
  };

  function walkR3f(dir: string, prefix: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = `${prefix}/${entry.name}`;
      if (entry.isDirectory()) {
        walkR3f(full, rel);
      } else if (entry.name.endsWith('.tsx')) {
        map[rel] = fs.readFileSync(full, 'utf8');
      }
    }
  }
  walkR3f(path.join(r3fRoot, 'inkbeat'), 'src/inkbeat');
  return map;
}

test('mapForensicsToInkbeatDNA maps K-Means palette and L* into 6 mood palettes with non-black mood ink', () => {
  const project = buildAncientJarDemoProject();
  const dna = mapForensicsToInkbeatDNA(project, DEFAULT_STORY_CONFIG);

  assert.equal(dna.engine_target, 'inkbeat_3d_dual');
  assert.ok(computeHexLStar('#ffffff') > 99);
  assert.ok(computeHexLStar('#000000') < 1);
  assert.ok(dna.source_palette.l_mean >= 18 && dna.source_palette.l_mean <= 92);

  const moodKeys: InkbeatMoodKey[] = ['day', 'dusk', 'cold', 'lamp', 'golden', 'storm'];
  for (const key of moodKeys) {
    const m = dna.moods[key];
    assert.ok(m, `Missing mood ${key}`);
    assert.equal(m.sky.length, 3);
    assert.equal(m.ground.length, 2);
    for (const hex of [...m.sky, ...m.ground, m.ink, m.char_ink, m.rim]) {
      assert.match(hex, /^#[0-9a-f]{6}$/i, `Invalid hex ${hex} in mood ${key}`);
    }
    assert.notEqual(m.ink.toLowerCase(), '#000000', `Mood ${key} ink must be mood-tinted, not pure black`);
  }
});

test('camera grammar locks hard_cuts to 0 and separates shorts_56bpm vs longform_calm', () => {
  const shortProject = buildDemoProject();
  const shortDna = mapForensicsToInkbeatDNA(shortProject);
  assert.equal(shortDna.camera_grammar.mode, 'shorts_56bpm');
  assert.equal(shortDna.camera_grammar.hard_cuts, 0);
  assert.equal(shortDna.camera_grammar.target_beats_per_min, 56);
  assert.equal(shortDna.camera_grammar.drift_push_pct_per_sec, 3);
  assert.equal(shortDna.camera_grammar.arc_deg_per_sec, 2);
  assert.equal(shortDna.camera_grammar.beat_duration_frames, 19);

  // Calm long-form documentary profile
  const longformProject = {
    ...buildAncientJarDemoProject(),
    width: 1920,
    height: 1080,
    duration: 90,
    stylePreset: 'fern' as const,
  };
  const longDna = mapForensicsToInkbeatDNA(longformProject);
  assert.equal(longDna.camera_grammar.mode, 'longform_calm');
  assert.equal(longDna.camera_grammar.hard_cuts, 0);
  assert.equal(longDna.camera_grammar.drift_push_pct_per_sec, 0);
  assert.equal(longDna.camera_grammar.arc_deg_per_sec, 0);
  assert.deepEqual(longDna.camera_grammar.hold_range_sec, [3, 6]);
});

test('ink widths, texture energy floor, audio master (-14 LUFS), and caption geometry follow Inkbeat spec', () => {
  const dna = mapForensicsToInkbeatDNA(buildRicksClipsDemoProject());
  assert.ok(dna.ink_and_surface.ink_px >= 2.5 && dna.ink_and_surface.ink_px <= 4.0);
  assert.ok(dna.ink_and_surface.char_hull_ink_px >= 8.0 && dna.ink_and_surface.char_hull_ink_px <= 10.0);
  assert.ok(dna.ink_and_surface.texture_energy_min >= 0.45);

  assert.equal(dna.audio_master.music_db_under_vo, -14);
  assert.equal(dna.audio_master.duck_db, -3);
  assert.equal(dna.audio_master.sfx_peak_under_vo_db, -8);
  assert.equal(dna.audio_master.loudnorm_lufs, -14);
  assert.equal(dna.audio_master.true_peak_dbtp, -1);

  assert.equal(dna.captions.y_fraction, 0.7);
  assert.deepEqual(dna.captions.face_y_range, [0.3, 0.45]);
  assert.equal(dna.captions.font_px_1080, 92);
  assert.equal(dna.captions.lead_frames, 2);
  assert.equal(dna.captions.lowercase, true);
  assert.equal(dna.captions.max_words, 2);

  // Auto-recommendation rules
  assert.equal(recommendSkillEngineTarget(buildDemoProject()), 'inkbeat_3d_dual');
  assert.equal(recommendSkillEngineTarget(buildRicksClipsDemoProject()), 'inkbeat_3d_dual');
  assert.equal(recommendSkillEngineTarget(buildAncientJarDemoProject()), 'inkbeat_3d_dual');
  assert.equal(recommendSkillEngineTarget(buildRetro25DDemoProject()), 'v43_chibi');
});

test('compileSkillPack in inkbeat_3d_dual mode passes all 6 Gemini Preflight checks and emits verifiable dual-engine ZIP', async () => {
  const templates = loadDiskInkbeatDualTemplates();
  const project = buildAncientJarDemoProject();
  const compiled = await compileSkillPack(
    project,
    DEFAULT_STORY_CONFIG,
    templates,
    undefined,
    'inkbeat_3d_dual'
  );

  assert.equal(compiled.engineTarget, 'inkbeat_3d_dual');
  assert.equal(
    compiled.allPassed,
    true,
    `Inkbeat preflight failed: ${JSON.stringify(compiled.preflight.filter((c) => !c.passed))}`
  );
  assert.ok(compiled.slug.endsWith('-inkbeat-3d'));
  assert.ok(compiled.files.length >= 25, `Expected >=25 dual-engine files, got ${compiled.files.length}`);

  // Verify generated plan_src.py embeds project shots and valid Python structure
  const dna = mapForensicsToInkbeatDNA(project, DEFAULT_STORY_CONFIG);
  const planSrc = buildInkbeatPlanSrcPy(project, DEFAULT_STORY_CONFIG, dna);
  assert.ok(planSrc.includes('SHOTS = ['));
  assert.ok(planSrc.includes('BEATS = ['));
  assert.ok(planSrc.includes('"S01"'));

  // Round-trip ZIP and verify every file + SHA-256 integrity hash
  const zipBytes = createZipBytes(compiled.entries);
  const extracted = await parseZipArchive(zipBytes);
  const keys = Object.keys(extracted);
  assert.equal(keys.length, compiled.files.length);

  const requiredRelPaths = [
    'SKILL.md',
    'assets/inkbeat_style_dna.json',
    'plan/plan_src.py',
    'vo/script.txt',
    'vo/timings.json',
    'inkbeat_render.py',
    'build_audio.py',
    'scripts/flicker.py',
    'scripts/analyze_pacing.py',
    'scripts/gpu_lock.py',
    'package.json',
    'tsconfig.json',
    'src/inkbeat/character/Character3D.tsx',
    'src/inkbeat/core/View.tsx',
    'src/inkbeat/post/PostFX.tsx',
    'INTEGRITY_SHA256.txt',
  ];
  for (const rel of requiredRelPaths) {
    assert.ok(extracted[`${compiled.slug}/${rel}`], `Missing ${rel} in Inkbeat 3D ZIP`);
  }
  assert.ok(!keys.some((k) => k.endsWith('.pyc') || k.endsWith('.sha256')));

  const integrityRaw = new TextDecoder().decode(extracted[`${compiled.slug}/INTEGRITY_SHA256.txt`]);
  const lines = integrityRaw.split('\n').filter((l) => /^[a-f0-9]{64}\s{2}.+$/.test(l));
  assert.equal(lines.length, compiled.files.length - 1);
  for (const line of lines) {
    const [expectedHash, relPath] = line.split(/\s{2}/);
    const bytes = extracted[`${compiled.slug}/${relPath}`];
    assert.ok(bytes, `Missing hashed file ${relPath}`);
    const actualHash = await sha256Hex(bytes);
    assert.equal(actualHash, expectedHash, `SHA-256 mismatch for ${relPath}`);
  }
});
