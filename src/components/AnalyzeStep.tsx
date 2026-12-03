import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  ChevronDown,
  ChevronUp,
  Download,
  Film,
  RotateCcw,
  Scissors,
  Sliders,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  PaletteColors,
  PRESETS,
  PRODUCTION_MODES,
  ProductionModeSelection,
  SOUND_GRAMMARS,
  SoundGrammarSelection,
  StudioProject,
  StylePresetSelection,
} from '../types/studio';
import {
  ensureAccessibleTextColor,
  getActivePreset,
  getActiveProductionMode,
  getActiveSoundGrammar,
  getContrastRatio,
} from '../lib/forensics';
import { computeCameraDutyCycle } from '../lib/cameraRigs';
import { DemoPreviewPlayer } from './DemoPreviewPlayer';
import { InteractiveTimeline } from './InteractiveTimeline';

interface AnalyzeStepProps {
  project: StudioProject;
  videoFile: File | null;
  videoUrl: string | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  isScanning: boolean;
  scanProgress: { percent: number; stage: string };
  statusMessage: string;
  hasCachedFrames: boolean;
  previewTime: number;
  isPreviewPlaying: boolean;
  onSelectFile: (file: File) => void;
  onRunForensics: () => void;
  onCancelScan: () => void;
  onLoadDemo: () => void;
  onLoadRetroDemo: () => void;
  onLoadRicksDemo: () => void;
  onLoadAncientJarDemo: () => void;
  onUpdateProject: (patch: Partial<StudioProject>) => void;
  onCutThresholdChange: (nextVal: number) => void;
  onPaletteChange: (key: keyof PaletteColors, hex: string) => void;
  onSeekPreview: (t: number) => void;
  onTogglePreviewPlay: () => void;
  onToggleCutAtTime: (t: number) => void;
  onVideoLoadedMetadata: () => void;
  onDownloadZip: () => void;
  onGoCameraLab: () => void;
  onGoStory: () => void;
}

export function AnalyzeStep({
  project,
  videoFile,
  videoUrl,
  videoRef,
  isScanning,
  scanProgress,
  statusMessage,
  hasCachedFrames,
  previewTime,
  isPreviewPlaying,
  onSelectFile,
  onRunForensics,
  onCancelScan,
  onLoadDemo,
  onLoadRetroDemo,
  onLoadRicksDemo,
  onLoadAncientJarDemo,
  onUpdateProject,
  onCutThresholdChange,
  onPaletteChange,
  onSeekPreview,
  onTogglePreviewPlay,
  onToggleCutAtTime,
  onVideoLoadedMetadata,
  onDownloadZip,
  onGoCameraLab,
  onGoStory,
}: AnalyzeStepProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [advOpen, setAdvOpen] = useState(false);

  const activePreset = getActivePreset(project.stylePreset, project.detectedStyleKey);
  const activeProdMode =
    PRODUCTION_MODES[
      getActiveProductionMode(project.productionMode, project.detectedProductionMode)
    ];
  const activeSound =
    SOUND_GRAMMARS[getActiveSoundGrammar(project.soundGrammar, project.detectedSoundGrammar)];
  const cpm =
    project.duration > 0
      ? ((project.shots.length / project.duration) * 60).toFixed(1)
      : '0.0';
  const dutyCycle = computeCameraDutyCycle(project.shots);

  const textContrast = getContrastRatio(project.palette.bg, project.palette.text);
  const lowContrast = textContrast < 4.5;

  const handleFilePick = (file: File | undefined) => {
    if (!file) return;
    onSelectFile(file);
  };

  return (
    <div className="space-y-6">
      {/* Primary Dropzone + Controls Section */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111726]">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleFilePick(e.dataTransfer.files?.[0]);
          }}
          className={`rounded-xl border-2 border-dashed px-5 py-8 text-center transition-colors sm:py-10 ${
            dragOver
              ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
              : 'border-slate-300 bg-slate-50/70 dark:border-slate-700 dark:bg-[#0c111d]'
          }`}
        >
          <h1 className="mx-auto max-w-2xl text-balance text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
            Drop a Reference Video to Extract Its 3D Style DNA
          </h1>
          <p className="mx-auto mt-2 max-w-xl text-sm text-slate-600 dark:text-slate-400">
            Runs entirely in your browser with zero uploads. HSV cut detection, optical-flow
            camera tracking, K-Means++ palette extraction, and onset-flux BPM estimation happen locally.
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept="video/*"
            aria-label="Upload local reference video"
            className="hidden"
            onChange={(e) => {
              handleFilePick(e.target.files?.[0]);
              e.target.value = '';
            }}
          />

          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 dark:bg-blue-500 dark:text-slate-950 dark:hover:bg-blue-400"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Upload Video</span>
            </button>

            {isScanning ? (
              <button
                type="button"
                onClick={onCancelScan}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-5 text-sm font-semibold text-red-700 transition-colors hover:bg-red-100 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300"
              >
                <X className="h-4 w-4" aria-hidden="true" />
                <span>Cancel Scan</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onRunForensics}
                disabled={!videoFile}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 dark:bg-emerald-500 dark:text-slate-950 dark:disabled:bg-slate-800 dark:disabled:text-slate-400"
              >
                <Film className="h-4 w-4" aria-hidden="true" />
                <span>Run Offline Forensics</span>
              </button>
            )}
          </div>
        </div>

        {/* Utility row below dropzone */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <span>
            Smart Defaults: <strong className="text-slate-800 dark:text-slate-200">{project.sampleFps} fps</strong>
            {' · '}
            <strong className="text-slate-800 dark:text-slate-200">
              {project.stylePreset === 'auto' ? 'Auto-Detect Style' : activePreset.shortName}
            </strong>
            {' · '}
            <strong className="text-slate-800 dark:text-slate-200">{project.targetFps} fps output</strong>
          </span>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onLoadAncientJarDemo}
              title="Loads an 8-shot 16:9 3D cinema demo featuring 360-degree crane orbits, wooden gate-bar occlusion, wine-cup iris match-cuts, and X-ray cutaway"
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-950 transition-colors hover:border-amber-600 hover:bg-amber-100 dark:border-amber-600/80 dark:bg-amber-950/50 dark:text-amber-200"
            >
              <Film className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ancient Jar 3D Demo</span>
            </button>

            <button
              type="button"
              onClick={onLoadRicksDemo}
              title="Loads the Ricks Clips Hybrid 3D+2D Western study (83% camera motion, eye-pupil portal dive)"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ricks Clips Demo</span>
            </button>

            <button
              type="button"
              onClick={onLoadRetroDemo}
              title="Loads the Zelva 2.5D Retro Ink demo (Zero-Music + SFX, empty sets + green-screen character cutouts)"
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:border-blue-400 hover:bg-blue-100/70 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>2.5D Retro Demo</span>
            </button>

            <button
              type="button"
              onClick={onLoadDemo}
              title="Loads the default Pure 3D vertical explainer demo"
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>3D Demo</span>
            </button>

            <button
              type="button"
              aria-expanded={advOpen}
              onClick={() => setAdvOpen((o) => !o)}
              title="Override style archetype, 3D vs 2.5D mode, sound grammar, cut sensitivity, or output FPS"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-blue-400"
            >
              <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Advanced</span>
              {advOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {/* Advanced Settings Drawer */}
        {advOpen && (
          <div className="mt-4 grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-3 dark:border-slate-800 dark:bg-[#0c111d]">
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              Style Archetype Override
              <select
                value={project.stylePreset}
                onChange={(e) =>
                  onUpdateProject({ stylePreset: e.target.value as StylePresetSelection })
                }
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="auto">Auto-Detect Style (Recommended)</option>
                {Object.values(PRESETS).map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.name}
                  </option>
                ))}
              </select>
              <span className="font-normal text-[11px] text-slate-500 dark:text-slate-400">
                Overrides auto classification across exports &amp; live preview.
              </span>
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              Visual Production Mode
              <select
                value={project.productionMode}
                onChange={(e) =>
                  onUpdateProject({ productionMode: e.target.value as ProductionModeSelection })
                }
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="auto">
                  Auto-Route ({PRODUCTION_MODES[project.detectedProductionMode].shortName})
                </option>
                {Object.values(PRODUCTION_MODES).map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.name}
                  </option>
                ))}
              </select>
              <span className="font-normal text-[11px] text-slate-500 dark:text-slate-400">
                Routes illustrated styles to 2.5D parallax cutouts instead of stiff code puppets.
              </span>
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              Sound Grammar Lock
              <select
                value={project.soundGrammar}
                onChange={(e) =>
                  onUpdateProject({ soundGrammar: e.target.value as SoundGrammarSelection })
                }
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="auto">
                  Auto-Detect ({SOUND_GRAMMARS[project.detectedSoundGrammar].shortName})
                </option>
                {Object.values(SOUND_GRAMMARS).map((sg) => (
                  <option key={sg.key} value={sg.key}>
                    {sg.name}
                  </option>
                ))}
              </select>
              <span className="font-normal text-[11px] text-slate-500 dark:text-slate-400">
                Prevents unwanted background music on dry-VO + SFX reference styles.
              </span>
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              Frame Sampling Quality
              <select
                value={project.sampleFps}
                onChange={(e) => onUpdateProject({ sampleFps: Number(e.target.value) })}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value={3}>Best Quality (3 fps — Recommended)</option>
                <option value={2}>Balanced (2 fps — Faster)</option>
                <option value={1}>Fast Draft (1 fps — Long Videos)</option>
              </select>
              <span className="font-normal text-[11px] text-slate-500 dark:text-slate-400">
                Higher sampling catches micro jump-cuts cleanly.
              </span>
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <span className="flex items-center justify-between">
                <span>Cut Sensitivity</span>
                <span className="font-mono text-blue-600 tabular-nums dark:text-blue-400">
                  {project.cutThreshold}% {hasCachedFrames ? '(Live)' : ''}
                </span>
              </span>
              <input
                type="range"
                min={10}
                max={55}
                value={project.cutThreshold}
                onChange={(e) => onCutThresholdChange(Number(e.target.value))}
                className="mt-2 h-1.5 w-full cursor-pointer accent-blue-600"
              />
              <span className="font-normal text-[11px] text-slate-500 dark:text-slate-400">
                Lower detects subtle cuts; live re-segments cached frames instantly.
              </span>
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              Target Output FPS
              <select
                value={project.targetFps}
                onChange={(e) => onUpdateProject({ targetFps: Number(e.target.value) })}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value={30}>Standard 30 fps (Shorts / Reels)</option>
                <option value={60}>Smooth 60 fps (High Motion)</option>
                <option value={24}>Cinematic 24 fps</option>
              </select>
              <span className="font-normal text-[11px] text-slate-500 dark:text-slate-400">
                Written to Three.js / HyperFrames starter and FFmpeg mux script.
              </span>
            </label>
          </div>
        )}

        {/* Progress bar & Status Line */}
        {isScanning && (
          <div className="mt-4">
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className="h-full bg-blue-600 transition-all duration-150 dark:bg-blue-400"
                style={{ width: `${scanProgress.percent}%` }}
              />
            </div>
            <p className="mt-1.5 font-mono text-xs text-blue-600 dark:text-blue-400">
              {scanProgress.stage} ({scanProgress.percent}%)
            </p>
          </div>
        )}

        {!isScanning && (
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">{statusMessage}</p>
        )}
      </section>

      {/* Style DNA Ready Action Strip */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-blue-200 bg-blue-50/70 px-5 py-4 dark:border-blue-900/60 dark:bg-blue-950/30">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Style DNA Active: {activePreset.name}
          </h2>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            {activeProdMode.shortName} · {activeSound.shortName} · {project.shots.length} shots ·{' '}
            <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
              {dutyCycle.dutyCyclePct}% cam motion
            </span>{' '}
            · {project.fileName}
            {project.isDemo ? ' (Demo)' : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onGoCameraLab}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open 16-Rig Camera Lab</span>
          </button>

          <button
            type="button"
            onClick={onDownloadZip}
            disabled={project.shots.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-blue-500 hover:text-blue-600 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Download Pack (.zip)</span>
          </button>

          <button
            type="button"
            onClick={onGoStory}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white"
          >
            <span>Story Factory</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Measured Forensics KPI Strip (Single elevation, clean dividers, tabular-nums) */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111726]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3 dark:border-slate-800">
          <h2 className="text-xs font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Measured Forensics Summary
          </h2>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
            {project.fileName}
            {project.fileSizeBytes > 0
              ? ` · ${(project.fileSizeBytes / 1048576).toFixed(2)} MB`
              : ''}
          </span>
        </div>

        <div className="grid grid-cols-2 divide-x divide-y divide-slate-200 sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0 dark:divide-slate-800">
          <div className="min-w-0 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Production Mode</div>
            <div
              data-testid="kpi-production-mode"
              className="mt-1 truncate text-sm font-bold text-slate-900 dark:text-slate-100"
            >
              {activeProdMode.shortName}
            </div>
          </div>
          <div className="min-w-0 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Sound Grammar</div>
            <div
              data-testid="kpi-sound-grammar"
              className="mt-1 truncate text-sm font-bold text-slate-900 dark:text-slate-100"
            >
              {activeSound.shortName}
            </div>
          </div>
          <div className="min-w-0 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Resolution</div>
            <div className="mt-1 font-mono text-base font-bold tabular-nums text-blue-600 dark:text-blue-400">
              {project.width}×{project.height}
            </div>
          </div>
          <div className="min-w-0 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Detected Shots</div>
            <div
              data-testid="kpi-shots"
              className="mt-1 font-mono text-base font-bold tabular-nums text-blue-600 dark:text-blue-400"
            >
              {project.shots.length} ({project.duration.toFixed(1)}s)
            </div>
          </div>
          <div className="min-w-0 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Cuts / Min</div>
            <div className="mt-1 font-mono text-base font-bold tabular-nums text-blue-600 dark:text-blue-400">
              {cpm}
            </div>
          </div>
          <div className="min-w-0 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Audio BPM</div>
            <div className="mt-1 font-mono text-base font-bold tabular-nums text-blue-600 dark:text-blue-400">
              {project.bpm ? project.bpm : 'Zero-Music'}
            </div>
          </div>
        </div>
      </section>

      {/* 2-Column Split: Reference Preview + Interactive Timeline & Palette */}
      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-[#111726]">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Reference Preview
            </h2>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {videoUrl ? 'Local Video' : 'Interactive Demo Stage'}
            </span>
          </div>

          <DemoPreviewPlayer
            videoUrl={videoUrl}
            videoRef={videoRef}
            shots={project.shots}
            palette={project.palette}
            duration={project.duration}
            currentTime={previewTime}
            isPlaying={isPreviewPlaying}
            onTogglePlay={onTogglePreviewPlay}
            onTimeChange={onSeekPreview}
            onVideoLoadedMetadata={onVideoLoadedMetadata}
          />
        </section>

        <section className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-[#111726]">
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Cut-Delta &amp; Audio Energy Timeline
              </h2>
              <button
                type="button"
                onClick={() => onToggleCutAtTime(previewTime)}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Scissors className="h-3 w-3" aria-hidden="true" />
                <span>Toggle Cut @ {previewTime.toFixed(1)}s</span>
              </button>
            </div>

            <InteractiveTimeline
              deltas={project.deltas}
              audioBins={project.audioBins}
              shots={project.shots}
              duration={project.duration}
              currentTime={previewTime}
              cutThreshold={project.cutThreshold}
              onSeek={onSeekPreview}
              onToggleCutAtTime={onToggleCutAtTime}
            />
          </div>

          {/* Dominant Palette + WCAG Contrast Guard */}
          <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Extracted Dominant Palette (Editable)
              </h3>

              <div className="flex items-center gap-2 text-xs">
                <span
                  data-testid="palette-contrast"
                  className={`inline-flex items-center gap-1 font-mono font-semibold tabular-nums ${
                    lowContrast
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {lowContrast && <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />}
                  BG/Text {textContrast}:1 {lowContrast ? '(Low Contrast)' : '(AA Pass)'}
                </span>

                {lowContrast && (
                  <button
                    type="button"
                    onClick={() =>
                      onPaletteChange('text', ensureAccessibleTextColor(project.palette.bg))
                    }
                    className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-amber-700"
                  >
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    <span>Auto-Fix Contrast</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {(['bg', 'primary', 'accent', 'text'] as Array<keyof PaletteColors>).map((key) => (
                <label
                  key={key}
                  className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 transition-colors hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900"
                >
                  <input
                    type="color"
                    aria-label={`Palette ${key} color`}
                    value={project.palette[key]}
                    onChange={(e) => onPaletteChange(key, e.target.value)}
                    className="h-6 w-6 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                  />
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400">
                      {key}
                    </div>
                    <div className="truncate font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                      {project.palette[key]}
                    </div>
                  </div>
                </label>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
