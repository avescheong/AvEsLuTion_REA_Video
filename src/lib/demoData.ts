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
