import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANCIENT_JAR_CINEMA_RULES,
  autoChoreographShots,
  buildBatchFactorySh,
  buildCameraChoreographyJson,
  buildOfflineOpenCvRenderPy,
  CAMERA_RIGS,
  computeCameraDutyCycle,
  computeChoreographDiff,
  evaluateCameraRig,
  evaluateTraumaShake,
  getCameraRigById,
  inferRigIdFromCameraString,
  OFFLINE_ENGINE_BENCHMARKS,
  VIRAL_DUTY_CYCLE_TARGET,
} from './cameraRigs';
import {
  buildAncientJarDemoProject,
  buildDemoProject,
  buildRicksClipsDemoProject,
} from './demoData';
import { DEFAULT_STORY_CONFIG } from '../types/studio';

test('CAMERA_RIGS defines all 16 reusable cinema rigs with Three.js, OpenCV, and FFmpeg recipes', () => {
  assert.equal(CAMERA_RIGS.length, 16);
  const ids = new Set(CAMERA_RIGS.map((r) => r.id));
  assert.equal(ids.size, 16);
  for (const rig of CAMERA_RIGS) {
    assert.ok(rig.threejsSnippet.length > 20, `${rig.id} missing threejsSnippet`);
    assert.ok(rig.opencvSnippet.length > 20, `${rig.id} missing opencvSnippet`);
    assert.ok(rig.ffmpegSnippet.length > 10, `${rig.id} missing ffmpegSnippet`);
    assert.equal(getCameraRigById(rig.id).id, rig.id);
  }
  assert.ok(OFFLINE_ENGINE_BENCHMARKS.length >= 4);
});

test('evaluateCameraRig produces deterministic seek(t) poses including Dolly Zoom vertigo and Orbital >45deg sprite swap', () => {
  const vertigoStart = evaluateCameraRig('dolly_zoom', 0, 0);
  const vertigoEnd = evaluateCameraRig('dolly_zoom', 1, 2.5);
  assert.equal(vertigoStart.charScale, 1);
  assert.equal(vertigoEnd.charScale, 1);
  assert.ok(vertigoEnd.bgScale > vertigoStart.bgScale + 0.3, 'Dolly zoom must stretch background behind locked hero');
  assert.ok(vertigoEnd.fov > vertigoStart.fov + 20, 'Dolly zoom must widen FOV as camera moves closer');

  const orbitMid = evaluateCameraRig('orbital_hero', 0.5, 1.0);
  const orbitEnd = evaluateCameraRig('orbital_hero', 0.95, 2.0);
  assert.equal(orbitMid.spriteSwapTriggered, false);
  assert.equal(orbitEnd.spriteSwapTriggered, true, 'Orbit >45deg must trigger multi-angle sprite swap');
  assert.notEqual(orbitEnd.spriteAngleLabel, 'FRONT (0°)');

  const portalMid = evaluateCameraRig('portal_flythrough', 0.75, 1.5);
  assert.equal(portalMid.irisProgress, 0.75, 'Eye-Pupil portal dive must advance irisProgress');

  const whipMid = evaluateCameraRig('whip_pan', 0.5, 1.0);
  assert.ok(whipMid.motionBlurPx >= 15, 'Whip pan must peak directional motion blur mid-sweep');
});

test('evaluateTraumaShake is stateless, deterministic, and decays smoothly to zero', () => {
  const impacts = [{ t0: 1.0, amount: 1.0, decay: 2.5 }];
  const before = evaluateTraumaShake(0.9, impacts);
  assert.equal(before.trauma, 0);
  assert.equal(before.dx, 0);

  const hit = evaluateTraumaShake(1.05, impacts);
  assert.ok(hit.trauma > 0.7);
  assert.ok(Math.abs(hit.dx) + Math.abs(hit.dy) > 0);

  // Deterministic across repeated calls
  const hitRepeat = evaluateTraumaShake(1.05, impacts);
  assert.deepEqual(hit, hitRepeat);

  const decayed = evaluateTraumaShake(2.0, impacts);
  assert.equal(decayed.trauma, 0);
  assert.equal(decayed.dx, 0);
});

test('computeCameraDutyCycle and autoChoreographShots enforce >=75% active camera motion', () => {
  const ricks = buildRicksClipsDemoProject();
  const ricksDuty = computeCameraDutyCycle(ricks.shots);
  assert.ok(
    ricksDuty.dutyCyclePct >= VIRAL_DUTY_CYCLE_TARGET,
    `Expected Ricks demo duty cycle >= ${VIRAL_DUTY_CYCLE_TARGET}%, got ${ricksDuty.dutyCyclePct}%`
  );
  assert.equal(ricksDuty.meetsViralTarget, true);

  // Create an all-static timeline and verify autoChoreographShots upgrades it
  const staticProject = buildDemoProject();
  staticProject.shots = staticProject.shots.map((s) => ({
    ...s,
    camera: 'Static Lock (Zero Camera Motion)',
    rigId: undefined,
  }));
  const before = computeCameraDutyCycle(staticProject.shots);
  assert.equal(before.dutyCyclePct, 0);
  assert.equal(before.meetsViralTarget, false);

  const upgraded = autoChoreographShots(staticProject.shots, 'rick');
  const after = computeCameraDutyCycle(upgraded);
  assert.ok(after.dutyCyclePct >= VIRAL_DUTY_CYCLE_TARGET);
  assert.equal(after.meetsViralTarget, true);
  assert.ok(upgraded.some((s) => s.impactShake), 'Auto-choreograph should add impact shake beats');
});

test('DSL, OpenCV Solution A script, and 100x Batch Factory script embed project shots and variants cleanly', () => {
  const project = buildRicksClipsDemoProject();
  const story = {
    ...DEFAULT_STORY_CONFIG,
    topic: 'Why Second Draw Wins',
    batchVariants: [
      { id: 'V01', topic: 'Why Second Draw Wins', lang: 'English (EN)', aspect: '9:16|1080x1920' },
      { id: 'V02', topic: 'Why Second Draw Wins', lang: 'Traditional Chinese (ZH_TW)', aspect: '9:16|1080x1920' },
    ],
  };

  const dsl = JSON.parse(buildCameraChoreographyJson(project));
  assert.equal(dsl.shots.length, project.shots.length);
  assert.ok(dsl.cameraDutyCycle.measuredPct >= 75);
  assert.equal(dsl.cameraDutyCycle.passesBenchmark, true);
  assert.equal(dsl.craftLocks.warmGrayShadowBudgetPct, 23);

  const py = buildOfflineOpenCvRenderPy(project);
  assert.ok(py.includes('cv2.warpAffine'));
  assert.ok(py.includes('trauma_shake'));
  assert.ok(py.includes('rawvideo'));
  assert.ok(py.includes(project.shots[0].id));

  const sh = buildBatchFactorySh(project, story);
  assert.ok(sh.includes('loudnorm=I=-14:TP=-1.0:LRA=11:linear=true'));
  assert.ok(sh.includes('Traditional Chinese (ZH_TW)'));
  assert.ok(sh.includes('ffmpeg -y -f concat'));

  assert.equal(inferRigIdFromCameraString('Dolly Zoom (Vertigo)'), 'dolly_zoom');
  assert.equal(inferRigIdFromCameraString('Z-Axis Eye-Pupil Portal Dive'), 'portal_flythrough');
});

test('Ancient Jar 3D Cinema demo, crane orbit pitch arc, and computeChoreographDiff work end-to-end', () => {
  assert.equal(ANCIENT_JAR_CINEMA_RULES.length, 5);
  const jar = buildAncientJarDemoProject();
  assert.equal(jar.shots.length, 8);
  assert.equal(jar.width, 1920);
  assert.equal(jar.height, 1080);

  const jarDuty = computeCameraDutyCycle(jar.shots);
  assert.ok(jarDuty.dutyCyclePct >= 85, `Expected Ancient Jar duty >= 85%, got ${jarDuty.dutyCyclePct}%`);
  assert.ok(jar.shots.some((s) => s.rigId === 'orbital_hero'));
  assert.ok(jar.shots.some((s) => s.rigId === 'foreground_wipe'));
  assert.ok(jar.shots.some((s) => s.rigId === 'top_down_crane'));
  assert.ok(jar.shots.some((s) => s.rigId === 'match_cut_iris'));
  assert.ok(jar.shots.some((s) => s.impactShake));

  // Verify orbital_hero crane lifts pitch overhead at mid-arc
  const orbitMid = evaluateCameraRig('orbital_hero', 0.5, 1.5);
  assert.ok(orbitMid.pitchDeg <= -35, `Expected crane pitch <= -35deg at mid-orbit, got ${orbitMid.pitchDeg}`);

  // Verify computeChoreographDiff tracks before/after duty cycle & upgraded shot count
  const flatShots = buildDemoProject().shots.map((s) => ({
    ...s,
    camera: 'Static Lock (FOV 45)',
    rigId: undefined,
    impactShake: false,
  }));
  const upgraded = autoChoreographShots(flatShots, 'rick');
  const diff = computeChoreographDiff(flatShots, upgraded);
  assert.equal(diff.beforeDutyPct, 0);
  assert.ok(diff.afterDutyPct >= VIRAL_DUTY_CYCLE_TARGET);
  assert.equal(diff.changedCount, flatShots.length);
  assert.equal(diff.changes.length, flatShots.length);
});

