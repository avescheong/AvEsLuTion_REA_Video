import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStyleAndCameraSummary,
  computeCameraMoveBreakdown,
  formatShortCameraLabel,
} from './styleCameraSummary';
import { computeAdaptiveSampleTimes } from './videoAnalyzer';
import { classifyCameraFromFlow, detectCutsFromFrames, kMeansPalette } from './forensics';
import { buildAncientJarDemoProject } from './demoData';
import { CachedFrameMetric } from '../types/studio';

test('computeAdaptiveSampleTimes caps 65s videos to <=60 samples while keeping short clips dense', () => {
  const shortTimes = computeAdaptiveSampleTimes(12, 3);
  assert.equal(shortTimes.length, 36);
  assert.equal(shortTimes[0], 0);

  const longTimes = computeAdaptiveSampleTimes(64.93, 3);
  assert.equal(longTimes.length, 60);
  assert.ok(longTimes[longTimes.length - 1] > 60 && longTimes[longTimes.length - 1] < 65);
});

test('classifyCameraFromFlow detects orbit, crash zoom, whip pan, crane, and power push', () => {
  assert.equal(
    classifyCameraFromFlow([{ tx: 1.6, ty: 0, div: 0.02, mag: 1.6 }]),
    'Orbit / Arc 35deg'
  );
  assert.equal(
    classifyCameraFromFlow([{ tx: 0, ty: 0, div: 0.08, mag: 0 }]),
    'Crash Zoom (snap)'
  );
  assert.equal(
    classifyCameraFromFlow([{ tx: -5.0, ty: 0, div: 0, mag: 5.0 }]),
    'Whip Pan (fast)'
  );
  assert.equal(
    classifyCameraFromFlow([{ tx: 0, ty: 1.8, div: 0.03, mag: 1.8 }]),
    'Low-Angle Power Push'
  );
  assert.equal(
    classifyCameraFromFlow([{ tx: 0, ty: -1.6, div: -0.03, mag: 1.6 }]),
    'Top-Down Flat-Lay Crane (-90deg)'
  );
});

test('detectCutsFromFrames excludes cut-boundary flow noise and auto-assigns rigId', () => {
  const histA = new Array(64).fill(0);
  histA[0] = 1 / 3;
  histA[32] = 1 / 3;
  histA[48] = 1 / 3;
  const histB = new Array(64).fill(0);
  histB[16] = 1 / 3;
  histB[40] = 1 / 3;
  histB[56] = 1 / 3;

  const frames: CachedFrameMetric[] = [
    { t: 0.0, bhatt: 0.01, meanRgb: 80, varY: 500, flow: { tx: 0, ty: 0, div: 0, mag: 0 }, edgeDensity: 0.12, flatRatio: 0.4, thumbUrl: 'data:image/jpeg;base64,a', hist: histA },
    { t: 0.5, bhatt: 0.03, meanRgb: 80, varY: 500, flow: { tx: 0, ty: 0, div: 0.03, mag: 0.2 }, edgeDensity: 0.12, flatRatio: 0.4, thumbUrl: '', hist: histA },
    { t: 1.0, bhatt: 0.03, meanRgb: 80, varY: 500, flow: { tx: 0, ty: 0, div: 0.03, mag: 0.2 }, edgeDensity: 0.12, flatRatio: 0.4, thumbUrl: '', hist: histA },
    // Hard cut at t=1.5 with huge cross-cut whip artifact on the boundary frame itself,
    // followed by steady Dolly-Out inside the shot
    { t: 1.5, bhatt: 0.62, meanRgb: 110, varY: 600, flow: { tx: -6.0, ty: 0, div: 0, mag: 6.0 }, edgeDensity: 0.12, flatRatio: 0.4, thumbUrl: '', hist: histB },
    { t: 2.0, bhatt: 0.04, meanRgb: 110, varY: 600, flow: { tx: 0, ty: 0, div: -0.03, mag: 0.2 }, edgeDensity: 0.12, flatRatio: 0.4, thumbUrl: 'data:image/jpeg;base64,b', hist: histB },
    { t: 2.5, bhatt: 0.03, meanRgb: 110, varY: 600, flow: { tx: 0, ty: 0, div: -0.03, mag: 0.2 }, edgeDensity: 0.12, flatRatio: 0.4, thumbUrl: '', hist: histB },
  ];

  const { shots } = detectCutsFromFrames(frames, 3.0, 22);
  assert.equal(shots.length, 2);
  assert.equal(shots[0].camera, 'Dolly-In (45->35 easeOut)');
  assert.equal(shots[0].rigId, 'low_angle_push');
  // Shot 2 should classify from intra-shot frames (Dolly-Out), NOT the cut-boundary whip spike!
  assert.equal(shots[1].camera, 'Dolly-Out (35->50 easeInOut)');
  assert.equal(shots[1].rigId, 'dolly_zoom');
  assert.equal(shots[1].thumb, 'data:image/jpeg;base64,b');
});

test('kMeansPalette returns distinct bg, primary, and accent colors when darkest cluster dominates', () => {
  const pixels: [number, number, number][] = [
    ...Array.from({ length: 60 }, (): [number, number, number] => [40, 32, 46]),
    ...Array.from({ length: 30 }, (): [number, number, number] => [135, 118, 95]),
    ...Array.from({ length: 20 }, (): [number, number, number] => [230, 175, 45]),
    ...Array.from({ length: 15 }, (): [number, number, number] => [95, 140, 190]),
  ];
  const pal = kMeansPalette(pixels);
  assert.notEqual(pal.bg, pal.primary);
  assert.notEqual(pal.bg, pal.accent);
  assert.notEqual(pal.primary, pal.accent);
});

test('buildStyleAndCameraSummary produces clean move breakdown and copyable Style & Camera prompt', () => {
  const project = buildAncientJarDemoProject();
  const summary = buildStyleAndCameraSummary(project);
  assert.equal(summary.aspectLabel, '16:9');
  assert.ok(summary.activeMotionPct >= 80);
  assert.ok(summary.moveBreakdown.length >= 4);
  assert.equal(formatShortCameraLabel('Dolly-In (45->35 easeOut)'), 'Dolly Push-In');
  assert.ok(summary.copyablePrompt.includes('# Extracted Visual Style & Camera Movement Blueprint'));
  assert.ok(summary.copyablePrompt.includes('## 2. Camera Movement Grammar'));
  assert.ok(summary.copyablePrompt.includes('S01'));

  const breakdownSum = computeCameraMoveBreakdown(project.shots).reduce((a, b) => a + b.shotCount, 0);
  assert.equal(breakdownSum, project.shots.length);
});
