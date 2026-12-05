import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Film,
  Scissors,
  Sliders,
  Sparkles,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  CAMERA_MOVES,
  PaletteColors,
  PRESETS,
  PRODUCTION_MODES,
  ProductionModeSelection,
  SOUND_GRAMMARS,
  ShotItem,
  SoundGrammarSelection,
  StudioProject,
  StylePresetSelection,
} from '../types/studio';
import {
  ensureAccessibleTextColor,
  getActivePreset,
  getContrastRatio,
  mapCameraLabelToRigId,
} from '../lib/forensics';
import { getCameraRigById, inferRigIdFromCameraString } from '../lib/cameraRigs';
import {
  buildStyleAndCameraSummary,
  formatShortCameraLabel,
} from '../lib/styleCameraSummary';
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
  onUpdateShot: (index: number, patch: Partial<ShotItem>) => void;
  onAutoChoreograph: () => void;
  onCutThresholdChange: (nextVal: number) => void;
  onPaletteChange: (key: keyof PaletteColors, hex: string) => void;
  onSeekPreview: (t: number) => void;
  onTogglePreviewPlay: () => void;
  onToggleCutAtTime: (t: number) => void;
  onVideoLoadedMetadata: () => void;
  onCopyText: (txt: string, msg: string) => void;
  onDownloadZip: () => void;
  onGoCameraLab: () => void;
  onGoPack: () => void;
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
  onLoadRetroDemo,
  onLoadRicksDemo,
  onLoadAncientJarDemo,
  onUpdateProject,
  onUpdateShot,
  onAutoChoreograph,
  onCutThresholdChange,
  onPaletteChange,
  onSeekPreview,
  onTogglePreviewPlay,
  onToggleCutAtTime,
  onVideoLoadedMetadata,
  onCopyText,
  onGoCameraLab,
  onGoPack,
}: AnalyzeStepProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [techGraphOpen, setTechGraphOpen] = useState(false);

  const summary = useMemo(() => buildStyleAndCameraSummary(project), [project]);
  const activePreset = getActivePreset(project.stylePreset, project.detectedStyleKey);
  const textContrast = getContrastRatio(project.palette.bg, project.palette.text);
  const lowContrast = textContrast < 4.5;

  const activeShotIndex = useMemo(() => {
    const idx = project.shots.findIndex(
      (s) => previewTime >= s.start && previewTime < s.end
    );
    return idx >= 0 ? idx : 0;
  }, [project.shots, previewTime]);

  const staticShotCount = useMemo(
    () => project.shots.filter((s) => s.camera.toLowerCase().includes('static')).length,
    [project.shots]
  );

  const handleFilePick = (file: File | undefined) => {
    if (!file) return;
    onSelectFile(file);
  };

  const handleJumpToShot = (shot: ShotItem) => {
    if (videoUrl && videoRef.current) {
      videoRef.current.currentTime = shot.start;
    }
    onSeekPreview(shot.start);
  };

  return (
    <div className="space-y-6">
      {/* 1. Calm Drop-First Input Zone */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111726]">
        <div
          data-testid="video-dropzone"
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
          className={`rounded-xl border-2 border-dashed px-5 py-7 text-center transition-colors sm:py-9 ${
            dragOver
              ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
              : 'border-slate-300 bg-slate-50/70 dark:border-slate-700 dark:bg-[#0c111d]'
          }`}
        >
          <h1 className="mx-auto max-w-2xl text-balance text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
            Drop a video to extract its style &amp; camera movements
          </h1>
          <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600 dark:text-slate-400">
            Analysis starts automatically the moment you drop an MP4, MOV, or WebM — 100% offline in your browser.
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
              disabled={isScanning}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50 dark:bg-blue-500 dark:text-slate-950 dark:hover:bg-blue-400"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>{videoFile ? 'Drop or Choose Another Video' : 'Choose Video'}</span>
            </button>

            {isScanning && (
              <button
                type="button"
                onClick={onCancelScan}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-4 text-sm font-semibold text-red-700 transition-colors hover:bg-red-100 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300"
              >
                <X className="h-4 w-4" aria-hidden="true" />
                <span>Cancel</span>
              </button>
            )}

            {!isScanning && videoFile && (
              <button
                type="button"
                onClick={onRunForensics}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <Film className="h-4 w-4" aria-hidden="true" />
                <span>Re-Scan Video</span>
              </button>
            )}
          </div>

          {isScanning && (
            <div className="mx-auto mt-5 max-w-md text-left">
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
        </div>

        {/* Quiet sample strip + optional Settings drawer */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>Try a sample:</span>
            <button
              type="button"
              onClick={onLoadAncientJarDemo}
              className="font-semibold text-slate-700 underline-offset-4 hover:text-blue-600 hover:underline dark:text-slate-300 dark:hover:text-blue-400"
            >
              Ancient Jar 3D
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={onLoadRicksDemo}
              className="font-semibold text-slate-700 underline-offset-4 hover:text-blue-600 hover:underline dark:text-slate-300 dark:hover:text-blue-400"
            >
              Ricks Clips
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={onLoadRetroDemo}
              className="font-semibold text-slate-700 underline-offset-4 hover:text-blue-600 hover:underline dark:text-slate-300 dark:hover:text-blue-400"
            >
              2.5D Retro Ink
            </button>
          </div>

          <button
            type="button"
            aria-expanded={settingsOpen}
            onClick={() => setSettingsOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 font-semibold text-slate-600 transition-colors hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
          >
            <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Settings</span>
            {settingsOpen ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {settingsOpen && (
          <div className="mt-4 grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-3 dark:border-slate-800 dark:bg-[#0c111d]">
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              Style Override
              <select
                value={project.stylePreset}
                onChange={(e) =>
                  onUpdateProject({ stylePreset: e.target.value as StylePresetSelection })
                }
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="auto">Auto-Detect ({activePreset.shortName})</option>
                {Object.values(PRESETS).map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              Visual Pipeline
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
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              Sound Style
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
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <span className="flex items-center justify-between">
                <span>Scene Cut Sensitivity</span>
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
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              Scan Precision
              <select
                value={project.sampleFps}
                onChange={(e) => onUpdateProject({ sampleFps: Number(e.target.value) })}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value={3}>High Detail (Adaptive up to 3 fps)</option>
                <option value={2}>Balanced (Adaptive up to 2 fps)</option>
                <option value={1}>Fast Draft (1 fps)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              Export Frame Rate
              <select
                value={project.targetFps}
                onChange={(e) => onUpdateProject({ targetFps: Number(e.target.value) })}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value={30}>30 fps (Shorts / Reels)</option>
                <option value={60}>60 fps (High Motion)</option>
                <option value={24}>24 fps (Cinema)</option>
              </select>
            </label>
          </div>
        )}
      </section>

      {/* 2. Extracted Style & Video Preview (Directly answers: What is the style & camera motion?) */}
      <section
        data-testid="extracted-style-camera-panel"
        className={`rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111726] ${
          isScanning ? 'opacity-60 transition-opacity' : ''
        }`}
      >
        {/* Clean Result Header with 2 focused actions */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold text-slate-900 dark:text-slate-100">
              {project.isDemo ? `Sample: ${project.fileName}` : project.fileName}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono tabular-nums">
                {project.width}×{project.height}
              </span>
              {' · '}
              {summary.orientationLabel}
              {' · '}
              <span className="font-mono tabular-nums">{project.duration.toFixed(1)}s</span>
              {' · '}
              <span className="font-mono tabular-nums">{project.shots.length} shots</span>
              {!isScanning && statusMessage ? ` · ${statusMessage}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              data-testid="copy-style-camera-prompt"
              onClick={() =>
                onCopyText(
                  summary.copyablePrompt,
                  'Copied Style & Camera Movement Blueprint!'
                )
              }
              disabled={isScanning || project.shots.length === 0}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-45 dark:bg-blue-500 dark:text-slate-950 dark:hover:bg-blue-400"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Copy Style &amp; Camera Prompt</span>
            </button>

            <button
              type="button"
              onClick={onGoPack}
              disabled={isScanning || project.shots.length === 0}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 transition-colors hover:border-blue-500 hover:text-blue-600 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export Pack</span>
            </button>
          </div>
        </div>

        {/* 2-Column Split: Synced Preview + Extracted Style & Camera Signature */}
        <div className="grid grid-cols-1 divide-y divide-slate-200 lg:grid-cols-12 lg:divide-x lg:divide-y-0 dark:divide-slate-800">
          {/* Left: Video Preview */}
          <div className="p-5 lg:col-span-5">
            <div className="mb-2.5 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-900 dark:text-slate-100">
                Video Preview
              </span>
              {project.shots[activeShotIndex] && (
                <span className="font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                  {project.shots[activeShotIndex].id} ·{' '}
                  {formatShortCameraLabel(project.shots[activeShotIndex].camera)}
                </span>
              )}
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
          </div>

          {/* Right: Style DNA + Camera Mix + Color Palette (or clean scanning notice) */}
          <div className="flex flex-col justify-between gap-5 p-5 lg:col-span-7">
            {isScanning ? (
              <div className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center dark:border-slate-800 dark:bg-[#0c111d]">
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Extracting visual style &amp; camera movements...
                </p>
                <p className="mt-1.5 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                  Detecting scene cuts, camera pushes, orbits, pans, dominant color palette, and audio pacing locally.
                </p>
                <p className="mt-3 font-mono text-xs font-semibold text-blue-600 tabular-nums dark:text-blue-400">
                  {scanProgress.stage} ({scanProgress.percent}%)
                </p>
              </div>
            ) : (
            <>
            {/* 2x2 Plain-English Style & Camera Summary */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="min-w-0">
                <div className="text-xs text-slate-500 dark:text-slate-400">Visual Style</div>
                <div
                  data-testid="kpi-production-mode"
                  className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100"
                >
                  {summary.styleName}
                </div>
                <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {summary.pipelineLabel} · {summary.surfaceFeel}
                </div>
              </div>

              <div className="min-w-0">
                <div className="text-xs text-slate-500 dark:text-slate-400">Camera Activity</div>
                <div
                  data-testid="kpi-camera-activity"
                  className="mt-1 font-mono text-sm font-bold tabular-nums text-blue-600 dark:text-blue-400"
                >
                  {summary.activeMotionPct}% active motion
                </div>
                <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Top move: <strong className="text-slate-700 dark:text-slate-200">{summary.dominantMove}</strong>
                </div>
              </div>

              <div className="min-w-0">
                <div className="text-xs text-slate-500 dark:text-slate-400">Editing Pacing &amp; Sound</div>
                <div
                  data-testid="kpi-sound-grammar"
                  className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100"
                >
                  {summary.pacingLabel} ({summary.cutsPerMinute} cuts/min)
                </div>
                <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {summary.soundLabel} · Avg {summary.avgShotSeconds}s/shot
                </div>
              </div>

              <div className="min-w-0">
                <div className="text-xs text-slate-500 dark:text-slate-400">Lighting &amp; Transitions</div>
                <div className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">
                  {summary.lightingFeel}
                </div>
                <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                  {summary.dominantTransition}
                </div>
              </div>
            </div>

            {/* Camera Movement Distribution Bars */}
            {summary.moveBreakdown.length > 0 && (
              <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                <div className="mb-2.5 flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    Camera Movement Breakdown
                  </h3>
                  <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    {summary.moveBreakdown.length} move types detected
                  </span>
                </div>

                <div className="space-y-2">
                  {summary.moveBreakdown.slice(0, 5).map((item) => (
                    <div key={item.label} className="flex items-center gap-3 text-xs">
                      <div className="w-36 shrink-0 truncate font-medium text-slate-800 dark:text-slate-200">
                        {item.label}
                      </div>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full ${
                            item.isStatic
                              ? 'bg-slate-400 dark:bg-slate-600'
                              : 'bg-blue-600 dark:bg-blue-400'
                          }`}
                          style={{ width: `${Math.max(4, item.pct)}%` }}
                        />
                      </div>
                      <div className="w-24 shrink-0 text-right font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        {item.pct}% · {item.shotCount} {item.shotCount === 1 ? 'shot' : 'shots'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Extracted Color Palette */}
            <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Extracted Color Palette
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
                    Contrast {textContrast}:1 {lowContrast ? '(Low)' : '(AA Pass)'}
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
                      <span>Auto-Fix</span>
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
                      <div className="text-[11px] font-semibold capitalize text-slate-500 dark:text-slate-400">
                        {key === 'bg' ? 'Background' : key}
                      </div>
                      <div className="truncate font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                        {project.palette[key]}
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            </div>
            </>
            )}
          </div>
        </div>
      </section>

      {/* 3. Shot-by-Shot Camera Movement Gallery (Visual proof you can click to verify!) */}
      {!isScanning && (
      <section
        data-testid="shot-camera-list"
        className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111726]"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Shot-by-Shot Camera Movements ({project.shots.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Click any shot to jump the video preview to that exact moment and verify its camera move.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {staticShotCount > 0 && (
              <button
                type="button"
                onClick={onAutoChoreograph}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"
              >
                <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Upgrade {staticShotCount} Static {staticShotCount === 1 ? 'Shot' : 'Shots'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onGoCameraLab}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Preview in 3D Camera Lab</span>
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {project.shots.map((shot, idx) => {
            const isCurrent = idx === activeShotIndex;
            const rigId = shot.rigId || inferRigIdFromCameraString(shot.camera, shot.transition);
            const rig = getCameraRigById(rigId);
            const dur = Math.max(0.1, shot.end - shot.start);
            const shortMove = formatShortCameraLabel(shot.camera);

            return (
              <div
                key={shot.id}
                onClick={() => handleJumpToShot(shot)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleJumpToShot(shot);
                  }
                }}
                className={`group flex cursor-pointer flex-col overflow-hidden rounded-lg border transition-colors ${
                  isCurrent
                    ? 'border-blue-500 bg-blue-50/40 dark:border-blue-400 dark:bg-blue-950/25'
                    : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 dark:border-slate-800 dark:bg-[#0c111d] dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-3 p-3">
                  {/* Shot frame thumbnail */}
                  <div className="relative h-16 w-20 shrink-0 overflow-hidden rounded-md bg-slate-900">
                    {shot.thumb ? (
                      <img
                        src={shot.thumb}
                        alt={`${shot.id} frame at ${shot.start.toFixed(1)}s`}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center font-mono text-xs text-slate-400">
                        {shot.id}
                      </div>
                    )}
                    <span className="absolute bottom-1 left-1 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                      {shot.id}
                    </span>
                  </div>

                  {/* Shot camera info */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                        {shortMove}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        {shot.start.toFixed(1)}s–{shot.end.toFixed(1)}s
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                      {rig.name} · {dur.toFixed(1)}s
                    </div>
                    <div
                      className="mt-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <select
                        aria-label={`Camera movement for ${shot.id}`}
                        value={shot.camera}
                        onChange={(e) => {
                          const nextCam = e.target.value;
                          onUpdateShot(idx, {
                            camera: nextCam,
                            rigId: mapCameraLabelToRigId(nextCam, shot.transition),
                          });
                        }}
                        className="h-7 w-full rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        {!CAMERA_MOVES.includes(shot.camera as (typeof CAMERA_MOVES)[number]) && (
                          <option value={shot.camera}>{shot.camera}</option>
                        )}
                        {CAMERA_MOVES.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
      )}

      {/* 4. Optional Technical Cut Graph (Collapsed by Default to Eliminate Overwhelm) */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111726]">
        <button
          type="button"
          aria-expanded={techGraphOpen}
          onClick={() => setTechGraphOpen((o) => !o)}
          className="flex w-full items-center justify-between px-5 py-3.5 text-left text-xs font-semibold text-slate-700 transition-colors hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
        >
          <span>Fine-Tune Scene Cuts &amp; Audio Timeline (Optional)</span>
          <span className="inline-flex items-center gap-1 text-slate-500">
            <span>{techGraphOpen ? 'Hide' : 'Expand'}</span>
            {techGraphOpen ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </span>
        </button>

        {techGraphOpen && (
          <div className="border-t border-slate-200 p-5 dark:border-slate-800">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 text-xs">
                <label className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300">
                  <span>Cut Sensitivity</span>
                  <input
                    type="range"
                    min={10}
                    max={55}
                    value={project.cutThreshold}
                    onChange={(e) => onCutThresholdChange(Number(e.target.value))}
                    className="h-1.5 w-28 cursor-pointer accent-blue-600"
                  />
                  <span className="font-mono text-blue-600 tabular-nums dark:text-blue-400">
                    {project.cutThreshold}%
                  </span>
                </label>
              </div>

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
        )}
      </section>
    </div>
  );
}
