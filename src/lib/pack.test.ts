import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import {
  buildAssetManifestTemplateJson,
  buildGeminiAutonomousDirectorMd,
  buildGlobalStylePrefix,
  buildHyperFramesPackageJson,
  buildNewStoryPrompt,
  buildOfflineSetupSh,
  buildPackZipEntries,
  buildPipelineSh,
  buildStarterHtml,
  buildStyleSpecMd,
  buildTimelineManifestJson,
  computeStoryMetrics,
  crc32,
  createZipBytes,
  escapeHtmlScript,
  escapeMdCell,
  evaluateHyperFramesPreflight,
  getHyperFramesShader,
  parseStylePackZip,
  parseZipArchive,
} from './pack';
import { buildDemoProject, buildRetro25DDemoProject, buildRicksClipsDemoProject } from './demoData';
import { DEFAULT_STORY_CONFIG, HYPERFRAMES_VERSION } from '../types/studio';

test('escapeMdCell and escapeHtmlScript sanitize unsafe characters', () => {
  assert.equal(escapeMdCell('Line 1 | col\nLine 2'), 'Line 1 \\| col Line 2');
  assert.equal(
    escapeHtmlScript('{"x":"</script><!--"}'),
    '{"x":"<\\/script><\\!--"}'
  );
});

test('buildStarterHtml in HyperFrames mode exports v0.10.4 composition with data-no-timeline and registerFrameSource', () => {
  const project = buildDemoProject();
  project.renderTarget = 'hyperframes';
  project.airGapped = true;
  project.shots[0].script = 'Break test </script><img src=x>';

  const html = buildStarterHtml(project);

  assert.ok(html.includes('data-composition-id='), 'Must include data-composition-id');
  assert.ok(html.includes('data-no-timeline'), 'Must include data-no-timeline to prevent 45s timeout trap');
  assert.ok(html.includes('data-duration="12"'), 'Must include explicit data-duration');
  assert.ok(html.includes('registerFrameSource'), 'Must register Three.js frame source');
  assert.ok(html.includes('data-media-start="0"'), 'Audio hook must use data-media-start');
  assert.ok(html.includes('./assets/vendor/three.module.min.js'), 'Air-gapped mode must reference vendored Three.js');
  assert.ok(html.includes('new THREE.CatmullRomCurve3'), 'Must include CatmullRomCurve3 camera spline');
  assert.ok(!html.includes('Break test </script>'), 'User script content must not close the <script> tag');

  // Standalone mode switches cleanly to CDN importmap without HyperFrames attrs
  project.renderTarget = 'standalone';
  const standaloneHtml = buildStarterHtml(project);
  assert.ok(!standaloneHtml.includes('data-no-timeline'));
  assert.ok(standaloneHtml.includes('cdn.jsdelivr.net/npm/three'));
});

test('buildStarterHtml in 2.5D & Hybrid 3D+2D modes includes 4-plane Z-depth, Trauma-Squared shake, Quaternion SLERP, and RGBADepthPacking shadows', () => {
  const project = buildRetro25DDemoProject();
  const html = buildStarterHtml(project);

  assert.ok(html.includes('bgPlane'), '2.5D stage must include background plane');
  assert.ok(html.includes('propAnchor'), '2.5D stage must include mid-ground literal prop plane');
  assert.ok(html.includes('charGroup'), '2.5D stage must include Z=0 character cutout group');
  assert.ok(html.includes('fgOccluder'), '2.5D stage must include foreground Z=+1.5 parallax occluder');
  assert.ok(html.includes('-6.0') || html.includes('-6,') || html.includes('bgPlane.position.set(0, 0, -6)'), 'Background plane must sit at Z=-6');
  assert.ok(html.includes('0.018'), 'Character cutout must include breathing scale micro-life');
  assert.ok(html.includes('new THREE.CatmullRomCurve3'), '2.5D stage must drive camera continuously with CatmullRomCurve3');
  assert.ok(html.includes('getShake'), 'Starter HTML must include Trauma-Squared impact shake');
  assert.ok(html.includes('slerpQuaternions'), 'Starter HTML must include gimbal-safe Quaternion SLERP');
  assert.ok(html.includes('RGBADepthPacking'), 'Starter HTML must include RGBADepthPacking real 3D cast shadows');
  assert.ok(html.includes('Math.atan2'), 'Starter HTML must include cylindrical Y-axis billboarding');
});

test('buildGlobalStylePrefix, GEMINI_AUTONOMOUS_DIRECTOR.md, and ASSET_MANIFEST_TEMPLATE.json close all 6 workflow gaps', () => {
  const project = buildRetro25DDemoProject();
  const story = {
    ...DEFAULT_STORY_CONFIG,
    topic: 'How One Man Pulled Off the Most Absurd 1970s Bank Heist',
  };

  const prefix = buildGlobalStylePrefix(project);
  assert.ok(prefix.includes(project.palette.bg));
  assert.ok(prefix.includes(project.palette.accent));
  assert.ok(prefix.includes(project.contrastRatio));

  const directorMd = buildGeminiAutonomousDirectorMd(project, story);
  assert.ok(directorMd.includes('GLOBAL_STYLE_PREFIX'));
  assert.ok(directorMd.includes('#00FF00'));
  assert.ok(directorMd.includes('batches of 6'));
  assert.ok(directorMd.includes('STRICTLY ZERO BACKGROUND MUSIC'));
  assert.ok(directorMd.includes('Final Punch-In Payoff'));
  assert.ok(directorMd.includes('BG_01'));

  const manifest = JSON.parse(buildAssetManifestTemplateJson(project, story));
  assert.equal(manifest.productionMode, 'parallax_25d');
  assert.equal(manifest.soundGrammar, 'zero_music_sfx');
  assert.equal(manifest.assetGenerationRules.batchSize, 6);
  assert.equal(manifest.assetGenerationRules.chromaKeyHex, '#00FF00');
  assert.equal(manifest.zDepthLayers.backgroundSetZ, -6);
  assert.ok(Array.isArray(manifest.emptySets) && manifest.emptySets.length > 0);
  assert.ok(Array.isArray(manifest.characterBible) && manifest.characterBible.length > 0);
  assert.ok(Array.isArray(manifest.propAnchors) && manifest.propAnchors.length > 0);
  assert.ok(Array.isArray(manifest.sceneRecipes) && manifest.sceneRecipes.length === 12);
  assert.equal(manifest.sfxHitMap.allowBackgroundMusic, false);
});

test('HyperFrames package.json, setup_offline.sh, and render_and_mux.sh include v0.10.4 air-gap controls', () => {
  const project = buildDemoProject();
  project.renderTarget = 'hyperframes';
  project.airGapped = true;

  const pkg = JSON.parse(buildHyperFramesPackageJson(project));
  assert.equal(pkg.dependencies.hyperframes, HYPERFRAMES_VERSION);
  assert.equal(pkg.engines.node, '>=22.19.0');

  const setup = buildOfflineSetupSh(project);
  assert.ok(setup.includes('hyperframes telemetry disable'));
  assert.ok(setup.includes('hyperframes browser ensure'));
  assert.ok(setup.includes('hyperframes models'));
  assert.ok(setup.includes('three.module.min.js'));

  const pipe = buildPipelineSh(project);
  assert.ok(pipe.includes('PRODUCER_RESTRICT_PAGE_NETWORK=true'));
  assert.ok(pipe.includes('hyperframes tts'));
  assert.ok(pipe.includes('hyperframes transcribe'));
  assert.ok(pipe.includes('hyperframes check'));
  assert.ok(pipe.includes('hyperframes render index.html --gpu'));
});

test('evaluateHyperFramesPreflight detects WCAG contrast, timeline overlaps, and <75% camera duty cycle', () => {
  const project = buildRicksClipsDemoProject();
  const passing = evaluateHyperFramesPreflight(project);
  assert.equal(passing.length, 6);
  assert.equal(passing.every((c) => c.passed), true);

  project.palette = { ...project.palette, bg: '#0f172a', text: '#1e293b' };
  project.shots[1].start = 0.5; // overlaps S01
  project.shots = project.shots.map((s) => ({ ...s, camera: 'Static Lock (Zero Camera Motion)', rigId: undefined }));
  const failing = evaluateHyperFramesPreflight(project);
  assert.equal(failing.find((c) => c.id === 'wcag-contrast')?.passed, false);
  assert.equal(failing.find((c) => c.id === 'blank-span-guard')?.passed, false);
  assert.equal(failing.find((c) => c.id === 'camera-duty-cycle')?.passed, false);
});

test('buildStyleSpecMd escapes pipe characters and includes HyperFrames shader slugs', () => {
  const project = buildDemoProject();
  project.renderTarget = 'hyperframes';
  project.shots[0].script = 'Fast | Cut | Hook';
  const md = buildStyleSpecMd(project);
  assert.ok(md.includes('Fast \\| Cut \\| Hook'));
  assert.ok(md.includes(`HyperFrames v${HYPERFRAMES_VERSION}`));
  assert.equal(getHyperFramesShader('Whip-Pan Blur Bridge (360° Shutter)').slug, 'whip-pan');
  assert.ok(md.includes('`whip-pan`'));
});

test('buildNewStoryPrompt calculates VO budget and adapts to Production Mode, Sound Grammar, and Render Target', () => {
  const project = buildDemoProject();
  project.renderTarget = 'hyperframes';
  const story = { ...DEFAULT_STORY_CONFIG, duration: 60, voGate: 'two_gate' as const };
  const metrics = computeStoryMetrics(project, story);
  assert.equal(metrics.targetShots, 25);
  assert.equal(metrics.targetWords, 156);

  const hfPrompt = buildNewStoryPrompt(project, story);
  assert.ok(hfPrompt.includes('GATE 1 — GENERATE CLEAN VO SCRIPT'));
  assert.ok(hfPrompt.includes('Kokoro-82M'));
  assert.ok(hfPrompt.includes('data-no-timeline'));
  assert.ok(hfPrompt.includes('npx hyperframes render --gpu'));

  project.renderTarget = 'standalone';
  const standalonePrompt = buildNewStoryPrompt(project, story);
  assert.ok(standalonePrompt.includes('Standalone Playwright + FFmpeg'));
  assert.ok(!standalonePrompt.includes('npx hyperframes render --gpu'));

  const retro = buildRetro25DDemoProject();
  const retroPrompt = buildNewStoryPrompt(retro, story);
  assert.ok(retroPrompt.includes('CHARACTER_BIBLE.md'));
  assert.ok(retroPrompt.includes('#00FF00'));
  assert.ok(retroPrompt.includes('batches of 6'));
  assert.ok(retroPrompt.includes('STRICTLY ZERO BACKGROUND MUSIC'));
});

test('buildPackZipEntries scaffolds 15 files for HyperFrames and 13 files for Standalone with full round-trip', async () => {
  const project = buildRetro25DDemoProject();
  project.renderTarget = 'hyperframes';
  project.airGapped = true;
  project.contrastRatio = '5.2:1';
  project.mood = 'Dramatic Low-Key (5.2:1)';

  const story = { ...DEFAULT_STORY_CONFIG, topic: 'Round Trip 2.5D Heist' };
  const hfEntries = buildPackZipEntries(project, story, new Uint8Array([1, 2, 3]));
  assert.equal(hfEntries.length, 15);
  assert.ok(hfEntries.some((e) => e.name === 'index.html'));
  assert.ok(hfEntries.some((e) => e.name === 'package.json'));
  assert.ok(hfEntries.some((e) => e.name === 'scripts/setup_offline.sh'));
  assert.ok(hfEntries.some((e) => e.name === 'GEMINI_AUTONOMOUS_DIRECTOR.md'));
  assert.ok(hfEntries.some((e) => e.name === 'assets/ASSET_MANIFEST_TEMPLATE.json'));
  assert.ok(hfEntries.some((e) => e.name === 'assets/CAMERA_RIGS_DSL.json'));
  assert.ok(hfEntries.some((e) => e.name === 'scripts/render_25d_opencv.py'));
  assert.ok(hfEntries.some((e) => e.name === 'scripts/batch_factory.sh'));

  const zipBytes = createZipBytes(hfEntries);
  const parsed = await parseStylePackZip(zipBytes);
  assert.equal(parsed.fileName, project.fileName);
  assert.equal(parsed.renderTarget, 'hyperframes');
  assert.equal(parsed.airGapped, true);
  assert.equal(parsed.contrastRatio, '5.2:1');
  assert.equal(parsed.detectedStyleKey, 'zelva');
  assert.equal(parsed.detectedProductionMode, 'parallax_25d');
  assert.equal(parsed.detectedSoundGrammar, 'zero_music_sfx');
  assert.equal(parsed.shots[0].recipe, project.shots[0].recipe);
  assert.equal(parsed.story?.topic, 'Round Trip 2.5D Heist');

  project.renderTarget = 'standalone';
  const standaloneEntries = buildPackZipEntries(project, story, new Uint8Array([1, 2, 3]));
  assert.equal(standaloneEntries.length, 13);
  assert.ok(standaloneEntries.some((e) => e.name === 'src/rea_3d_starter.html'));
  assert.ok(standaloneEntries.some((e) => e.name === 'GEMINI_AUTONOMOUS_DIRECTOR.md'));
  assert.ok(standaloneEntries.some((e) => e.name === 'assets/CAMERA_RIGS_DSL.json'));
  assert.ok(standaloneEntries.some((e) => e.name === 'scripts/render_25d_opencv.py'));
  assert.ok(standaloneEntries.some((e) => e.name === 'scripts/batch_factory.sh'));
});

test('parseZipArchive handles Deflate (method 8) compressed ZIP archives', async () => {
  const payload = buildTimelineManifestJson(
    { ...buildDemoProject(), fileName: 'deflated_ref.mp4', width: 1920, height: 1080, bpm: 118, renderTarget: 'standalone' },
    DEFAULT_STORY_CONFIG
  );
  const rawBytes = new TextEncoder().encode(payload);
  const compressed = new Uint8Array(deflateRawSync(rawBytes));
  const nameBytes = new TextEncoder().encode('refs/timeline.json');
  const crc = crc32(rawBytes);

  const lh = new DataView(new ArrayBuffer(30));
  lh.setUint32(0, 0x04034b50, true);
  lh.setUint16(4, 20, true);
  lh.setUint16(8, 8, true); // Deflate
  lh.setUint32(14, crc, true);
  lh.setUint32(18, compressed.length, true);
  lh.setUint32(22, rawBytes.length, true);
  lh.setUint16(26, nameBytes.length, true);

  const ch = new DataView(new ArrayBuffer(46));
  ch.setUint32(0, 0x02014b50, true);
  ch.setUint16(4, 20, true);
  ch.setUint16(6, 20, true);
  ch.setUint16(10, 8, true); // Deflate
  ch.setUint32(16, crc, true);
  ch.setUint32(20, compressed.length, true);
  ch.setUint32(24, rawBytes.length, true);
  ch.setUint16(28, nameBytes.length, true);
  ch.setUint32(42, 0, true);

  const cdOffset = 30 + nameBytes.length + compressed.length;
  const cdSize = 46 + nameBytes.length;
  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0, 0x06054b50, true);
  eocd.setUint16(8, 1, true);
  eocd.setUint16(10, 1, true);
  eocd.setUint32(12, cdSize, true);
  eocd.setUint32(16, cdOffset, true);

  const parts = [new Uint8Array(lh.buffer), nameBytes, compressed, new Uint8Array(ch.buffer), nameBytes, new Uint8Array(eocd.buffer)];
  const full = new Uint8Array(parts.reduce((a, b) => a + b.length, 0));
  let p = 0;
  for (const part of parts) {
    full.set(part, p);
    p += part.length;
  }

  const files = await parseZipArchive(full);
  assert.ok(files['refs/timeline.json']);
  const parsed = await parseStylePackZip(full);
  assert.equal(parsed.fileName, 'deflated_ref.mp4');
  assert.equal(parsed.width, 1920);
  assert.equal(parsed.bpm, 118);
  assert.equal(parsed.renderTarget, 'standalone');
});
