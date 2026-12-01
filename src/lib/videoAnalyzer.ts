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

function seekVideo(video: HTMLVideoElement, time: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Scan cancelled', 'AbortError'));
      return;
    }
    const target = Math.min(time, Math.max(0, (video.duration || 0) - 0.04));
    if (Math.abs(video.currentTime - target) < 0.005) {
      resolve();
      return;
    }
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onAbort = () => {
      cleanup();
      reject(new DOMException('Scan cancelled', 'AbortError'));
    };
    const cleanup = () => {
      video.removeEventListener('seeked', onSeeked);
      signal?.removeEventListener('abort', onAbort);
    };
    video.addEventListener('seeked', onSeeked, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });
    video.currentTime = target;
  });
}

async function analyzeAudioOffline(
  file: File
): Promise<{ bpm: number; bins: number[]; soundGrammar: SoundGrammar }> {
  try {
    const buf = await file.arrayBuffer();
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    try {
      const audioBuf = await ctx.decodeAudioData(buf.slice(0));
      const channel = audioBuf.getChannelData(0);
      const { bpm, bins } = estimateBpmFromPcm(channel, audioBuf.sampleRate, 96);
      const soundGrammar = detectSoundGrammarFromPcm(channel, audioBuf.sampleRate, bpm);
      return { bpm, bins, soundGrammar };
    } finally {
      await ctx.close();
    }
  } catch {
    return { bpm: 0, bins: [], soundGrammar: 'zero_music_sfx' };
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
  const width = videoEl.videoWidth || 1080;
  const height = videoEl.videoHeight || 1920;
  const dur = Math.min(videoEl.duration || 10, 180);
  const totalSamples = Math.max(2, Math.floor(dur * sampleFps));

  onProgress({ percent: 4, stage: 'Decoding audio track for BPM & Sound Grammar analysis...' });
  const audioRes = await analyzeAudioOffline(file);
  if (signal?.aborted) throw new DOMException('Scan cancelled', 'AbortError');

  const work = document.createElement('canvas');
  work.width = 160;
  work.height = Math.max(90, Math.round(160 * (height / Math.max(1, width))));
  const wctx = work.getContext('2d', { willReadFrequently: true });
  if (!wctx) throw new Error('Unable to initialize 2D canvas context.');

  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = 320;
  thumbCanvas.height = Math.round(320 * (height / Math.max(1, width)));
  const tctx = thumbCanvas.getContext('2d');

  const frames: CachedFrameMetric[] = [];
  const paletteSamples: Array<[number, number, number]> = [];
  let prevHist: Float32Array | null = null;
  let prevLuma: Float32Array | null = null;
  let p10Sum = 0;
  let p90Sum = 0;
  let lumSum = 0;
  let edgeSum = 0;
  let flatSum = 0;

  for (let i = 0; i < totalSamples; i++) {
    if (signal?.aborted) throw new DOMException('Scan cancelled', 'AbortError');
    const t = i / sampleFps;
    await seekVideo(videoEl, t, signal);
    wctx.drawImage(videoEl, 0, 0, work.width, work.height);
    const rgba = wctx.getImageData(0, 0, work.width, work.height).data;

    const stats = computeHsvHistAndStats(rgba, work.width, work.height);
    const bhatt = prevHist ? bhattacharyyaDist(prevHist, stats.hist) : 0;
    const flow = prevLuma
      ? estimateCameraFlow(prevLuma, stats.luma, work.width, work.height)
      : { tx: 0, ty: 0, div: 0, mag: 0 };
    const sf =
      i % 2 === 0
        ? computeSobelAndFlat(stats.luma, work.width, work.height)
        : { edgeDensity: 0.12, flatRatio: 0.35 };

    prevHist = stats.hist;
    prevLuma = stats.luma;
    p10Sum += stats.p10;
    p90Sum += stats.p90;
    lumSum += stats.meanY;
    edgeSum += sf.edgeDensity;
    flatSum += sf.flatRatio;

    for (let p = 0; p < rgba.length; p += 192) {
      if (paletteSamples.length < 1800) {
        paletteSamples.push([rgba[p], rgba[p + 1], rgba[p + 2]]);
      }
    }

    let thumbUrl = '';
    if (tctx) {
      tctx.drawImage(videoEl, 0, 0, thumbCanvas.width, thumbCanvas.height);
      thumbUrl = thumbCanvas.toDataURL('image/jpeg', 0.8);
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
      percent: Math.round(10 + ((i + 1) / totalSamples) * 88),
      stage: `HSV + Optical Flow scan ${i + 1}/${totalSamples} (t=${t.toFixed(1)}s)...`,
    });
  }

  const { deltas, shots } = detectCutsFromFrames(frames, dur, cutThreshold);
  const avgLum = lumSum / Math.max(1, frames.length);
  const kfNum = p90Sum / Math.max(1, p10Sum);
  const kfRatio = kfNum.toFixed(1);
  const contrastRatio = `${kfRatio}:1`;
  const edgeDensity = Number((edgeSum / Math.max(1, frames.length)).toFixed(3));
  const flatRatio = Number((flatSum / Math.max(1, frames.length)).toFixed(3));
  const palette = kMeansPalette(paletteSamples);
  const mood =
    kfNum >= 4.0 && avgLum < 110
      ? `Dramatic Low-Key (${kfRatio}:1)`
      : avgLum > 150
      ? `Bright High-Key (${kfRatio}:1)`
      : `Balanced Cinematic PBR (${kfRatio}:1)`;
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

  onProgress({ percent: 100, stage: 'Forensics complete.' });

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

