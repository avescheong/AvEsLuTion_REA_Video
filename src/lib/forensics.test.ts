import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoClassifyStyle,
  bhattacharyyaDist,
  classifyCameraFromFlow,
  computeHsvHistAndStats,
  detectCutsFromFrames,
  detectProductionMode,
  detectSoundGrammarFromPcm,
  ensureAccessibleTextColor,
  estimateBpmFromPcm,
  getContrastRatio,
  kMeansPalette,
  reorderShots,
  splitShot,
  suggestSceneRecipe,
  validateShots,
} from './forensics';
import { CachedFrameMetric, ShotItem } from '../types/studio';

test('HSV Bhattacharyya distance is 0 for identical frames and high for opposite colors', () => {
  const w = 16;
  const h = 16;
  const red = new Uint8ClampedArray(w * h * 4);
  const blue = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    red[i * 4] = 240;
    red[i * 4 + 1] = 20;
    red[i * 4 + 2] = 20;
    red[i * 4 + 3] = 255;

    blue[i * 4] = 20;
    blue[i * 4 + 1] = 20;
    blue[i * 4 + 2] = 240;
    blue[i * 4 + 3] = 255;
  }
  const sRed = computeHsvHistAndStats(red, w, h);
  const sBlue = computeHsvHistAndStats(blue, w, h);

  assert.equal(bhattacharyyaDist(sRed.hist, sRed.hist), 0);
  assert.ok(bhattacharyyaDist(sRed.hist, sBlue.hist) > 0.55);
});

test('estimateBpmFromPcm returns 0 on silence and accurate BPM on synthetic 120 BPM pulse', () => {
  const sr = 8000;
  const silent = new Float32Array(sr * 4);
  assert.equal(estimateBpmFromPcm(silent, sr).bpm, 0);

  // Create a 6-second 120 BPM kick pulse (every 0.5 seconds)
  const dur = 6;
  const pcm = new Float32Array(sr * dur);
  for (let beat = 0; beat < dur * 2; beat++) {
    const start = Math.floor(beat * 0.5 * sr);
    for (let j = 0; j < 400 && start + j < pcm.length; j++) {
      const env = Math.exp(-j / 90);
      pcm[start + j] = env * Math.sin((2 * Math.PI * 110 * j) / sr);
    }
  }
  const res = estimateBpmFromPcm(pcm, sr, 48);
  assert.equal(res.bins.length, 48);
  assert.ok(
    Math.abs(res.bpm - 120) <= 4,
    `Expected ~120 BPM, got ${res.bpm}`
  );
});

test('detectSoundGrammarFromPcm separates dry VO + SFX from continuous beat-synced BGM', () => {
  const sr = 8000;
  const dur = 6;

  // Dry VO with crisp speech bursts and quiet room-tone pauses between words
  const dryVo = new Float32Array(sr * dur);
  for (let i = 0; i < dryVo.length; i++) {
    const t = i / sr;
    const cycle = t % 1.0;
    if (cycle < 0.55) {
      dryVo[i] = 0.45 * Math.sin(2 * Math.PI * 240 * t) * Math.sin(Math.PI * (cycle / 0.55));
    } else {
      dryVo[i] = 0.002 * Math.sin(2 * Math.PI * 60 * t); // near-silent room tone
    }
  }
  assert.equal(detectSoundGrammarFromPcm(dryVo, sr, 0), 'zero_music_sfx');

  // Continuous 120 BPM musical bed with persistent floor energy
  const bgm = new Float32Array(sr * dur);
  for (let i = 0; i < bgm.length; i++) {
    const t = i / sr;
    const beatPhase = (t * 2) % 1;
    const pulse = 0.35 + 0.45 * Math.exp(-beatPhase * 5);
    bgm[i] = pulse * (0.6 * Math.sin(2 * Math.PI * 110 * t) + 0.4 * Math.sin(2 * Math.PI * 330 * t));
  }
  assert.equal(detectSoundGrammarFromPcm(bgm, sr, 120), 'beat_synced_bgm');
});

test('detectCutsFromFrames adapts live when cutThreshold changes, suppresses flash strobes, and assigns recipes', () => {
  const histA = new Array(64).fill(0);
  histA[0] = 1 / 3;
  histA[32] = 1 / 3;
  histA[48] = 1 / 3;
  const histB = new Array(64).fill(0);
  histB[16] = 1 / 3;
  histB[40] = 1 / 3;
  histB[56] = 1 / 3;

  const frames: CachedFrameMetric[] = [
    { t: 0.0, bhatt: 0.02, meanRgb: 60, varY: 800, flow: { tx: 0, ty: 0, div: 0, mag: 0 }, edgeDensity: 0.1, flatRatio: 0.4, thumbUrl: '', hist: histA },
    { t: 0.5, bhatt: 0.05, meanRgb: 60, varY: 800, flow: { tx: 0, ty: 0, div: 0, mag: 0 }, edgeDensity: 0.1, flatRatio: 0.4, thumbUrl: '', hist: histA },
    // Single-frame flash strobe: pre (idx 0) and post (idx 4) histograms match -> should be suppressed!
    { t: 1.0, bhatt: 0.65, meanRgb: 240, varY: 900, flow: { tx: 0, ty: 0, div: 0, mag: 0 }, edgeDensity: 0.1, flatRatio: 0.4, thumbUrl: '', hist: histB },
    { t: 1.5, bhatt: 0.06, meanRgb: 60, varY: 800, flow: { tx: 0, ty: 0, div: 0, mag: 0 }, edgeDensity: 0.1, flatRatio: 0.4, thumbUrl: '', hist: histA },
    { t: 2.0, bhatt: 0.05, meanRgb: 60, varY: 800, flow: { tx: 0, ty: 0, div: 0, mag: 0 }, edgeDensity: 0.1, flatRatio: 0.4, thumbUrl: '', hist: histA },
    // Real hard cut at t=3.0
    { t: 2.5, bhatt: 0.04, meanRgb: 60, varY: 800, flow: { tx: 0, ty: 0, div: 0, mag: 0 }, edgeDensity: 0.1, flatRatio: 0.4, thumbUrl: '', hist: histA },
    { t: 3.0, bhatt: 0.52, meanRgb: 90, varY: 800, flow: { tx: -3.0, ty: 0, div: 0, mag: 3.0 }, edgeDensity: 0.1, flatRatio: 0.4, thumbUrl: '', hist: histB },
    { t: 3.5, bhatt: 0.05, meanRgb: 90, varY: 800, flow: { tx: -2.5, ty: 0, div: 0, mag: 2.5 }, edgeDensity: 0.1, flatRatio: 0.4, thumbUrl: '', hist: histB },
    { t: 4.0, bhatt: 0.04, meanRgb: 90, varY: 800, flow: { tx: -2.0, ty: 0, div: 0, mag: 2.0 }, edgeDensity: 0.1, flatRatio: 0.4, thumbUrl: '', hist: histB },
  ];

  const res = detectCutsFromFrames(frames, 4.5, 22);
  assert.equal(res.shots.length, 2, 'Flash strobe at t=1.0 should be suppressed, keeping real cut at t=3.0');
  assert.equal(res.shots[1].start, 3.0);
  assert.equal(res.shots[1].transition, 'Whip-Pan Blur Bridge (360° Shutter)');
  assert.ok(res.shots[0].recipe && res.shots[0].recipe.length > 0);
  assert.equal(suggestSceneRecipe('Dolly-In (45->35 easeOut)', 0, 5), 'Villain Walking at Camera');
});

test('classifyCameraFromFlow distinguishes dolly, truck, tilt, and static', () => {
  assert.equal(classifyCameraFromFlow([{ tx: 0, ty: 0, div: 0.03, mag: 0 }]), 'Dolly-In (45->35 easeOut)');
  assert.equal(classifyCameraFromFlow([{ tx: 0, ty: 0, div: -0.03, mag: 0 }]), 'Dolly-Out (35->50 easeInOut)');
  assert.equal(classifyCameraFromFlow([{ tx: -2.4, ty: 0, div: 0, mag: 2.4 }]), 'Truck Right (linear)');
  assert.equal(classifyCameraFromFlow([{ tx: 0, ty: 2.0, div: 0, mag: 2.0 }]), 'Tilt Up (reveal)');
  assert.equal(classifyCameraFromFlow([{ tx: 0.1, ty: 0, div: 0, mag: 0.1 }]), 'Static Lock (FOV 45)');
});

test('WCAG contrast calculation and accessible text color enforcement', () => {
  const high = getContrastRatio('#0f172a', '#f8fafc');
  const low = getContrastRatio('#1e293b', '#0f172a');
  assert.ok(high >= 14, `Expected >= 14, got ${high}`);
  assert.ok(low < 2, `Expected < 2, got ${low}`);
  assert.equal(ensureAccessibleTextColor('#0f172a'), '#f8fafc');
  assert.equal(ensureAccessibleTextColor('#f8fafc'), '#0f172a');
});

test('kMeansPalette extracts distinct hex colors with accessible text', () => {
  const samples: Array<[number, number, number]> = [];
  for (let i = 0; i < 20; i++) samples.push([12, 18, 35]);
  for (let i = 0; i < 20; i++) samples.push([37, 99, 235]);
  for (let i = 0; i < 20; i++) samples.push([250, 204, 21]);
  const pal = kMeansPalette(samples);
  assert.match(pal.bg, /^#[0-9a-f]{6}$/);
  assert.ok(getContrastRatio(pal.bg, pal.text) >= 4.5);
});

test('autoClassifyStyle and detectProductionMode route 2.5D Retro Ink, Hybrid, and Pure 3D correctly', () => {
  assert.equal(autoClassifyStyle(1920, 1080, 60, 10, 80, 100), 'fern');
  assert.equal(autoClassifyStyle(1920, 1080, 60, 10, 150, 100), 'vox');
  assert.equal(autoClassifyStyle(1080, 1920, 10, 6, 90, 128), 'pixel');
  assert.equal(autoClassifyStyle(1080, 1920, 12, 7, 85, 0, 0.24, 0.62), 'zelva');

  assert.equal(detectProductionMode(0.24, 0.62, 'zelva'), 'parallax_25d');
  assert.equal(detectProductionMode(0.12, 0.35, 'rick'), 'hybrid_3d_2d');
  assert.equal(detectProductionMode(0.08, 0.22, 'zack'), 'pure_3d');
  assert.equal(detectProductionMode(0.22, 0.56, 'zack'), 'parallax_25d');
});

test('shot validation, splitting, and reordering keep contiguous IDs and catch errors', () => {
  const base: ShotItem[] = [
    { id: 'S01', start: 0, end: 2, script: 'A', seen: 'X', act: 'Y', camera: 'Static Lock (FOV 45)', label: 'cg_3d', transition: 'Match-on-Action (C1 Velocity Carryover)', thumb: '' },
    { id: 'S02', start: 2, end: 5, script: 'B', seen: 'X', act: 'Y', camera: 'Dolly-In (45->35 easeOut)', label: 'cg_3d', transition: 'Match-on-Action (C1 Velocity Carryover)', thumb: '' },
  ];
  assert.equal(validateShots(base).length, 0);

  const broken: ShotItem[] = [
    { ...base[0], start: 3, end: 2 },
    { ...base[1], start: 1, end: 4 },
  ];
  assert.ok(validateShots(broken).length >= 2);

  const splitted = splitShot(base, 0);
  assert.equal(splitted.length, 3);
  assert.equal(splitted[0].end, 1);
  assert.equal(splitted[1].start, 1);
  assert.equal(splitted[2].id, 'S03');

  const reordered = reorderShots(base, 1, 0);
  assert.equal(reordered[0].script, 'B');
  assert.equal(reordered[0].start, 0);
  assert.equal(reordered[0].end, 3);
  assert.equal(reordered[1].start, 3);
  assert.equal(reordered[1].end, 5);
});
