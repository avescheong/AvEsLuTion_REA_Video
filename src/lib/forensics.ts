import {
  CachedFrameMetric,
  CameraRigId,
  DeltaPoint,
  OpticalFlowVector,
  PaletteColors,
  PRESETS,
  ProductionMode,
  ProductionModeSelection,
  SCENE_RECIPES,
  ShotItem,
  SoundGrammar,
  SoundGrammarSelection,
  StylePresetInfo,
  StylePresetKey,
  StylePresetSelection,
} from '../types/studio';

export function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
  );
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [15, 23, 42];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance(r: number, g: number, b: number): number {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

/** WCAG 2.1 contrast ratio between two hex colors (1.0 to 21.0) */
export function getContrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(...hexToRgb(hexA));
  const l2 = relativeLuminance(...hexToRgb(hexB));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

/** Returns an AA-compliant text hex (#f8fafc or #0f172a) against the given background hex */
export function ensureAccessibleTextColor(bgHex: string): string {
  const lightRatio = getContrastRatio(bgHex, '#f8fafc');
  const darkRatio = getContrastRatio(bgHex, '#0f172a');
  return lightRatio >= darkRatio ? '#f8fafc' : '#0f172a';
}

export function getActivePreset(
  selection: StylePresetSelection,
  detectedKey: StylePresetKey
): StylePresetInfo {
  const key = selection === 'auto' ? detectedKey : selection;
  return PRESETS[key] || PRESETS.zack;
}

export function autoClassifyStyle(
  w: number,
  h: number,
  dur: number,
  shotCount: number,
  avgLum: number,
  bpm: number,
  edgeDensity = 0.14,
  flatRatio = 0.4
): StylePresetKey {
  const cpm = dur > 0 ? (shotCount / dur) * 60 : 25;
  const isLandscape = w > h;
  // Hand-inked retro 2.5D caricature / illustrated shorts: high flat shading + crisp ink edges, often zero/low music
  if (!isLandscape && flatRatio >= 0.48 && edgeDensity >= 0.13) return 'zelva';
  if (isLandscape && avgLum < 105) return 'fern';
  if (isLandscape) return 'vox';
  if (avgLum > 160 && cpm >= 20) return 'roblox';
  if (bpm >= 122 && cpm >= 28) return 'pixel';
  if (cpm >= 32) return 'zack';
  return 'rick';
}

/**
 * Routes a reference video into the right visual production pipeline based on measured
 * Sobel edge density, flat shading ratio, and active style archetype (fixes Mistake #1:
 * never force Pure 3D Code on hand-inked/illustrated 2.5D styles).
 */
export function detectProductionMode(
  edgeDensity: number,
  flatRatio: number,
  styleKey: StylePresetKey
): ProductionMode {
  if (styleKey === 'zelva' || styleKey === 'vox') return 'parallax_25d';
  if (styleKey === 'rick') return 'hybrid_3d_2d';
  if (flatRatio >= 0.48 && edgeDensity >= 0.13) return 'parallax_25d';
  if (flatRatio >= 0.44 && edgeDensity >= 0.09) return 'hybrid_3d_2d';
  return 'pure_3d';
}

export function getActiveProductionMode(
  selection: ProductionModeSelection,
  detected: ProductionMode
): ProductionMode {
  return selection === 'auto' ? detected : selection;
}

export function getActiveSoundGrammar(
  selection: SoundGrammarSelection,
  detected: SoundGrammar
): SoundGrammar {
  return selection === 'auto' ? detected : selection;
}

/**
 * Classifies reference audio into Zero-Music Dry VO + SFX vs Beat-Synced BGM vs Ambient Doc
 * by measuring sustained energy floor (P15/P85 ratio), speech pause ratio, and BPM lock.
 */
export function detectSoundGrammarFromPcm(
  samples: Float32Array,
  sampleRate: number,
  bpm: number
): SoundGrammar {
  if (!samples.length || sampleRate <= 0) return 'zero_music_sfx';

  const frameLen = Math.max(1, Math.round(sampleRate * 0.025)); // 25ms RMS windows
  const numFrames = Math.floor(samples.length / frameLen);
  if (numFrames < 10) return bpm >= 95 ? 'beat_synced_bgm' : 'zero_music_sfx';

  const rmsList: number[] = [];
  let maxRms = 0;
  for (let f = 0; f < numFrames; f++) {
    let sq = 0;
    const base = f * frameLen;
    const stride = Math.max(1, Math.floor(frameLen / 32));
    let cnt = 0;
    for (let j = 0; j < frameLen && base + j < samples.length; j += stride) {
      const v = samples[base + j];
      sq += v * v;
      cnt++;
    }
    const r = Math.sqrt(sq / Math.max(1, cnt));
    rmsList.push(r);
    if (r > maxRms) maxRms = r;
  }

  if (maxRms < 0.003) return 'zero_music_sfx';

  const sorted = [...rmsList].sort((a, b) => a - b);
  const p15 = sorted[Math.floor(sorted.length * 0.15)];
  const p85 = Math.max(1e-5, sorted[Math.floor(sorted.length * 0.85)]);
  const floorRatio = p15 / p85;

  const pauseThreshold = p85 * 0.14;
  const pauseFrames = rmsList.filter((r) => r <= pauseThreshold).length;
  const pauseRatio = pauseFrames / rmsList.length;

  // Dry voiceover + SFX has distinct silent/room-tone pauses between clauses and a low sustained floor
  if (floorRatio < 0.12 || pauseRatio >= 0.22 || bpm === 0) {
    return 'zero_music_sfx';
  }
  if (bpm >= 95 && floorRatio >= 0.2) {
    return 'beat_synced_bgm';
  }
  return 'ambient_doc';
}

export function suggestSceneRecipe(camera: string, idx: number, total: number): string {
  if (idx === 0) return 'Villain Walking at Camera';
  if (idx === total - 1) return 'Final Punch-In Payoff';
  if (camera.includes('Truck') || camera.includes('Pan')) return 'Crowd Sideways Sweep';
  if (camera.includes('Crash Zoom')) return 'Evidence Slam on Table';
  if (camera.includes('Static')) return 'Victim Tight Close-Up';
  if (camera.includes('Dolly-In')) return 'Parallax Street Dolly';
  if (camera.includes('Tilt') || camera.includes('Pedestal')) return 'Looming Silhouette';
  if (camera.includes('Orbit')) return 'Dramatic Desk Reveal';
  return SCENE_RECIPES[idx % SCENE_RECIPES.length];
}

export interface HsvFrameStats {
  hist: Float32Array;
  luma: Float32Array;
  meanY: number;
  varY: number;
  p10: number;
  p90: number;
  meanRgb: number;
}

export function computeHsvHistAndStats(
  rgba: Uint8ClampedArray | Uint8Array,
  w: number,
  h: number
): HsvFrameStats {
  const hist = new Float32Array(64); // 32 H + 16 S + 16 V
  const luma = new Float32Array(w * h);
  const lumaBins = new Uint32Array(256);
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let ySum = 0;
  let ySqSum = 0;
  const n = Math.max(1, w * h);

  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    rSum += r;
    gSum += g;
    bSum += b;
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    luma[i] = y;
    ySum += y;
    ySqSum += y * y;
    lumaBins[Math.min(255, Math.max(0, y | 0))]++;

    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const mx = Math.max(rn, gn, bn);
    const mn = Math.min(rn, gn, bn);
    const d = mx - mn;
    let hh = 0;
    if (d > 1e-5) {
      if (mx === rn) hh = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
      else if (mx === gn) hh = ((bn - rn) / d + 2) / 6;
      else hh = ((rn - gn) / d + 4) / 6;
    }
    const ss = mx > 1e-5 ? d / mx : 0;
    hist[Math.min(31, (hh * 32) | 0)]++;
    hist[32 + Math.min(15, (ss * 16) | 0)]++;
    hist[48 + Math.min(15, (mx * 16) | 0)]++;
  }

  for (let k = 0; k < 64; k++) hist[k] /= n * 3;
  const meanY = ySum / n;
  const varY = Math.max(0, ySqSum / n - meanY * meanY);

  let acc = 0;
  let p10 = 10;
  let p90 = 220;
  let foundP10 = false;
  for (let b = 0; b < 256; b++) {
    acc += lumaBins[b];
    if (!foundP10 && acc >= n * 0.1) {
      p10 = Math.max(1, b);
      foundP10 = true;
    }
    if (acc >= n * 0.9) {
      p90 = Math.max(1, b);
      break;
    }
  }

  return {
    hist,
    luma,
    meanY,
    varY,
    p10,
    p90,
    meanRgb: (rSum + gSum + bSum) / (3 * n),
  };
}

export function bhattacharyyaDist(
  h1: ArrayLike<number>,
  h2: ArrayLike<number>
): number {
  let bc = 0;
  const len = Math.min(h1.length, h2.length);
  for (let i = 0; i < len; i++) {
    bc += Math.sqrt(Math.max(0, h1[i] * h2[i]));
  }
  return Math.sqrt(Math.max(0, 1 - Math.min(1, bc)));
}

export function estimateCameraFlow(
  prevLuma: Float32Array,
  currLuma: Float32Array,
  w: number,
  h: number
): OpticalFlowVector {
  const bs = 8;
  const sr = 8;
  const pts: Array<{ x: number; y: number; u: number; v: number }> = [];

  for (let by = bs * 2; by < h - bs * 2; by += bs * 2) {
    for (let bx = bs * 2; bx < w - bs * 2; bx += bs * 2) {
      let bestDx = 0;
      let bestDy = 0;
      let bestSad = 1e12;
      let baseSad = 0;
      for (let dy = -sr; dy <= sr; dy += 2) {
        for (let dx = -sr; dx <= sr; dx += 2) {
          let sad = 0;
          for (let y = 0; y < bs; y += 2) {
            const row1 = (by + y) * w + bx;
            const row2 = (by + y + dy) * w + (bx + dx);
            for (let x = 0; x < bs; x += 2) {
              sad += Math.abs(prevLuma[row1 + x] - currLuma[row2 + x]);
            }
          }
          if (dx === 0 && dy === 0) baseSad = sad;
          if (sad < bestSad) {
            bestSad = sad;
            bestDx = dx;
            bestDy = dy;
          }
        }
      }
      // Lower threshold (65) captures smooth cel-shaded/3D toon motion without false noise
      if (baseSad > 65) {
        pts.push({ x: bx - w / 2, y: by - h / 2, u: bestDx, v: bestDy });
      }
    }
  }

  if (pts.length < 4) return { tx: 0, ty: 0, div: 0, mag: 0 };
  const us = pts.map((p) => p.u).sort((a, b) => a - b);
  const vs = pts.map((p) => p.v).sort((a, b) => a - b);
  const tx = us[(us.length / 2) | 0];
  const ty = vs[(vs.length / 2) | 0];

  let num = 0;
  let den = 0;
  for (const p of pts) {
    const du = p.u - tx;
    const dv = p.v - ty;
    num += p.x * du + p.y * dv;
    den += p.x * p.x + p.y * p.y;
  }
  const div = den > 1 ? (2 * num) / den : 0;
  return { tx, ty, div, mag: Math.hypot(tx, ty) };
}

export function classifyCameraFromFlow(flows: OpticalFlowVector[]): string {
  if (!flows.length) return 'Static Lock (FOV 45)';
  const avgTx = flows.reduce((a, f) => a + f.tx, 0) / flows.length;
  const avgTy = flows.reduce((a, f) => a + f.ty, 0) / flows.length;
  const avgDiv = flows.reduce((a, f) => a + f.div, 0) / flows.length;
  const avgMag = flows.reduce((a, f) => a + f.mag, 0) / flows.length;
  const maxAbsTx = flows.reduce((m, f) => Math.max(m, Math.abs(f.tx)), 0);

  let jitter = 0;
  for (let i = 1; i < flows.length - 1; i++) {
    jitter += Math.hypot(
      flows[i + 1].tx - 2 * flows[i].tx + flows[i - 1].tx,
      flows[i + 1].ty - 2 * flows[i].ty + flows[i - 1].ty
    );
  }
  const avgJitter = jitter / Math.max(1, flows.length - 2);

  // Fast snap zoom / crash push
  if (avgDiv > 0.065) return 'Crash Zoom (snap)';
  // Combined lateral + zoom divergence indicates a 3D orbital/arc camera move
  if (Math.abs(avgTx) >= 1.1 && Math.abs(avgDiv) >= 0.012) {
    return 'Orbit / Arc 35deg';
  }
  // Combined push-in + vertical rise/drop
  if (avgDiv > 0.018 && Math.abs(avgTy) >= 1.2) {
    return 'Low-Angle Power Push';
  }
  // Combined pull-out + vertical crane sweep
  if (avgDiv < -0.018 && Math.abs(avgTy) >= 1.2) {
    return 'Top-Down Flat-Lay Crane (-90deg)';
  }
  if (avgDiv > 0.018) return 'Dolly-In (45->35 easeOut)';
  if (avgDiv < -0.018) return 'Dolly-Out (35->50 easeInOut)';
  // Fast horizontal whip-pan
  if (Math.abs(avgTx) > 4.2 || (maxAbsTx >= 5.8 && Math.abs(avgTx) > 2.2)) {
    return 'Whip Pan (fast)';
  }
  if (Math.abs(avgTx) > 1.2 && Math.abs(avgTx) >= Math.abs(avgTy)) {
    return avgTx > 0 ? 'Truck Left (linear)' : 'Truck Right (linear)';
  }
  if (Math.abs(avgTy) > 1.2) {
    return avgTy > 0 ? 'Tilt Up (reveal)' : 'Pedestal Down';
  }
  if (avgJitter > 1.6 || (flows.length >= 2 && avgMag >= 0.85)) {
    return 'Handheld Drift (subtle)';
  }
  return 'Static Lock (FOV 45)';
}

export function mapCameraLabelToRigId(camera: string, transition = ''): CameraRigId {
  const cam = camera.toLowerCase();
  if (cam.includes('crash zoom')) return 'crash_zoom';
  if (cam.includes('whip')) return 'whip_pan';
  if (cam.includes('orbit') || cam.includes('arc')) return 'orbital_hero';
  if (cam.includes('top-down') || cam.includes('crane')) return 'top_down_crane';
  if (cam.includes('low-angle')) return 'low_angle_push';
  if (cam.includes('portal') || cam.includes('pupil')) return 'portal_flythrough';
  if (cam.includes('dolly zoom') || cam.includes('vertigo')) return 'dolly_zoom';
  if (cam.includes('dolly-in')) return 'low_angle_push';
  if (cam.includes('dolly-out')) return 'dolly_zoom';
  if (cam.includes('truck') || cam.includes('pan')) return 'parallax_truck';
  if (cam.includes('tilt') || cam.includes('pedestal')) return 'stepped_map_tilt';
  if (cam.includes('handheld') || cam.includes('drift')) return 'handheld_breath';
  const tr = transition.toLowerCase();
  if (tr.includes('portal')) return 'portal_flythrough';
  if (tr.includes('whip')) return 'whip_pan';
  return 'rack_focus';
}

export function computeSobelAndFlat(
  luma: Float32Array,
  w: number,
  h: number
): { edgeDensity: number; flatRatio: number } {
  let edges = 0;
  let flat = 0;
  let total = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const gx =
        -luma[idx - w - 1] +
        luma[idx - w + 1] -
        2 * luma[idx - 1] +
        2 * luma[idx + 1] -
        luma[idx + w - 1] +
        luma[idx + w + 1];
      const gy =
        -luma[idx - w - 1] -
        2 * luma[idx - w] -
        luma[idx - w + 1] +
        luma[idx + w - 1] +
        2 * luma[idx + w] +
        luma[idx + w + 1];
      const mag = Math.hypot(gx, gy);
      if (mag > 48) edges++;
      if (mag <= 4) flat++;
      total++;
    }
  }
  return {
    edgeDensity: edges / Math.max(1, total),
    flatRatio: flat / Math.max(1, total),
  };
}

export function kMeansPalette(samples: Array<[number, number, number]>): PaletteColors {
  if (samples.length < 8) {
    return { bg: '#0f172a', primary: '#2563eb', accent: '#60a5fa', text: '#f8fafc' };
  }
  const K = 4;
  const centroids: Array<[number, number, number]> = [[...samples[0]]];

  for (let c = 1; c < K; c++) {
    let best = samples[0];
    let maxD = -1;
    for (const s of samples) {
      let minD = 1e12;
      for (const cen of centroids) {
        const d = (s[0] - cen[0]) ** 2 + (s[1] - cen[1]) ** 2 + (s[2] - cen[2]) ** 2;
        if (d < minD) minD = d;
      }
      if (minD > maxD) {
        maxD = minD;
        best = s;
      }
    }
    centroids.push([...best]);
  }

  const counts = new Uint32Array(K);
  for (let iter = 0; iter < 8; iter++) {
    const sums: Array<[number, number, number]> = Array.from({ length: K }, () => [0, 0, 0]);
    counts.fill(0);
    for (const s of samples) {
      let bi = 0;
      let bd = 1e12;
      for (let k = 0; k < K; k++) {
        const d =
          (s[0] - centroids[k][0]) ** 2 +
          (s[1] - centroids[k][1]) ** 2 +
          (s[2] - centroids[k][2]) ** 2;
        if (d < bd) {
          bd = d;
          bi = k;
        }
      }
      sums[bi][0] += s[0];
      sums[bi][1] += s[1];
      sums[bi][2] += s[2];
      counts[bi]++;
    }
    for (let k = 0; k < K; k++) {
      if (counts[k] > 0) {
        centroids[k] = [sums[k][0] / counts[k], sums[k][1] / counts[k], sums[k][2] / counts[k]];
      }
    }
  }

  const ranked = centroids.map((c, i) => ({
    idx: i,
    rgb: c,
    count: counts[i],
    lum: 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2],
    sat: Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]),
  }));
  const byLum = [...ranked].sort((a, b) => a.lum - b.lum);
  const bgCluster = byLum[0];
  const bySat = [...ranked].sort((a, b) => b.sat - a.sat);
  const accentCluster = bySat.find((c) => c.idx !== bgCluster.idx) || bySat[0];
  const byCount = [...ranked].sort((a, b) => b.count - a.count);
  const primaryCluster =
    byCount.find((c) => c.idx !== bgCluster.idx && c.idx !== accentCluster.idx) ||
    byCount.find((c) => c.idx !== bgCluster.idx) ||
    byCount[0];

  const bgHex = rgbToHex(bgCluster.rgb[0], bgCluster.rgb[1], bgCluster.rgb[2]);
  const accentHex = rgbToHex(accentCluster.rgb[0], accentCluster.rgb[1], accentCluster.rgb[2]);
  const primaryHex = rgbToHex(primaryCluster.rgb[0], primaryCluster.rgb[1], primaryCluster.rgb[2]);

  return {
    bg: bgHex,
    primary: primaryHex,
    accent: accentHex,
    text: ensureAccessibleTextColor(bgHex),
  };
}

/**
 * Pure onset-flux + autocorrelation BPM estimator from mono PCM samples.
 * Returns 0 for silent/near-silent signals instead of fabricating a fake BPM.
 */
export function estimateBpmFromPcm(
  samples: Float32Array,
  sampleRate: number,
  visualBinsCount = 96
): { bpm: number; bins: number[] } {
  if (!samples.length || sampleRate <= 0) {
    return { bpm: 0, bins: [] };
  }

  // Check overall RMS energy to detect silence
  let totalSq = 0;
  const stride = Math.max(1, Math.floor(samples.length / 20000));
  let checked = 0;
  for (let i = 0; i < samples.length; i += stride) {
    totalSq += samples[i] * samples[i];
    checked++;
  }
  const rms = Math.sqrt(totalSq / Math.max(1, checked));
  if (rms < 0.002) {
    return { bpm: 0, bins: new Array(visualBinsCount).fill(0) };
  }

  // Visual energy envelope bins
  const binStep = Math.max(1, Math.floor(samples.length / visualBinsCount));
  const rawBins: number[] = [];
  for (let i = 0; i < visualBinsCount; i++) {
    let sum = 0;
    const start = i * binStep;
    const innerStride = Math.max(1, Math.floor(binStep / 64));
    let cnt = 0;
    for (let j = 0; j < binStep && start + j < samples.length; j += innerStride) {
      sum += Math.abs(samples[start + j]);
      cnt++;
    }
    rawBins.push(sum / Math.max(1, cnt));
  }
  const maxBin = Math.max(...rawBins, 1e-4);
  const bins = rawBins.map((v) => Number((v / maxBin).toFixed(4)));

  // Compute half-wave rectified energy onset envelope at ~100 Hz (10ms hop)
  const hop = Math.max(1, Math.round(sampleRate * 0.01));
  const envRate = sampleRate / hop;
  const numFrames = Math.floor(samples.length / hop);
  if (numFrames < 60) {
    return { bpm: 0, bins };
  }

  const energies = new Float32Array(numFrames);
  for (let f = 0; f < numFrames; f++) {
    let e = 0;
    const base = f * hop;
    for (let j = 0; j < hop; j += 4) {
      const s = samples[base + j];
      e += s * s;
    }
    energies[f] = Math.sqrt(e / Math.max(1, hop / 4));
  }

  const flux = new Float32Array(numFrames);
  let meanFlux = 0;
  for (let f = 1; f < numFrames; f++) {
    const diff = energies[f] - energies[f - 1];
    flux[f] = diff > 0 ? diff : 0;
    meanFlux += flux[f];
  }
  meanFlux /= numFrames;
  if (meanFlux < 1e-5) {
    return { bpm: 0, bins };
  }

  // Subtract mean for zero-centered autocorrelation
  for (let f = 0; f < numFrames; f++) {
    flux[f] = Math.max(0, flux[f] - meanFlux * 0.5);
  }

  // Autocorrelation across lag range corresponding to 65..185 BPM
  const minLag = Math.max(1, Math.floor((60 / 185) * envRate));
  const maxLag = Math.min(numFrames - 1, Math.ceil((60 / 65) * envRate));

  let bestLag = 0;
  let bestScore = -1;
  let lagZero = 0;
  for (let i = 0; i < numFrames; i++) lagZero += flux[i] * flux[i];
  if (lagZero < 1e-7) return { bpm: 0, bins };

  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    const limit = numFrames - lag;
    for (let i = 0; i < limit; i++) {
      corr += flux[i] * flux[i + lag];
    }
    const normCorr = corr / Math.max(1, limit);
    // Gentle perceptual tempo prior centered around ~120 BPM (avoids sub-harmonic lock)
    const candidateBpm = (60 * envRate) / lag;
    const prior = 1 - 0.12 * Math.pow((candidateBpm - 122) / 65, 2);
    const score = normCorr * prior;
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }

  if (bestLag <= 0) return { bpm: 0, bins };
  const bpm = Math.round((60 * envRate) / bestLag);
  return { bpm: Math.max(60, Math.min(190, bpm)), bins };
}

/**
 * Pure re-runnable adaptive cut detector operating on cached frame metrics.
 * Allows instant live cut sensitivity adjustment without re-decoding video frames.
 */
export function detectCutsFromFrames(
  frames: CachedFrameMetric[],
  duration: number,
  thresholdPercent: number,
  manualCutOverrides?: Set<number>
): { deltas: DeltaPoint[]; shots: ShotItem[] } {
  if (!frames.length) {
    return { deltas: [], shots: [] };
  }

  const thresh = Math.max(0.05, Math.min(0.95, thresholdPercent / 100));
  const adaptRatioThresh = 1.45 + thresh * 3.5;

  const deltas: DeltaPoint[] = [];
  const cutIndices: number[] = [0];
  const cutTransitions: string[] = ['Match-on-Action (C1 Velocity Carryover)'];

  for (let i = 0; i < frames.length; i++) {
    const sVal = frames[i].bhatt;
    let nSum = 0;
    let nCnt = 0;
    for (let w = -2; w <= 2; w++) {
      if (w === 0 || i + w < 0 || i + w >= frames.length) continue;
      nSum += frames[i + w].bhatt;
      nCnt++;
    }
    const localMean = nCnt ? nSum / nCnt : 0.05;
    const ratio = localMean > 0.005 ? sVal / localMean : sVal >= thresh ? 10 : 0;
    const lastCutIdx = cutIndices[cutIndices.length - 1];
    const minGapOk = frames[i].t - frames[lastCutIdx].t >= 0.7;

    let isFlashStrobe = false;
    if (
      i >= 2 &&
      i + 2 < frames.length &&
      frames[i - 2].hist &&
      frames[i + 2].hist
    ) {
      isFlashStrobe = bhattacharyyaDist(frames[i - 2].hist!, frames[i + 2].hist!) < 0.16;
    }

    const isFadeBlack =
      frames[i].meanRgb <= 14 && (i === 0 || frames[i - 1].meanRgb > 18);
    const isDissolve =
      i >= 2 &&
      sVal > thresh * 0.55 &&
      frames[i - 1].bhatt > thresh * 0.55 &&
      frames[i].varY < frames[i - 1].varY * 0.88;

    let isCut = false;
    let transLabel = 'Match-on-Action (C1 Velocity Carryover)';

    if (manualCutOverrides) {
      if (i > 0 && manualCutOverrides.has(i)) {
        isCut = true;
        transLabel = 'Match-on-Action (C1 Velocity Carryover)';
      }
    } else if (i > 0 && minGapOk && !isFlashStrobe) {
      if (isFadeBlack) {
        isCut = true;
        transLabel = 'Fade to/from Black';
      } else if (ratio >= adaptRatioThresh && sVal >= thresh * 0.65) {
        isCut = true;
        const fl = frames[i].flow;
        if (Math.abs(fl.tx) > 2.2) transLabel = 'Whip-Pan Blur Bridge (360° Shutter)';
        else if (Math.abs(fl.div) > 0.025) transLabel = 'Dolly-Through Portal (FOV Ramp)';
        else transLabel = 'Match-on-Action (C1 Velocity Carryover)';
      } else if (isDissolve) {
        isCut = true;
        transLabel = 'Cross-Dissolve Blend';
      }
    }

    if (isCut) {
      cutIndices.push(i);
      cutTransitions.push(transLabel);
    }
    deltas.push({ t: frames[i].t, diff: sVal, isCut });
  }

  const shots: ShotItem[] = cutIndices.map((ci, idx) => {
    const nextCi = idx < cutIndices.length - 1 ? cutIndices[idx + 1] : frames.length;
    const seg = frames.slice(ci, nextCi);
    // Exclude seg[0] when possible because its optical flow crosses the scene-cut boundary
    const intraShotFlows = (seg.length > 1 ? seg.slice(1) : seg).map((x) => x.flow);
    const camMove = classifyCameraFromFlow(intraShotFlows);
    const avgFlat =
      seg.reduce((a, x) => a + x.flatRatio, 0) / Math.max(1, seg.length);
    const avgEdge =
      seg.reduce((a, x) => a + x.edgeDensity, 0) / Math.max(1, seg.length);
    const shotLabel =
      avgFlat > 0.52 && avgEdge > 0.08
        ? 'code_render'
        : avgFlat > 0.28
        ? 'cg_3d'
        : 'live_action';
    const endT = idx < cutIndices.length - 1 ? frames[nextCi].t : duration;
    const midIdx = Math.min(frames.length - 1, ci + Math.floor(seg.length / 2));
    const transLabel = cutTransitions[idx] || 'Match-on-Action (C1 Velocity Carryover)';
    const fallbackThumb =
      frames[midIdx].thumbUrl || seg.find((f) => f.thumbUrl)?.thumbUrl || '';

    return {
      id: 'S' + String(idx + 1).padStart(2, '0'),
      start: Number(frames[ci].t.toFixed(2)),
      end: Number(endT.toFixed(2)),
      script:
        idx === 0 ? 'Visual hook + opening line' : `Beat ${idx + 1} explanation / reveal`,
      seen:
        shotLabel === 'code_render'
          ? '3D UI cards / kinetic graphics'
          : '3D hero subject + environment props',
      act: camMove.includes('Static')
        ? 'Focused hero motion + subtle parallax'
        : 'Continuous camera-linked motion',
      camera: camMove,
      rigId: mapCameraLabelToRigId(camMove, transLabel),
      label: shotLabel,
      transition: transLabel,
      recipe: suggestSceneRecipe(camMove, idx, cutIndices.length),
      thumb: fallbackThumb,
    };
  });

  return { deltas, shots };
}

export interface ShotValidationIssue {
  shotId: string;
  message: string;
}

export function validateShots(shots: ShotItem[]): ShotValidationIssue[] {
  const issues: ShotValidationIssue[] = [];
  if (shots.length === 0) {
    issues.push({ shotId: 'ALL', message: 'Timeline has 0 shots. Add at least one shot before exporting.' });
    return issues;
  }
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i];
    if (Number.isNaN(s.start) || Number.isNaN(s.end) || s.start < 0 || s.end <= s.start) {
      issues.push({
        shotId: s.id,
        message: `${s.id} has invalid time range (${s.start}s–${s.end}s). End must be greater than start.`,
      });
    }
    if (i > 0 && s.start < shots[i - 1].end - 0.01) {
      issues.push({
        shotId: s.id,
        message: `${s.id} starts at ${s.start}s before ${shots[i - 1].id} ends (${shots[i - 1].end}s).`,
      });
    }
  }
  return issues;
}

export function renumberShots(shots: ShotItem[]): ShotItem[] {
  return shots.map((s, idx) => ({
    ...s,
    id: 'S' + String(idx + 1).padStart(2, '0'),
  }));
}

export function splitShot(shots: ShotItem[], index: number): ShotItem[] {
  if (index < 0 || index >= shots.length) return shots;
  const target = shots[index];
  const dur = target.end - target.start;
  if (dur < 0.4) return shots;
  const mid = Number((target.start + dur / 2).toFixed(2));
  const first: ShotItem = { ...target, end: mid };
  const second: ShotItem = {
    ...target,
    start: mid,
    script: `${target.script} (Part 2)`,
  };
  const next = [...shots.slice(0, index), first, second, ...shots.slice(index + 1)];
  return renumberShots(next);
}

export function reorderShots(shots: ShotItem[], fromIndex: number, toIndex: number): ShotItem[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= shots.length ||
    toIndex >= shots.length ||
    fromIndex === toIndex
  ) {
    return shots;
  }
  const copy = [...shots];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);

  // Recalculate contiguous start/end timestamps preserving each shot's duration
  let cursor = 0;
  const retimed = copy.map((s) => {
    const dur = Math.max(0.5, Number((s.end - s.start).toFixed(2)));
    const start = Number(cursor.toFixed(2));
    const end = Number((cursor + dur).toFixed(2));
    cursor = end;
    return { ...s, start, end };
  });
  return renumberShots(retimed);
}
