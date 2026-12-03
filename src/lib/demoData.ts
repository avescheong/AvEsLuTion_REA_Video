import { CachedFrameMetric, ShotItem, StudioProject } from '../types/studio';

export function makeDemoThumb(title: string, bgHex: string, accentHex: string, idx: number): string {
  if (typeof document === 'undefined') return '';
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 180;
  const ctx = c.getContext('2d');
  if (!ctx) return '';

  const grad = ctx.createLinearGradient(0, 0, 320, 180);
  grad.addColorStop(0, bgHex);
  grad.addColorStop(1, '#05070c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 320, 180);

  // Subtle 3D perspective studio floor grid
  ctx.strokeStyle = 'rgba(96,165,250,0.22)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= 320; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 120);
    ctx.lineTo(160 + (x - 160) * 2.2, 180);
    ctx.stroke();
  }
  for (let y = 120; y <= 180; y += 15) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(320, y);
    ctx.stroke();
  }

  // Distinct geometric hero cue per shot
  const cx = 148 + (idx % 3 - 1) * 18;
  ctx.fillStyle = accentHex;
  if (idx % 3 === 0) {
    ctx.fillRect(cx - 28, 44, 56, 56);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(cx - 28, 44, 56, 16);
  } else if (idx % 3 === 1) {
    ctx.beginPath();
    ctx.arc(cx, 72, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(cx, 72, 44, 14, -0.25, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(cx, 38);
    ctx.lineTo(cx + 34, 98);
    ctx.lineTo(cx - 34, 98);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.fillText(title, 12, 22);
  return c.toDataURL('image/jpeg', 0.85);
}

/**
 * Generates deterministic demo frames so that even in Demo mode, sliding the Cut Sensitivity
 * control live-updates cut detection and timeline markers.
 */
export function buildDemoCachedFrames(): CachedFrameMetric[] {
  const bhattSeries = [
    0.04, 0.08, 0.09, 0.07, 0.44, 0.11, 0.09, 0.08,
    0.06, 0.41, 0.10, 0.08, 0.07, 0.09, 0.48, 0.12,
    0.08, 0.07, 0.06, 0.37, 0.09, 0.08, 0.14, 0.05,
  ];
  const shotBgs = ['#0f172a', '#172554', '#1e1b4b', '#0f172a', '#1e293b'];
  const shotAccents = ['#60a5fa', '#3b82f6', '#f59e0b', '#34d399', '#60a5fa'];
  const shotTitles = ['S01 HOOK', 'S02 TIMELINE', 'S03 PBR LOOK', 'S04 CRITIQUE', 'S05 PAYOFF'];

  return bhattSeries.map((bhatt, i) => {
    const seg = i < 4 ? 0 : i < 9 ? 1 : i < 14 ? 2 : i < 19 ? 3 : 4;
    const flow =
      seg === 0
        ? { tx: 0.1, ty: 0, div: 0.032, mag: 0.1 }
        : seg === 1
        ? { tx: -2.4, ty: 0.1, div: 0.002, mag: 2.4 }
        : seg === 2
        ? { tx: 1.5, ty: 0.2, div: 0.005, mag: 1.5 }
        : seg === 3
        ? { tx: 0.1, ty: 0.1, div: 0.0, mag: 0.14 }
        : { tx: 0.2, ty: 0, div: 0.04, mag: 0.2 };

    return {
      t: Number((i * 0.5).toFixed(2)),
      bhatt,
      meanRgb: 48 + seg * 12,
      varY: 1600,
      flow,
      edgeDensity: 0.14,
      flatRatio: seg === 1 || seg === 3 ? 0.58 : 0.38,
      thumbUrl: makeDemoThumb(shotTitles[seg], shotBgs[seg], shotAccents[seg], seg),
    };
  });
}

export function buildDemoProject(): StudioProject {
  const shots: ShotItem[] = [
    {
      id: 'S01',
      start: 0.0,
      end: 2.0,
      script: 'Hook: Nobody talks about how this 3D trick works.',
      seen: 'Hero 3D cube + dark studio floor + rim light',
      act: 'Fast drop-in + bounce settle',
      camera: 'Dolly-In (45->35 easeOut)',
      label: 'cg_3d',
      transition: 'Match-on-Action (C1 Velocity Carryover)',
      recipe: 'Villain Walking at Camera',
      thumb: makeDemoThumb('S01 HOOK', '#0f172a', '#60a5fa', 0),
    },
    {
      id: 'S02',
      start: 2.0,
      end: 4.5,
      script: 'First, strip every scene into pure timestamps.',
      seen: 'Floating timeline cards + glowing cut markers',
      act: 'Cards fan out sequentially',
      camera: 'Truck Right (linear)',
      label: 'code_render',
      transition: 'Whip-Pan Blur Bridge (360° Shutter)',
      recipe: 'Crowd Sideways Sweep',
      thumb: makeDemoThumb('S02 TIMELINE', '#172554', '#3b82f6', 1),
    },
    {
      id: 'S03',
      start: 4.5,
      end: 7.0,
      script: 'Next, lock lighting and PBR materials in Three.js.',
      seen: 'Metallic sphere + HDRI studio reflections',
      act: 'Slow 360 turntable spin',
      camera: 'Orbit / Arc 35deg',
      label: 'cg_3d',
      transition: 'Dolly-Through Portal (FOV Ramp)',
      recipe: 'Dramatic Desk Reveal',
      thumb: makeDemoThumb('S03 PBR LOOK', '#1e1b4b', '#f59e0b', 2),
    },
    {
      id: 'S04',
      start: 7.0,
      end: 9.5,
      script: 'Run a critique pass to catch clipping frames.',
      seen: 'Split-screen QA contact sheet overlay',
      act: 'Callout boxes highlight fixes',
      camera: 'Static Lock (FOV 45)',
      label: 'code_render',
      transition: 'Eye-Trace Focal Anchor',
      recipe: 'Evidence Slam on Table',
      thumb: makeDemoThumb('S04 CRITIQUE', '#0f172a', '#34d399', 3),
    },
    {
      id: 'S05',
      start: 9.5,
      end: 12.0,
      script: 'Export lossless frames straight to FFmpeg MP4.',
      seen: 'Final hero render + callout badge',
      act: 'Final dramatic zoom punch-in',
      camera: 'Crash Zoom (snap)',
      label: 'cg_3d',
      transition: 'Match-on-Action (C1 Velocity Carryover)',
      recipe: 'Final Punch-In Payoff',
      thumb: makeDemoThumb('S05 PAYOFF', '#1e293b', '#60a5fa', 4),
    },
  ];

  const bhattSeries = [
    0.04, 0.08, 0.09, 0.07, 0.44, 0.11, 0.09, 0.08,
    0.06, 0.41, 0.10, 0.08, 0.07, 0.09, 0.48, 0.12,
    0.08, 0.07, 0.06, 0.37, 0.09, 0.08, 0.14, 0.05,
  ];

  return {
    isDemo: true,
    fileName: 'demo_viral_3d_short.mp4',
    fileSizeBytes: 4_820_000,
    width: 1080,
    height: 1920,
    duration: 12.0,
    targetFps: 30,
    sampleFps: 3,
    cutThreshold: 22,
    bpm: 128,
    mood: 'Dramatic Low-Key (4.6:1)',
    contrastRatio: '4.6:1',
    edgeDensity: 0.14,
    flatRatio: 0.42,
    detectedStyleKey: 'zack',
    stylePreset: 'auto',
    detectedProductionMode: 'pure_3d',
    productionMode: 'auto',
    detectedSoundGrammar: 'beat_synced_bgm',
    soundGrammar: 'auto',
    renderTarget: 'hyperframes',
    airGapped: true,
    palette: { bg: '#0f172a', primary: '#2563eb', accent: '#60a5fa', text: '#f8fafc' },
    deltas: bhattSeries.map((diff, i) => ({
      t: Number((i * 0.5).toFixed(2)),
      diff,
      isCut: [4, 9, 14, 19].includes(i),
    })),
    audioBins: Array.from({ length: 64 }, (_, i) =>
      Number((0.22 + 0.68 * Math.abs(Math.sin(i * 0.65))).toFixed(3))
    ),
    shots,
  };
}

/**
 * Built-in Zelva-style 2.5D Retro Ink demo pack (Zero-Music + SFX, 1.8s/shot cadence,
 * empty sets + #00FF00 character cutouts + literal prop anchors).
 */
export function buildRetro25DDemoProject(): StudioProject {
  const shots: ShotItem[] = [
    {
      id: 'S01',
      start: 0.0,
      end: 1.8,
      script: 'In 1976, one quiet accountant walked into the vault.',
      seen: 'BG_01 Empty 1970s bank lobby + CHAR_01_WALK cutout (Z=0)',
      act: 'Continuous dolly-in + subtle shoulder sway & breathing',
      camera: 'Dolly-In (45->35 easeOut)',
      label: 'parallax_25d',
      transition: 'Match-on-Action (C1 Velocity Carryover)',
      recipe: 'Villain Walking at Camera',
      thumb: makeDemoThumb('S01 WALK IN', '#1d1c29', '#facc15', 0),
    },
    {
      id: 'S02',
      start: 1.8,
      end: 3.6,
      script: 'He slammed twenty-one forged deposit slips on the desk.',
      seen: 'BG_02 Mahogany teller desk + PROP_01 21 paper files cutout',
      act: 'Prop files slam onto desk + paper slap SFX hit',
      camera: 'Crash Zoom (snap)',
      label: 'parallax_25d',
      transition: 'Whip-Pan Blur Bridge (360° Shutter)',
      recipe: 'Evidence Slam on Table',
      thumb: makeDemoThumb('S02 21 FILES', '#261f2c', '#ff9a00', 1),
    },
    {
      id: 'S03',
      start: 3.6,
      end: 5.4,
      script: 'Nobody in the crowded line noticed the forged stamp.',
      seen: 'BG_03 Crowded bank hall + FG_01 silhouette occluder (Z=+1.5)',
      act: 'Slow sideways sweep across parallax crowd layers',
      camera: 'Truck Right (linear)',
      label: 'parallax_25d',
      transition: 'Eye-Trace Focal Anchor',
      recipe: 'Crowd Sideways Sweep',
      thumb: makeDemoThumb('S03 CROWD', '#1d1c29', '#facc15', 2),
    },
    {
      id: 'S04',
      start: 5.4,
      end: 7.2,
      script: 'Only the junior clerk spotted the wet green ink.',
      seen: 'BG_02 Empty teller booth + CHAR_02_SHOCKED tight close-up',
      act: 'Tight push-in + subtle eye widening & breathing',
      camera: 'Static Lock (FOV 45)',
      label: 'parallax_25d',
      transition: 'Dolly-Through Portal (FOV Ramp)',
      recipe: 'Victim Tight Close-Up',
      thumb: makeDemoThumb('S04 CLERK', '#1b202e', '#f59e0b', 3),
    },
    {
      id: 'S05',
      start: 7.2,
      end: 9.0,
      script: 'By midnight, the vault door stood wide open.',
      seen: 'BG_04 Empty steel vault corridor + CHAR_01_SMIRK silhouette',
      act: 'Heavy vault door clank SFX + final slow push-in',
      camera: 'Dolly-In (45->35 easeOut)',
      label: 'parallax_25d',
      transition: 'Match-on-Action (C1 Velocity Carryover)',
      recipe: 'Final Punch-In Payoff',
      thumb: makeDemoThumb('S05 VAULT', '#1d1c29', '#ff9a00', 4),
    },
  ];

  const bhattSeries = [
    0.05, 0.08, 0.07, 0.46, 0.09, 0.08, 0.43, 0.09,
    0.07, 0.49, 0.1, 0.08, 0.42, 0.08, 0.09, 0.06,
    0.07, 0.05,
  ];

  return {
    isDemo: true,
    fileName: 'demo_zelva_25d_retro.mp4',
    fileSizeBytes: 3_940_000,
    width: 1080,
    height: 1920,
    duration: 9.0,
    targetFps: 30,
    sampleFps: 3,
    cutThreshold: 22,
    bpm: 0,
    mood: 'Dramatic Low-Key (4.8:1)',
    contrastRatio: '4.8:1',
    edgeDensity: 0.19,
    flatRatio: 0.56,
    detectedStyleKey: 'zelva',
    stylePreset: 'zelva',
    detectedProductionMode: 'parallax_25d',
    productionMode: 'auto',
    detectedSoundGrammar: 'zero_music_sfx',
    soundGrammar: 'auto',
    renderTarget: 'hyperframes',
    airGapped: true,
    palette: { bg: '#1d1c29', primary: '#ff9a00', accent: '#facc15', text: '#fef9c3' },
    deltas: bhattSeries.map((diff, i) => ({
      t: Number((i * 0.5).toFixed(2)),
      diff,
      isCut: [3, 6, 9, 12].includes(i),
    })),
    // Sparse spoken voice + transient SFX spikes (zero music floor)
    audioBins: Array.from({ length: 64 }, (_, i) =>
      i % 9 === 0 ? 0.04 : Number((0.06 + 0.78 * Math.abs(Math.sin(i * 1.15) ** 3)).toFixed(3))
    ),
    shots,
  };
}

/**
 * Built-in Ricks Clips — "Why the Second Draw Always Wins" (10M Views) camera study demo:
 * 83% active camera duty cycle, Hybrid 3D + 2D, 23% warm-gray shadow budget,
 * boardwalk foreground post occlusion, trauma-squared slapstick shake, and eye-pupil portal dive.
 */
export function buildRicksClipsDemoProject(): StudioProject {
  const shots: ShotItem[] = [
    {
      id: 'S01',
      start: 0.0,
      end: 2.2,
      script: 'In a Western duel, the fastest hand usually loses.',
      seen: '3D dusty main street + spinning bullet projectile + 2D Eddie holster',
      act: 'Time-shifted projectile follow-cam + shallow DOF rack-focus onto holster',
      camera: 'Low-Angle Power Push',
      rigId: 'low_angle_push',
      impactShake: false,
      label: 'cg_3d',
      transition: 'Match-on-Action (C1 Velocity Carryover)',
      recipe: 'Villain Walking at Camera',
      thumb: makeDemoThumb('S01 HOOK PUSH', '#2b2118', '#facc15', 0),
    },
    {
      id: 'S02',
      start: 2.2,
      end: 4.6,
      script: 'The challenger reaches first—and lands face-down in the dirt.',
      seen: 'Red-shirt 2D cowboy plane + 23% warm-gray sun shadow + dust burst',
      act: 'Low-angle crash pull-out + trauma-squared camera shake on impact',
      camera: 'Dutch-Angle Tension Tilt (12deg)',
      rigId: 'dutch_tilt',
      impactShake: true,
      label: 'cg_3d',
      transition: 'Whip-Pan Blur Bridge (360° Shutter)',
      recipe: 'Evidence Slam on Table',
      thumb: makeDemoThumb('S02 IMPACT', '#3a2618', '#f59e0b', 1),
    },
    {
      id: 'S03',
      start: 4.6,
      end: 7.0,
      script: 'Eddie lost a footrace to a guy carrying two full beers.',
      seen: 'Saloon boardwalk + blurred wooden porch posts passing IN FRONT of 2D runners',
      act: 'Constant-speed lateral truck with multi-plane foreground occlusion',
      camera: 'Foreground-Wipe Reveal (f/1.8 Post)',
      rigId: 'foreground_wipe',
      impactShake: false,
      label: 'parallax_25d',
      transition: 'Eye-Trace Focal Anchor',
      recipe: 'Crowd Sideways Sweep',
      thumb: makeDemoThumb('S03 FG WIPE', '#291f17', '#eab308', 2),
    },
    {
      id: 'S04',
      start: 7.0,
      end: 9.2,
      script: 'Eddie never watches your face—he stares straight at your hand.',
      seen: 'Medium two-shot on main street + blurred Photographs facade behind',
      act: '85mm f/1.4 rack-focus pull from foreground holster to rival hand',
      camera: 'Rack-Focus Depth Shift (near->far)',
      rigId: 'rack_focus',
      impactShake: false,
      label: 'cg_3d',
      transition: 'Orbital Arc Handoff (Tangential)',
      recipe: 'Victim Tight Close-Up',
      thumb: makeDemoThumb('S04 RACK DOF', '#2b2118', '#facc15', 3),
    },
    {
      id: 'S05',
      start: 9.2,
      end: 12.0,
      script: 'Because reacting is faster than deciding—watch inside his brain.',
      seen: 'Saloon poker table + hanging lamp + multi-angle 2D cowboy sprite swap (>45deg)',
      act: 'Quaternion SLERP crane-up orbit diving straight into black eye-pupil portal',
      camera: 'Z-Axis Eye-Pupil Portal Dive',
      rigId: 'portal_flythrough',
      impactShake: false,
      label: 'cg_3d',
      transition: 'Dolly-Through Portal (FOV Ramp)',
      recipe: 'Dramatic Desk Reveal',
      thumb: makeDemoThumb('S05 PUPIL DIVE', '#1f1611', '#fbbf24', 4),
    },
    {
      id: 'S06',
      start: 12.0,
      end: 14.4,
      script: 'Eddie wired his eye directly to his trigger finger.',
      seen: 'Curved Brain Control Room + telegraph desk + rotating horizon porthole',
      act: 'Orbital reveal around empty operator chair + porthole match-cut exit',
      camera: 'Orbit / Arc 35deg',
      rigId: 'orbital_hero',
      impactShake: true,
      label: 'cg_3d',
      transition: 'Match-on-Action (C1 Velocity Carryover)',
      recipe: 'Final Punch-In Payoff',
      thumb: makeDemoThumb('S06 BRAIN ARC', '#1e293b', '#facc15', 5),
    },
  ];

  const bhattSeries = [
    0.05, 0.08, 0.09, 0.07, 0.45, 0.09, 0.08, 0.07,
    0.06, 0.47, 0.08, 0.09, 0.07, 0.44, 0.11, 0.08,
    0.07, 0.49, 0.10, 0.09, 0.08, 0.07, 0.46, 0.09,
    0.08, 0.06, 0.07, 0.05,
  ];

  return {
    isDemo: true,
    fileName: 'ricks_clips_second_draw_study.mp4',
    fileSizeBytes: 5_480_000,
    width: 1080,
    height: 1920,
    duration: 14.4,
    targetFps: 30,
    sampleFps: 3,
    cutThreshold: 22,
    bpm: 112,
    mood: 'Warm Western Chiaroscuro · 23% Shadow Budget (4.4:1)',
    contrastRatio: '4.4:1',
    edgeDensity: 0.17,
    flatRatio: 0.48,
    detectedStyleKey: 'rick',
    stylePreset: 'rick',
    detectedProductionMode: 'hybrid_3d_2d',
    productionMode: 'hybrid_3d_2d',
    detectedSoundGrammar: 'beat_synced_bgm',
    soundGrammar: 'auto',
    renderTarget: 'hyperframes',
    airGapped: true,
    palette: { bg: '#241b14', primary: '#d97706', accent: '#facc15', text: '#fefce8' },
    deltas: bhattSeries.map((diff, i) => ({
      t: Number((i * 0.5).toFixed(2)),
      diff,
      isCut: [4, 9, 13, 17, 22].includes(i),
    })),
    audioBins: Array.from({ length: 64 }, (_, i) =>
      Number((0.24 + 0.62 * Math.abs(Math.sin(i * 0.55))).toFixed(3))
    ),
    shots,
  };
}

/**
 * Built-in Ancient Jar — 3D Imperial Cinema Demo Pack (16:9 widescreen, 88% camera duty cycle):
 * Models all 8 signature cinema setups: Macro Dragon Jaw Push-In, Foreground Shoulder Rack-Focus,
 * 360deg Hero Crane Orbit, Balcony Crane-Back Army Reveal, Wine-Cup Reflection Match-Cut Iris,
 * City-Gate Wooden Bars Occlusion, X-Ray Top-Down Interior Pendulum Cutaway, and Underground Strata Collapse Shake.
 */
export function buildAncientJarDemoProject(): StudioProject {
  const shots: ShotItem[] = [
    {
      id: 'S01',
      start: 0.0,
      end: 2.2,
      script: 'Two thousand years ago, a bronze jar heard an earthquake before anyone felt it.',
      seen: 'Macro gilded bronze dragon jaw holding marble pearl + warm rim light',
      act: '24mm macro low-angle push-in as bronze marble trembles on dragon tongue',
      camera: 'Low-Angle Power Push',
      rigId: 'low_angle_push',
      impactShake: false,
      label: 'cg_3d',
      transition: 'Match-on-Action (C1 Velocity Carryover)',
      recipe: 'Villain Walking at Camera',
      thumb: makeDemoThumb('S01 DRAGON JAW', '#1a1625', '#facc15', 0),
    },
    {
      id: 'S02',
      start: 2.2,
      end: 4.4,
      script: 'The imperial ministers laughed—calling the invention an empty parlor trick.',
      seen: 'Blurred foreground bronze jar shoulder (Z=+1.8) + mocking ministers in throne hall',
      act: '85mm f/1.4 rack-focus pull from near bronze rim onto laughing court officials',
      camera: 'Rack-Focus Depth Shift (near->far)',
      rigId: 'rack_focus',
      impactShake: false,
      label: 'cg_3d',
      transition: 'Orbital Arc Handoff (Tangential)',
      recipe: 'Victim Tight Close-Up',
      thumb: makeDemoThumb('S02 COURT DOF', '#21192b', '#d97706', 1),
    },
    {
      id: 'S03',
      start: 4.4,
      end: 7.0,
      script: 'Eight golden dragons ringed its belly, each poised above an open bronze toad.',
      seen: 'Imperial bronze seismoscope on marble dais + 8 dragons & toads in 3D circular array',
      act: '360-degree crane-up orbital sweep (-42deg pitch) diving toward eastern toad mouth',
      camera: 'Orbit / Arc 35deg',
      rigId: 'orbital_hero',
      impactShake: false,
      label: 'cg_3d',
      transition: 'Whip-Pan Blur Bridge (360° Shutter)',
      recipe: 'Dramatic Desk Reveal',
      thumb: makeDemoThumb('S03 360 ORBIT', '#1f1629', '#facc15', 2),
    },
    {
      id: 'S04',
      start: 7.0,
      end: 9.4,
      script: 'Across the palace courtyard, ten thousand soldiers stood unaware of the coming shock.',
      seen: 'High balcony foreground parapet + layered palace roofs + courtyard army banners',
      act: 'Wide crane-back lateral sweep across deep multi-layer courtyard parallax',
      camera: 'Truck Right (linear)',
      rigId: 'parallax_truck',
      impactShake: false,
      label: 'parallax_25d',
      transition: 'Eye-Trace Focal Anchor',
      recipe: 'Crowd Sideways Sweep',
      thumb: makeDemoThumb('S04 ARMY CRANE', '#1d1926', '#eab308', 3),
    },
    {
      id: 'S05',
      start: 9.4,
      end: 11.6,
      script: 'Even the Emperor dismissed the warning—until ripples shuddered inside his wine cup.',
      seen: 'Golden goblet rim + crimson wine surface reflection morphing into throne room',
      act: 'Circular reflection match-cut iris diving through rippling liquid into next scene',
      camera: 'Match-Cut Iris Bridge',
      rigId: 'match_cut_iris',
      impactShake: false,
      label: 'cg_3d',
      transition: 'Dolly-Through Portal (FOV Ramp)',
      recipe: 'Dramatic Desk Reveal',
      thumb: makeDemoThumb('S05 WINE IRIS', '#28151d', '#f59e0b', 4),
    },
    {
      id: 'S06',
      start: 11.6,
      end: 14.2,
      script: 'Zhang Heng sprinted through the palace gate—because one dragon had just dropped its ball.',
      seen: 'Dark 3D wooden city-gate bars at Z=+1.8 + inventor running from deep courtyard toward lens',
      act: 'Foreground depth-gate occlusion truck as character crosses behind vertical wooden bars',
      camera: 'Foreground-Wipe Reveal (f/1.8 Post)',
      rigId: 'foreground_wipe',
      impactShake: false,
      label: 'parallax_25d',
      transition: 'Match-on-Action (C1 Velocity Carryover)',
      recipe: 'Villain Walking at Camera',
      thumb: makeDemoThumb('S06 GATE BARS', '#18141f', '#facc15', 5),
    },
    {
      id: 'S07',
      start: 14.2,
      end: 16.8,
      script: 'Inside the hollow bronze shell, an inverted pendulum tripped the western lever rod.',
      seen: 'X-Ray top-down cutaway inside bronze jar + central copper pendulum + 8 radial rods',
      act: 'Gimbal-safe -90deg overhead crane dive into rotating mechanical chamber',
      camera: 'Top-Down Flat-Lay Crane (-90deg)',
      rigId: 'top_down_crane',
      impactShake: false,
      label: 'cg_3d',
      transition: 'Whip-Pan Blur Bridge (360° Shutter)',
      recipe: 'Evidence Slam on Table',
      thumb: makeDemoThumb('S07 X-RAY JAR', '#151928', '#fbbf24', 6),
    },
    {
      id: 'S08',
      start: 16.8,
      end: 19.2,
      script: 'Three days later, riders confirmed it: a massive quake had shattered the western frontier.',
      seen: 'Underground tectonic strata cross-section + glowing fault magma + collapsing pillars',
      act: 'Dutch-angle tension tilt + Trauma-Squared collapse camera shake on fault rupture',
      camera: 'Dutch-Angle Tension Tilt (12deg)',
      rigId: 'dutch_tilt',
      impactShake: true,
      label: 'cg_3d',
      transition: 'Match-on-Action (C1 Velocity Carryover)',
      recipe: 'Final Punch-In Payoff',
      thumb: makeDemoThumb('S08 STRATA QUAKE', '#271419', '#f97316', 7),
    },
  ];

  const bhattSeries = [
    0.05, 0.08, 0.07, 0.09, 0.46, 0.08, 0.07, 0.09,
    0.44, 0.08, 0.07, 0.10, 0.08, 0.48, 0.09, 0.07,
    0.08, 0.45, 0.09, 0.08, 0.07, 0.49, 0.10, 0.08,
    0.07, 0.09, 0.46, 0.08, 0.07, 0.09, 0.47, 0.10,
    0.08, 0.07, 0.06, 0.05,
  ];

  return {
    isDemo: true,
    fileName: 'ancient_jar_imperial_cinema_study.mp4',
    fileSizeBytes: 6_840_000,
    width: 1920,
    height: 1080,
    duration: 19.2,
    targetFps: 30,
    sampleFps: 3,
    cutThreshold: 22,
    bpm: 108,
    mood: 'Imperial Bronze Chiaroscuro · 3D Crane & Cutaway Cinema (4.9:1)',
    contrastRatio: '4.9:1',
    edgeDensity: 0.18,
    flatRatio: 0.44,
    detectedStyleKey: 'rick',
    stylePreset: 'rick',
    detectedProductionMode: 'hybrid_3d_2d',
    productionMode: 'hybrid_3d_2d',
    detectedSoundGrammar: 'beat_synced_bgm',
    soundGrammar: 'auto',
    renderTarget: 'hyperframes',
    airGapped: true,
    palette: { bg: '#1a1625', primary: '#b45309', accent: '#facc15', text: '#fefce8' },
    deltas: bhattSeries.map((diff, i) => ({
      t: Number((i * 0.5).toFixed(2)),
      diff,
      isCut: [4, 8, 13, 17, 21, 26, 30].includes(i),
    })),
    audioBins: Array.from({ length: 64 }, (_, i) =>
      Number((0.26 + 0.64 * Math.abs(Math.sin(i * 0.48))).toFixed(3))
    ),
    shots,
  };
}



