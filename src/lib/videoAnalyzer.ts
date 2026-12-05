import {
  CachedFrameMetric,
  PaletteColors,
  ProductionMode,
  SoundGrammar,
  StylePresetKey,
} from '../types/studio';
import {
  autoClassifyStyle,
  bhattacharyyaDist,
  computeHsvHistAndStats,
  computeSobelAndFlat,
  detectCutsFromFrames,
  detectProductionMode,
  detectSoundGrammarFromPcm,
  estimateBpmFromPcm,
  estimateCameraFlow,
  kMeansPalette,
} from './forensics';

export interface VideoAnalysisProgress {
  percent: number;
  stage: string;
}

export interface VideoAnalysisResult {
  bpm: number;
  audioBins: number[];
  detectedSoundGrammar: SoundGrammar;
  frames: CachedFrameMetric[];
  palette: PaletteColors;
  contrastRatio: string;
  mood: string;
  edgeDensity: number;
  flatRatio: number;
  detectedStyleKey: StylePresetKey;
  detectedProductionMode: ProductionMode;
  deltas: ReturnType<typeof detectCutsFromFrames>['deltas'];
  shots: ReturnType<typeof detectCutsFromFrames>['shots'];
}

/**
 * Seeks an HTMLVideoElement safely with a hard timeout so a stalled H.264 GOP
 * frame in Chromium/Safari can never deadlock the offline video scanner.
 */
function seekVideo(
  video: HTMLVideoElement,
  time: number,
  signal?: AbortSignal,
  timeoutMs = 1100
): Promise<boolean> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Scan cancelled', 'AbortError'));
      return;
    }
    const maxTime = Math.max(0, (video.duration || 0) - 0.05);
    const target = Math.max(0, Math.min(time, maxTime));
    if (Math.abs(video.currentTime - target) < 0.01 && video.readyState >= 2) {
      resolve(true);
      return;
    }

    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(ok);
    };

    const onSeeked = () => finish(true);
    const onError = () => finish(false);
    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new DOMException('Scan cancelled', 'AbortError'));
    };

    const timer = window.setTimeout(() => finish(false), timeoutMs);

    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
      signal?.removeEventListener('abort', onAbort);
    };

    video.addEventListener('seeked', onSeeked, { once: true });
    video.addEventListener('error', onError, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });

    try {
      video.currentTime = target;
    } catch {
      finish(false);
    }
  });
}

/**
 * Waits until video metadata/first frame is decoded so auto-analysis on file drop
 * works immediately without requiring a second click.
 */
async function waitForVideoReady(
  video: HTMLVideoElement,
  signal?: AbortSignal,
  timeoutMs = 5000
): Promise<void> {
  if (video.readyState >= 2 && video.duration > 0 && Number.isFinite(video.duration)) {
    return;
  }
  await new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Scan cancelled', 'AbortError'));
      return;
    }
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };
    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new DOMException('Scan cancelled', 'AbortError'));
    };
    const timer = window.setTimeout(done, timeoutMs);
    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener('loadeddata', done);
      video.removeEventListener('canplay', done);
      video.removeEventListener('loadedmetadata', done);
      signal?.removeEventListener('abort', onAbort);
    };
    video.addEventListener('loadeddata', done, { once: true });
    video.addEventListener('canplay', done, { once: true });
    video.addEventListener('loadedmetadata', done, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function analyzeAudioOffline(
  file: File
): Promise<{ bpm: number; bins: number[]; soundGrammar: SoundGrammar }> {
  const fallback = { bpm: 0, bins: [], soundGrammar: 'zero_music_sfx' as SoundGrammar };
  try {
    const buf = await file.arrayBuffer();
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    try {
      const decodePromise = ctx.decodeAudioData(buf.slice(0));
      const timeoutPromise = new Promise<null>((resolve) =>
        window.setTimeout(() => resolve(null), 6000)
      );
      const audioBuf = await Promise.race([decodePromise, timeoutPromise]);
      if (!audioBuf) return fallback;
      const channel = audioBuf.getChannelData(0);
      const { bpm, bins } = estimateBpmFromPcm(channel, audioBuf.sampleRate, 96);
      const soundGrammar = detectSoundGrammarFromPcm(channel, audioBuf.sampleRate, bpm);
      return { bpm, bins, soundGrammar };
    } finally {
      await ctx.close().catch(() => {});
    }
  } catch {
    return fallback;
  }
}

/**
 * Computes an adaptive sampling schedule so short clips (<= 25s) scan at full requested FPS
 * while longer videos (30s–180s) stay within a crisp ~85-frame budget (~4–7s total runtime).
 */
export function computeAdaptiveSampleTimes(duration: number, requestedFps: number): number[] {
  const dur = Math.max(0.5, Math.min(duration || 10, 180));
  const rawCount = Math.max(2, Math.floor(dur * Math.max(0.5, requestedFps)));
  const maxFrames = requestedFps >= 3 ? 60 : requestedFps >= 2 ? 48 : 36;
  const totalSamples = Math.min(rawCount, maxFrames);
  const step = dur / totalSamples;
  const times: number[] = [];
  for (let i = 0; i < totalSamples; i++) {
    times.push(Number((i * step).toFixed(2)));
  }
  return times;
}

async function createScannerVideo(
  src: string,
  signal?: AbortSignal
): Promise<HTMLVideoElement> {
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.src = src;
  v.load();
  await waitForVideoReady(v, signal, 4000);
  return v;
}

function disposeScannerVideo(v: HTMLVideoElement | null): void {
  if (!v) return;
  try {
    v.pause();
    v.removeAttribute('src');
    v.load();
  } catch {
    // ignore cleanup errors
  }
}

export async function runOfflineVideoForensics(params: {
  file: File;
  videoEl: HTMLVideoElement;
  sampleFps: number;
  cutThreshold: number;
  onProgress: (p: VideoAnalysisProgress) => void;
  signal?: AbortSignal;
}): Promise<VideoAnalysisResult> {
  const { file, videoEl, sampleFps, cutThreshold, onProgress, signal } = params;

  onProgress({ percent: 3, stage: 'Preparing video frames...' });
  await waitForVideoReady(videoEl, signal);
  if (signal?.aborted) throw new DOMException('Scan cancelled', 'AbortError');

  const width = videoEl.videoWidth || 1080;
  const height = videoEl.videoHeight || 1920;
  const dur = Math.min(videoEl.duration || 10, 180);
  const sampleTimes = computeAdaptiveSampleTimes(dur, sampleFps);
  const totalSamples = sampleTimes.length;

  onProgress({ percent: 8, stage: 'Analyzing audio rhythm & sound style...' });
  const audioRes = await analyzeAudioOffline(file);
  if (signal?.aborted) throw new DOMException('Scan cancelled', 'AbortError');

  const work = document.createElement('canvas');
  work.width = 160;
  work.height = Math.max(90, Math.round(160 * (height / Math.max(1, width))));
  const wctx = work.getContext('2d', { willReadFrequently: true });
  if (!wctx) throw new Error('Unable to initialize 2D canvas context.');

  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = 200;
  thumbCanvas.height = Math.max(112, Math.round(200 * (height / Math.max(1, width))));
  const tctx = thumbCanvas.getContext('2d');

  const frames: CachedFrameMetric[] = [];
  const paletteSamples: Array<[number, number, number]> = [];
  // Evenly distribute ~2000 color samples across the ENTIRE video duration instead of only frame 1-2
  const samplesPerFrame = Math.max(16, Math.floor(2000 / Math.max(1, totalSamples)));

  let prevHist: Float32Array | null = null;
  let prevLuma: Float32Array | null = null;
  let p10Sum = 0;
  let p90Sum = 0;
  let lumSum = 0;
  let edgeSum = 0;
  let flatSum = 0;
  let consecutiveFailures = 0;
  let decoderResets = 0;

  // Use a dedicated offscreen <video> for frame extraction so the visible UI preview
  // never flickers or stalls, and so we can cleanly reset the decoder if Chromium's
  // seek cache stalls on a long H.264 stream.
  const scanSrc = videoEl.currentSrc || videoEl.src || URL.createObjectURL(file);
  const ownsScanSrc = scanSrc !== videoEl.currentSrc && scanSrc !== videoEl.src;
  let scanEl: HTMLVideoElement = await createScannerVideo(scanSrc, signal);

  try {
    for (let i = 0; i < totalSamples; i++) {
      if (signal?.aborted) throw new DOMException('Scan cancelled', 'AbortError');
      const t = sampleTimes[i];
      let seekOk = await seekVideo(scanEl, t, signal, 1400);
      if (!seekOk && decoderResets < 3) {
        // Reset Chromium's offscreen H.264 decoder pipeline and retry once
        decoderResets++;
        disposeScannerVideo(scanEl);
        scanEl = await createScannerVideo(scanSrc, signal);
        seekOk = await seekVideo(scanEl, t, signal, 1800);
      }
      if (!seekOk) {
        consecutiveFailures++;
        if (consecutiveFailures >= 5 && frames.length >= 2) break;
        continue;
      }
      consecutiveFailures = 0;

      wctx.drawImage(scanEl, 0, 0, work.width, work.height);
      const rgba = wctx.getImageData(0, 0, work.width, work.height).data;

      const stats = computeHsvHistAndStats(rgba, work.width, work.height);
      const bhatt = prevHist ? bhattacharyyaDist(prevHist, stats.hist) : 0;
      const flow = prevLuma
        ? estimateCameraFlow(prevLuma, stats.luma, work.width, work.height)
        : { tx: 0, ty: 0, div: 0, mag: 0 };
      const sf = computeSobelAndFlat(stats.luma, work.width, work.height);

      prevHist = stats.hist;
      prevLuma = stats.luma;
      p10Sum += stats.p10;
      p90Sum += stats.p90;
      lumSum += stats.meanY;
      edgeSum += sf.edgeDensity;
      flatSum += sf.flatRatio;

      const totalPixels = work.width * work.height;
      const pixelStride = Math.max(1, Math.floor(totalPixels / samplesPerFrame));
      for (let px = 0; px < totalPixels; px += pixelStride) {
        const idx = px * 4;
        paletteSamples.push([rgba[idx], rgba[idx + 1], rgba[idx + 2]]);
      }

      // Capture compact thumbnail inline during single pass (zero second-pass seeks!)
      let thumbUrl = '';
      if (tctx) {
        tctx.drawImage(scanEl, 0, 0, thumbCanvas.width, thumbCanvas.height);
        thumbUrl = thumbCanvas.toDataURL('image/jpeg', 0.72);
      }

      frames.push({
        t: Number(t.toFixed(2)),
        bhatt,
        meanRgb: stats.meanRgb,
        varY: stats.varY,
        flow,
        edgeDensity: sf.edgeDensity,
        flatRatio: sf.flatRatio,
        thumbUrl,
        hist: Array.from(stats.hist),
      });

      onProgress({
        percent: Math.round(12 + ((i + 1) / totalSamples) * 85),
        stage: `Extracting style & camera motion (${i + 1}/${totalSamples})...`,
      });
    }
  } finally {
    disposeScannerVideo(scanEl);
    if (ownsScanSrc) URL.revokeObjectURL(scanSrc);
  }

  const { deltas, shots } = detectCutsFromFrames(frames, dur, cutThreshold);

  const frameCount = Math.max(1, frames.length);
  const avgLum = lumSum / frameCount;
  const kfNum = p90Sum / Math.max(1, p10Sum);
  const kfRatio = kfNum.toFixed(1);
  const contrastRatio = `${kfRatio}:1`;
  const edgeDensity = Number((edgeSum / frameCount).toFixed(3));
  const flatRatio = Number((flatSum / frameCount).toFixed(3));
  const palette = kMeansPalette(paletteSamples);
  const mood =
    kfNum >= 4.0 && avgLum < 110
      ? `Dramatic Low-Key (${kfRatio}:1)`
      : avgLum > 150
      ? `Bright High-Key (${kfRatio}:1)`
      : `Balanced Cinematic (${kfRatio}:1)`;
  const detectedStyleKey = autoClassifyStyle(
    width,
    height,
    dur,
    shots.length,
    avgLum,
    audioRes.bpm,
    edgeDensity,
    flatRatio
  );
  const detectedProductionMode = detectProductionMode(edgeDensity, flatRatio, detectedStyleKey);

  onProgress({ percent: 100, stage: 'Style & camera movement extraction complete.' });

  return {
    bpm: audioRes.bpm,
    audioBins: audioRes.bins,
    detectedSoundGrammar: audioRes.soundGrammar,
    frames,
    palette,
    contrastRatio,
    mood,
    edgeDensity,
    flatRatio,
    detectedStyleKey,
    detectedProductionMode,
    deltas,
    shots,
  };
}
