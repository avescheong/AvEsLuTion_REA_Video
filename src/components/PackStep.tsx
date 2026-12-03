import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Copy,
  Download,
  Package,
  Plus,
  Scissors,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  CAMERA_MOVES,
  ExportFileKey,
  HYPERFRAMES_VERSION,
  PackSubtabId,
  PRODUCTION_MODES,
  ProductionMode,
  RenderTarget,
  SCENE_RECIPES,
  SHOT_LABELS,
  ShotItem,
  SkillEngineTarget,
  SOUND_GRAMMARS,
  SoundGrammar,
  StoryConfig,
  StudioProject,
  TRANSITIONS,
} from '../types/studio';
import {
  evaluateHyperFramesPreflight,
  getExportFiles,
  getHyperFramesShader,
} from '../lib/pack';
import { renderContactSheetToCanvas } from '../lib/contactSheet';
import {
  ensureAccessibleTextColor,
  getActiveProductionMode,
  getActiveSoundGrammar,
  suggestSceneRecipe,
  validateShots,
} from '../lib/forensics';
import {
  CompiledSkillPack,
  compileSkillPack,
} from '../lib/skillPackBuilder';
import { ENGINE_V43_TEMPLATES } from '../lib/skillTemplateRegistry';
import { INKBEAT_DUAL_TEMPLATES } from '../lib/inkbeatTemplateRegistry';
import {
  InkbeatMoodKey,
  mapForensicsToInkbeatDNA,
  recommendSkillEngineTarget,
} from '../lib/inkbeatStyleMapper';

interface PackStepProps {
  project: StudioProject;
  story: StoryConfig;
  onUpdateProject: (patch: Partial<StudioProject>) => void;
  onDownloadZip: () => void;
  onDownloadSkillPack: (customSlug?: string, engineTarget?: SkillEngineTarget) => void;
  onDownloadSingleFile: (key: ExportFileKey) => void;
  onCopyText: (txt: string, msg: string) => void;
  onDownloadSheetPng: () => void;
  onUpdateShot: (index: number, patch: Partial<ShotItem>) => void;
  onAddShot: () => void;
  onDeleteShot: (index: number) => void;
  onSplitShot: (index: number) => void;
  onReorderShot: (fromIndex: number, toIndex: number) => void;
  onAutoChoreograph: () => void;
  onGoStory: () => void;
}

export function PackStep({
  project,
  story,
  onUpdateProject,
  onDownloadZip,
  onDownloadSkillPack,
  onDownloadSingleFile,
  onCopyText,
  onDownloadSheetPng,
  onUpdateShot,
  onAddShot,
  onDeleteShot,
  onSplitShot,
  onReorderShot,
  onAutoChoreograph,
  onGoStory,
}: PackStepProps) {
  const [subtab, setSubtab] = useState<PackSubtabId>('files');
  const [activeFile, setActiveFile] = useState<ExportFileKey>('styleSpec');
  const [customSkillSlug, setCustomSkillSlug] = useState('');
  const [engineOverride, setEngineOverride] = useState<SkillEngineTarget | null>(null);
  const [compiledSkill, setCompiledSkill] = useState<CompiledSkillPack | null>(null);
  const [activeSkillPath, setActiveSkillPath] = useState<string>('');
  const [shotQuery, setShotQuery] = useState('');
  const [labelFilter, setLabelFilter] = useState<string>('all');
  const [renderingSheet, setRenderingSheet] = useState(false);
  const contactCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const isHf = project.renderTarget === 'hyperframes';
  const activeProdMode = getActiveProductionMode(
    project.productionMode,
    project.detectedProductionMode
  );
  const recommendedEngine = useMemo(() => recommendSkillEngineTarget(project), [project]);
  const engineTarget: SkillEngineTarget = engineOverride ?? recommendedEngine;
  const isInkbeat = engineTarget === 'inkbeat_3d_dual';
  const inkbeatDna = useMemo(
    () => mapForensicsToInkbeatDNA(project, story),
    [project, story]
  );
  const activeSound = getActiveSoundGrammar(project.soundGrammar, project.detectedSoundGrammar);
  const exportFiles = useMemo(() => getExportFiles(project, story), [project, story]);
  const validationIssues = useMemo(() => validateShots(project.shots), [project.shots]);
  const preflightChecks = useMemo(
    () => evaluateHyperFramesPreflight(project),
    [project]
  );

  const fileTabs = useMemo<Array<{ key: ExportFileKey; label: string }>>(() => {
    if (isHf) {
      return [
        { key: 'styleSpec', label: 'STYLE_SPEC.md' },
        { key: 'geminiDirector', label: 'GEMINI_AUTONOMOUS_DIRECTOR.md' },
        { key: 'cameraRigsDsl', label: 'CAMERA_RIGS_DSL.json' },
        { key: 'assetManifest', label: 'ASSET_MANIFEST_TEMPLATE.json' },
        { key: 'videoMd', label: 'VIDEO.md' },
        { key: 'starterHtml', label: 'index.html' },
        { key: 'opencvRenderPy', label: 'render_25d_opencv.py' },
        { key: 'batchFactorySh', label: 'batch_factory.sh' },
        { key: 'hyperframesPkg', label: 'package.json' },
        { key: 'offlineSetupSh', label: 'setup_offline.sh' },
        { key: 'pipelineSh', label: 'render_and_mux.sh' },
      ];
    }
    return [
      { key: 'styleSpec', label: 'STYLE_SPEC.md' },
      { key: 'geminiDirector', label: 'GEMINI_AUTONOMOUS_DIRECTOR.md' },
      { key: 'cameraRigsDsl', label: 'CAMERA_RIGS_DSL.json' },
      { key: 'assetManifest', label: 'ASSET_MANIFEST_TEMPLATE.json' },
      { key: 'videoMd', label: 'VIDEO.md' },
      { key: 'starterHtml', label: 'rea_3d_starter.html' },
      { key: 'opencvRenderPy', label: 'render_25d_opencv.py' },
      { key: 'batchFactorySh', label: 'batch_factory.sh' },
      { key: 'pipelineSh', label: 'render_and_mux.sh' },
    ];
  }, [isHf]);

  // Reset activeFile cleanly if user switches to Standalone while viewing HyperFrames-only files
  useEffect(() => {
    if (!isHf && (activeFile === 'hyperframesPkg' || activeFile === 'offlineSetupSh')) {
      setActiveFile('styleSpec');
    }
  }, [isHf, activeFile]);

  // Live Web Crypto SHA-256 Skill Pack compilation (v4.3 Chibi 14-Engine OR Inkbeat 3D Dual Vault)
  useEffect(() => {
    let cancelled = false;
    const templates = isInkbeat ? INKBEAT_DUAL_TEMPLATES : ENGINE_V43_TEMPLATES;
    compileSkillPack(project, story, templates, customSkillSlug, engineTarget)
      .then((result) => {
        if (cancelled) return;
        setCompiledSkill(result);
        setActiveSkillPath((prev) =>
          result.files.some((f) => f.path === prev) ? prev : result.files[0]?.path || ''
        );
      })
      .catch(() => {
        if (!cancelled) setCompiledSkill(null);
      });
    return () => {
      cancelled = true;
    };
  }, [project, story, customSkillSlug, engineTarget, isInkbeat]);

  // Async guaranteed contact sheet render whenever Contact Sheet subtab is open or project changes
  useEffect(() => {
    if (subtab !== 'sheet') return;
    const canvas = contactCanvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    setRenderingSheet(true);
    renderContactSheetToCanvas(canvas, project).finally(() => {
      if (!cancelled) setRenderingSheet(false);
    });
    return () => {
      cancelled = true;
    };
  }, [subtab, project]);

  const filteredShots = useMemo(() => {
    const q = shotQuery.trim().toLowerCase();
    return project.shots
      .map((shot, index) => ({ shot, index }))
      .filter(({ shot }) => {
        if (labelFilter !== 'all' && shot.label !== labelFilter) return false;
        if (!q) return true;
        return (
          shot.id.toLowerCase().includes(q) ||
          shot.script.toLowerCase().includes(q) ||
          shot.seen.toLowerCase().includes(q) ||
          shot.camera.toLowerCase().includes(q) ||
          shot.transition.toLowerCase().includes(q)
        );
      });
  }, [project.shots, shotQuery, labelFilter]);

  const issueIds = useMemo(() => new Set(validationIssues.map((v) => v.shotId)), [validationIssues]);

  const setRenderTarget = (target: RenderTarget) => {
    onUpdateProject({ renderTarget: target });
  };

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111726]">
        {/* Header bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
              Style Pack Workspace
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {isHf
                ? `Exports a 15-file offline HyperFrames v${HYPERFRAMES_VERSION} + 16-Rig Camera DSL + OpenCV & 100x Batch Factory bundle.`
                : 'Exports a 13-file Standalone Playwright + OpenCV + 16-Rig Camera DSL + 100x Batch Factory bundle.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onDownloadSkillPack(customSkillSlug, engineTarget)}
              disabled={project.shots.length === 0 || (compiledSkill !== null && !compiledSkill.allPassed)}
              data-testid="download-skill-pack-btn"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-45 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
            >
              <Package className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isInkbeat
                  ? 'Download Runnable Inkbeat 3D Pack (.zip)'
                  : 'Download Runnable Skill Pack (.zip)'}
              </span>
            </button>
            <button
              type="button"
              onClick={onDownloadZip}
              disabled={project.shots.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-45 dark:bg-blue-500 dark:text-slate-950"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download {isHf ? 'HyperFrames' : 'Standalone'} Bundle (.zip)</span>
            </button>
            <button
              type="button"
              onClick={onGoStory}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <span>Next: Story Factory</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Dual Render Target + Production Mode & Sound Grammar Control Bar */}
        <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-[#0c111d]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Render Target
              </span>
              <div
                role="group"
                aria-label="Export render target"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900"
              >
                <button
                  type="button"
                  aria-pressed={isHf}
                  onClick={() => setRenderTarget('hyperframes')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    isHf
                      ? 'bg-blue-600 text-white dark:bg-blue-500 dark:text-slate-950'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  HyperFrames v{HYPERFRAMES_VERSION} Offline
                </button>
                <button
                  type="button"
                  aria-pressed={!isHf}
                  onClick={() => setRenderTarget('standalone')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    !isHf
                      ? 'bg-blue-600 text-white dark:bg-blue-500 dark:text-slate-950'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  Standalone Playwright + FFmpeg
                </button>
              </div>
            </div>

            {isHf && (
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={project.airGapped}
                  onChange={(e) => onUpdateProject({ airGapped: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 accent-blue-600"
                />
                <ShieldCheck
                  className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                <span>Air-Gapped Lock (No Telemetry · Vendored Three.js · Network Blocked)</span>
              </label>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-2.5 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Production Mode
              </span>
              <div
                role="group"
                aria-label="Visual production mode"
                className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900"
              >
                {(Object.keys(PRODUCTION_MODES) as ProductionMode[]).map((mk) => (
                  <button
                    key={mk}
                    type="button"
                    aria-pressed={activeProdMode === mk}
                    onClick={() => onUpdateProject({ productionMode: mk })}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                      activeProdMode === mk
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {PRODUCTION_MODES[mk].shortName}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
              <span>Sound Grammar</span>
              <select
                aria-label="Pack sound grammar"
                value={activeSound}
                onChange={(e) =>
                  onUpdateProject({ soundGrammar: e.target.value as SoundGrammar })
                }
                className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                {Object.values(SOUND_GRAMMARS).map((sg) => (
                  <option key={sg.key} value={sg.key}>
                    {sg.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Skill Pack Engine Target Selector: v4.3 Chibi 2.5D vs Inkbeat 3D Toon Dual Backend */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-2.5 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Engine Target
              </span>
              <div
                role="group"
                aria-label="Runnable skill engine target"
                data-testid="engine-target-selector"
                className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900"
              >
                <button
                  type="button"
                  aria-pressed={!isInkbeat}
                  onClick={() => setEngineOverride('v43_chibi')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    !isInkbeat
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  Cute Chibi 2.5D (v4.3)
                </button>
                <button
                  type="button"
                  aria-pressed={isInkbeat}
                  onClick={() => setEngineOverride('inkbeat_3d_dual')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    isInkbeat
                      ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  Inkbeat 3D Toon (Remotion R3F + Offline Python)
                </button>
              </div>
            </div>

            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {recommendedEngine === 'inkbeat_3d_dual'
                ? 'Auto-recommended for Pure 3D & Hybrid 3D+2D timelines'
                : 'Auto-recommended for 2.5D Parallax Cutout timelines'}
            </span>
          </div>
        </div>

        {/* Live Inkbeat QA & Style DNA Preview Card */}
        {isInkbeat && (
          <div
            data-testid="inkbeat-dna-preview-card"
            className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0f1524]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div>
                <h2 className="text-xs font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
                  Inkbeat 3D Toon QA &amp; Style DNA Preview
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {inkbeatDna.camera_grammar.mode === 'shorts_56bpm'
                    ? 'Shorts 56 BPM Continuous Grammar'
                    : 'Longform Calm Hold Grammar'}
                  {' · '}
                  {inkbeatDna.camera_grammar.hard_cuts} Hard Cuts Lock
                  {' · '}
                  {inkbeatDna.camera_grammar.subsamples_motion_blur}× 180° Motion Blur
                  {' · '}
                  Remotion 4 R3F + Offline Python
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSubtab('skill')}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:text-emerald-400"
                >
                  Inspect {compiledSkill ? compiledSkill.files.length : 27} Pack Files
                </button>
                <button
                  type="button"
                  onClick={() => onDownloadSkillPack(customSkillSlug, 'inkbeat_3d_dual')}
                  disabled={project.shots.length === 0 || (compiledSkill !== null && !compiledSkill.allPassed)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-45 dark:bg-emerald-500 dark:text-slate-950"
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  <span>Download Inkbeat 3D (.zip)</span>
                </button>
              </div>
            </div>

            {/* 4-column Inkbeat QA Metric Strip */}
            <div className="grid grid-cols-1 gap-px bg-slate-200 sm:grid-cols-2 lg:grid-cols-4 dark:bg-slate-800">
              <div className="bg-white p-3 dark:bg-[#0f1524]">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Camera Cadence Target
                </div>
                <div className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {inkbeatDna.camera_grammar.target_beats_per_min} beats/min ·{' '}
                  {inkbeatDna.camera_grammar.hard_cuts} cuts
                </div>
                <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  {inkbeatDna.camera_grammar.drift_push_pct_per_sec}%/s push ·{' '}
                  {inkbeatDna.camera_grammar.arc_deg_per_sec}°/s arc ·{' '}
                  {inkbeatDna.camera_grammar.beat_duration_frames}f beat
                </div>
              </div>

              <div className="bg-white p-3 dark:bg-[#0f1524]">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Ink Width &amp; Surface
                </div>
                <div className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  Set {inkbeatDna.ink_and_surface.ink_px}px · Hull{' '}
                  {inkbeatDna.ink_and_surface.char_hull_ink_px}px
                </div>
                <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  Tex ≥ {inkbeatDna.ink_and_surface.texture_energy_min} · L*{' '}
                  {inkbeatDna.ink_and_surface.l_mean} (gate ≥ {inkbeatDna.qa_gate.l_mean_min})
                </div>
              </div>

              <div className="bg-white p-3 dark:bg-[#0f1524]">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Caption Safe Zone
                </div>
                <div className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {Math.round(inkbeatDna.captions.y_fraction * 100)}% H · Faces{' '}
                  {Math.round(inkbeatDna.captions.face_y_range[0] * 100)}–
                  {Math.round(inkbeatDna.captions.face_y_range[1] * 100)}% H
                </div>
                <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  {inkbeatDna.captions.font_px_1080}px · {inkbeatDna.captions.lead_frames}f early ·
                  lowercase · ≤{inkbeatDna.captions.max_words} words
                </div>
              </div>

              <div className="bg-white p-3 dark:bg-[#0f1524]">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Audio Master Lock
                </div>
                <div className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {inkbeatDna.audio_master.loudnorm_lufs} LUFS ·{' '}
                  {inkbeatDna.audio_master.true_peak_dbtp} dBTP
                </div>
                <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  Music {inkbeatDna.audio_master.music_db_under_vo}dB ({inkbeatDna.audio_master.duck_db}dB duck) · SFX{' '}
                  {inkbeatDna.audio_master.sfx_peak_under_vo_db}dB
                </div>
              </div>
            </div>

            {/* 6 Mapped Act Mood Palette Swatches */}
            <div className="border-t border-slate-200 px-4 py-3 dark:border-slate-800">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Mapped 6-Act Mood Palettes (Sky 3-Stop · Ground · Mood Ink · Rim)
                </span>
                <span className="font-mono tabular-nums">
                  QA Scripts: flicker.py · analyze_pacing.py · gpu_lock.py
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                {(Object.keys(inkbeatDna.moods) as InkbeatMoodKey[]).map((mk) => {
                  const m = inkbeatDna.moods[mk];
                  return (
                    <div
                      key={mk}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-[#0c111d]"
                    >
                      <div
                        className="h-6 w-full rounded"
                        style={{
                          background: `linear-gradient(180deg, ${m.sky[0]} 0%, ${m.sky[1]} 55%, ${m.sky[2]} 100%)`,
                        }}
                        title={`${m.label} sky: ${m.sky.join(' -> ')}`}
                      />
                      <div className="mt-1.5 flex items-center gap-1">
                        <span
                          className="h-3 flex-1 rounded-xs border border-black/10"
                          style={{ backgroundColor: m.ground[0] }}
                          title={`Ground: ${m.ground[0]}`}
                        />
                        <span
                          className="h-3 flex-1 rounded-xs border border-black/10"
                          style={{ backgroundColor: m.ink }}
                          title={`Set Ink: ${m.ink}`}
                        />
                        <span
                          className="h-3 flex-1 rounded-xs border border-black/10"
                          style={{ backgroundColor: m.rim }}
                          title={`Rim: ${m.rim}`}
                        />
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[10px]">
                        <span className="font-bold text-slate-800 dark:text-slate-200">
                          {m.label}
                        </span>
                        <span className="font-mono text-slate-500 dark:text-slate-400">
                          {m.ink}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* HyperFrames Preflight & Authoring Compliance Strip (6 checks in balanced 2x3 grid) */}
        {isHf && (
          <div
            data-testid="hyperframes-preflight"
            className="mt-3 grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 sm:grid-cols-2 lg:grid-cols-3 dark:border-slate-800 dark:bg-slate-800"
          >
            {preflightChecks.map((check) => (
              <div key={check.id} className="min-w-0 bg-white p-3 dark:bg-[#0f1524]">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                    {check.label}
                  </span>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 font-mono text-[10px] font-bold ${
                      check.passed
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {check.passed ? (
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    )}
                    {check.passed ? 'PASS' : 'FIX'}
                  </span>
                </div>
                <p className="mt-1 break-words text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                  {check.detail}
                </p>
                {check.id === 'wcag-contrast' && !check.passed && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateProject({
                        palette: {
                          ...project.palette,
                          text: ensureAccessibleTextColor(project.palette.bg),
                        },
                      })
                    }
                    className="mt-1.5 inline-flex items-center gap-1 rounded bg-amber-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-amber-700"
                  >
                    <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                    Auto-Fix Contrast
                  </button>
                )}
                {check.id === 'camera-duty-cycle' && !check.passed && (
                  <button
                    type="button"
                    onClick={onAutoChoreograph}
                    className="mt-1.5 inline-flex items-center gap-1 rounded bg-blue-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-blue-700 dark:bg-blue-500 dark:text-slate-950"
                  >
                    <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                    Auto-Choreograph (≥75%)
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Validation warning strip if timestamps overlap or timeline is empty */}
        {validationIssues.length > 0 && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <strong className="font-semibold">Timeline validation issues detected:</strong>{' '}
              {validationIssues.map((v) => v.message).join(' ')}
            </div>
          </div>
        )}

        {/* Sub-view segmented tabs */}
        <div
          role="tablist"
          aria-label="Style pack views"
          className="mt-4 inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900"
        >
          {(
            [
              { id: 'files', label: `Export Files (${fileTabs.length})` },
              {
                id: 'skill',
                label: `Runnable Skill Pack (${compiledSkill ? compiledSkill.files.length : 18})`,
              },
              { id: 'sheet', label: 'Contact Sheet PNG' },
              { id: 'shots', label: `Shot Director Table (${project.shots.length})` },
            ] as Array<{ id: PackSubtabId; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={subtab === tab.id}
              onClick={() => setSubtab(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                subtab === tab.id
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* SUBTAB 1: EXPORT FILES */}
        {subtab === 'files' && (
          <div className="mt-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {fileTabs.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setActiveFile(f.key)}
                    className={`rounded-lg border px-3 py-1.5 font-mono text-xs font-semibold transition-colors ${
                      activeFile === f.key
                        ? 'border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500 dark:text-slate-950'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onDownloadSingleFile(activeFile)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Download {exportFiles[activeFile].name}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onCopyText(
                      exportFiles[activeFile].content,
                      `Copied ${exportFiles[activeFile].name} to clipboard`
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy File</span>
                </button>
              </div>
            </div>

            <pre
              data-testid="export-code-preview"
              className="max-h-[440px] overflow-auto rounded-xl border border-slate-200 bg-[#0b1120] p-4 font-mono text-xs leading-relaxed text-slate-200 whitespace-pre-wrap break-words dark:border-slate-800"
            >
              {exportFiles[activeFile].content}
            </pre>
          </div>
        )}

        {/* SUBTAB 2: RUNNABLE SKILL PACK FACTORY (14-ENGINE PYTHON VAULT + GEMINI PREFLIGHT GATE) */}
        {subtab === 'skill' && compiledSkill && (
          <div className="mt-5 space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-[#0c111d]">
              <div className="min-w-[240px] flex-1">
                <label className="flex flex-col gap-1 text-xs font-bold text-slate-800 dark:text-slate-200">
                  <span>Skill Package Slug (Auto-Sanitized for Gemini Skill Uploader)</span>
                  <input
                    type="text"
                    aria-label="Skill package slug override"
                    value={customSkillSlug}
                    onChange={(e) => setCustomSkillSlug(e.target.value)}
                    placeholder={compiledSkill.slug}
                    className="h-9 max-w-md rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </label>
                <p className="mt-1.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  Archive: <strong className="text-slate-800 dark:text-slate-200">{compiledSkill.zipFileName}</strong>
                  {' · '}
                  {isInkbeat
                    ? `${compiledSkill.files.length} files (Inkbeat Python 3D Toon + Remotion 4 R3F core + QA scripts + inkbeat_style_dna.json + plan_src.py + INTEGRITY_SHA256.txt)`
                    : `${compiledSkill.files.length} files (14 Python v4.3 engines + SKILL.md + style_dna_config.json + INTEGRITY_SHA256.txt)`}
                  {compiledSkill.scrubbedIpTerms.length > 0
                    ? ` · Scrubbed IP terms: ${compiledSkill.scrubbedIpTerms.join(', ')}`
                    : ' · IP-Clean Prefix'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => onDownloadSkillPack(customSkillSlug, engineTarget)}
                disabled={!compiledSkill.allPassed || project.shots.length === 0}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-45 dark:bg-emerald-500 dark:text-slate-950"
              >
                <Package className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Mint {compiledSkill.zipFileName}</span>
              </button>
            </div>

            {/* 6-Check Gemini Skill Uploader Preflight Gate */}
            <div
              data-testid="skill-pack-preflight"
              className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 sm:grid-cols-2 lg:grid-cols-3 dark:border-slate-800 dark:bg-slate-800"
            >
              {compiledSkill.preflight.map((check) => (
                <div key={check.id} className="min-w-0 bg-white p-3 dark:bg-[#0f1524]">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                      {check.label}
                    </span>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 font-mono text-[10px] font-bold ${
                        check.passed
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {check.passed ? (
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      )}
                      {check.passed ? 'PASS' : 'BLOCK'}
                    </span>
                  </div>
                  <p className="mt-1 break-words text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                    {check.detail}
                  </p>
                </div>
              ))}
            </div>

            {/* Interactive 18-File Skill Pack Inspector */}
            {(() => {
              const selected =
                compiledSkill.files.find((f) => f.path === activeSkillPath) ||
                compiledSkill.files[0];
              return (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {compiledSkill.files.map((f) => (
                        <button
                          key={f.path}
                          type="button"
                          onClick={() => setActiveSkillPath(f.path)}
                          className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                            selected?.path === f.path
                              ? 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-slate-950'
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                          }`}
                        >
                          {f.shortName}
                        </button>
                      ))}
                    </div>

                    {selected && (
                      <button
                        type="button"
                        onClick={() =>
                          onCopyText(selected.content, `Copied ${selected.shortName} to clipboard`)
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Copy {selected.shortName}</span>
                      </button>
                    )}
                  </div>

                  {selected && (
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        <span>{selected.path}</span>
                        <span className="truncate">
                          SHA-256: <span className="text-emerald-600 dark:text-emerald-400">{selected.sha256.slice(0, 24)}…</span> · {(selected.bytes / 1024).toFixed(1)} KB
                        </span>
                      </div>
                      <pre
                        data-testid="skill-code-preview"
                        className="max-h-[420px] overflow-auto rounded-xl border border-slate-200 bg-[#0b1120] p-4 font-mono text-xs leading-relaxed text-slate-200 whitespace-pre-wrap break-words dark:border-slate-800"
                      >
                        {selected.content}
                      </pre>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}

        {/* SUBTAB 2: CONTACT SHEET PNG */}
        {subtab === 'sheet' && (
          <div className="mt-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {renderingSheet
                  ? 'Decoding thumbnails into high-res contact sheet...'
                  : `All ${project.shots.length} shot frames decoded and ready for lossless PNG export.`}
              </span>
              <button
                type="button"
                onClick={onDownloadSheetPng}
                disabled={project.shots.length === 0 || renderingSheet}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-45 dark:bg-blue-500 dark:text-slate-950"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download Contact Sheet PNG</span>
              </button>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-[#0b1120] p-3 text-center dark:border-slate-800">
              <canvas
                ref={contactCanvasRef}
                data-testid="contact-sheet-canvas"
                className="mx-auto h-auto max-w-full rounded-lg"
              />
            </div>
          </div>
        )}

        {/* SUBTAB 3: SHOT DIRECTOR TABLE */}
        {subtab === 'shots' && (
          <div className="mt-5 space-y-4">
            {/* Search / Filter / Add toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-1 flex-wrap items-center gap-2">
                <div className="relative min-w-[210px] flex-1 max-w-sm">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    aria-label="Filter shots"
                    value={shotQuery}
                    onChange={(e) => setShotQuery(e.target.value)}
                    placeholder="Filter by shot ID, script, camera, or props..."
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>

                <select
                  aria-label="Filter shots by label"
                  value={labelFilter}
                  onChange={(e) => setLabelFilter(e.target.value)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="all">All Labels</option>
                  {SHOT_LABELS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={onAddShot}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-950"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Shot</span>
              </button>
            </div>

            {filteredShots.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
                {project.shots.length === 0
                  ? 'No shots in your timeline yet. Click "Add Shot" to start building your storyboard.'
                  : 'No shots match your current filter.'}
              </div>
            ) : (
              <>
                {/* Desktop high-density table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400">
                        <th className="px-2 py-2.5">Frame</th>
                        <th className="px-2 py-2.5">Shot</th>
                        <th className="px-2 py-2.5">Start–End (s)</th>
                        <th className="px-2 py-2.5">Script Beat</th>
                        <th className="px-2 py-2.5">3D Props</th>
                        <th className="px-2 py-2.5">Motion</th>
                        <th className="px-2 py-2.5">Camera</th>
                        <th className="px-2 py-2.5">Label</th>
                        <th className="px-2 py-2.5">Bridge</th>
                        <th className="px-2 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredShots.map(({ shot, index }) => {
                        const hasIssue = issueIds.has(shot.id);
                        return (
                          <tr
                            key={`${shot.id}-${index}`}
                            className={`transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-900/40 ${
                              hasIssue ? 'bg-amber-50/60 dark:bg-amber-950/20' : ''
                            }`}
                          >
                            <td className="px-1.5 py-2">
                              {shot.thumb ? (
                                <img
                                  src={shot.thumb}
                                  alt={`${shot.id} frame`}
                                  className="h-8 w-14 rounded border border-slate-200 bg-slate-900 object-cover dark:border-slate-700"
                                />
                              ) : (
                                <div className="flex h-8 w-14 items-center justify-center rounded bg-slate-800 font-mono text-[10px] text-slate-300">
                                  {shot.id}
                                </div>
                              )}
                            </td>
                            <td className="px-1.5 py-2 font-mono font-bold text-slate-900 dark:text-slate-100">
                              {shot.id}
                            </td>
                            <td className="px-1.5 py-2">
                              <div className="flex items-center gap-1 font-mono tabular-nums">
                                <input
                                  type="number"
                                  step={0.1}
                                  min={0}
                                  aria-label={`${shot.id} start time`}
                                  value={shot.start}
                                  onChange={(e) =>
                                    onUpdateShot(index, { start: Number(e.target.value) })
                                  }
                                  className="w-12 rounded border border-slate-300 bg-white px-1 py-1 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900"
                                />
                                <span className="text-slate-400">–</span>
                                <input
                                  type="number"
                                  step={0.1}
                                  min={0.1}
                                  aria-label={`${shot.id} end time`}
                                  value={shot.end}
                                  onChange={(e) =>
                                    onUpdateShot(index, { end: Number(e.target.value) })
                                  }
                                  className="w-12 rounded border border-slate-300 bg-white px-1 py-1 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900"
                                />
                              </div>
                            </td>
                            <td className="px-1.5 py-2">
                              <input
                                type="text"
                                aria-label={`${shot.id} script beat`}
                                value={shot.script}
                                onChange={(e) => onUpdateShot(index, { script: e.target.value })}
                                className="w-32 rounded border border-slate-300 bg-white px-1.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                              />
                            </td>
                            <td className="px-1.5 py-2">
                              <input
                                type="text"
                                aria-label={`${shot.id} 3D props`}
                                value={shot.seen}
                                onChange={(e) => onUpdateShot(index, { seen: e.target.value })}
                                className="w-28 rounded border border-slate-300 bg-white px-1.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                              />
                            </td>
                            <td className="px-1.5 py-2">
                              <input
                                type="text"
                                aria-label={`${shot.id} motion`}
                                value={shot.act}
                                onChange={(e) => onUpdateShot(index, { act: e.target.value })}
                                className="w-24 rounded border border-slate-300 bg-white px-1.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                              />
                            </td>
                            <td className="px-1.5 py-2">
                              <select
                                aria-label={`${shot.id} camera`}
                                value={shot.camera}
                                onChange={(e) => onUpdateShot(index, { camera: e.target.value })}
                                className="w-28 rounded border border-slate-300 bg-white px-1 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                              >
                                {CAMERA_MOVES.map((m) => (
                                  <option key={m} value={m}>
                                    {m}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="px-1.5 py-2">
                              <select
                                aria-label={`${shot.id} label`}
                                value={shot.label}
                                onChange={(e) => onUpdateShot(index, { label: e.target.value })}
                                className="w-24 rounded border border-slate-300 bg-white px-1 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                              >
                                {SHOT_LABELS.map((l) => (
                                  <option key={l} value={l}>
                                    {l}
                                  </option>
                                ))}
                              </select>
                              <select
                                aria-label={`${shot.id} scene recipe`}
                                value={
                                  shot.recipe ||
                                  suggestSceneRecipe(shot.camera, index, project.shots.length)
                                }
                                onChange={(e) => onUpdateShot(index, { recipe: e.target.value })}
                                className="mt-1 block w-24 rounded border border-slate-200 bg-slate-50 px-1 py-0.5 text-[10px] text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                              >
                                {SCENE_RECIPES.map((r) => (
                                  <option key={r} value={r}>
                                    {r}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="px-1.5 py-2">
                              <select
                                aria-label={`${shot.id} transition bridge`}
                                value={shot.transition}
                                onChange={(e) =>
                                  onUpdateShot(index, { transition: e.target.value })
                                }
                                className="w-32 rounded border border-slate-300 bg-white px-1 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                              >
                                {TRANSITIONS.map((t) => (
                                  <option key={t} value={t}>
                                    {t}
                                  </option>
                                ))}
                              </select>
                              {isHf && (
                                <div className="mt-1 font-mono text-[10px] text-blue-600 dark:text-blue-400">
                                  shader: {getHyperFramesShader(shot.transition).slug}
                                </div>
                              )}
                            </td>
                            <td className="px-1.5 py-2 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={index === 0}
                                  onClick={() => onReorderShot(index, index - 1)}
                                  aria-label={`Move ${shot.id} up`}
                                  className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 dark:hover:bg-slate-800 dark:hover:text-white"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={index === project.shots.length - 1}
                                  onClick={() => onReorderShot(index, index + 1)}
                                  aria-label={`Move ${shot.id} down`}
                                  className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 dark:hover:bg-slate-800 dark:hover:text-white"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onSplitShot(index)}
                                  aria-label={`Split ${shot.id}`}
                                  title="Split shot in half"
                                  className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800"
                                >
                                  <Scissors className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteShot(index)}
                                  aria-label={`Delete ${shot.id}`}
                                  className="rounded p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile compact cards (zero horizontal overflow on 390px screens) */}
                <div className="space-y-3 md:hidden">
                  {filteredShots.map(({ shot, index }) => (
                    <div
                      key={`m-${shot.id}-${index}`}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          {shot.thumb && (
                            <img
                              src={shot.thumb}
                              alt={`${shot.id} frame`}
                              className="h-10 w-16 rounded border border-slate-200 object-cover dark:border-slate-700"
                            />
                          )}
                          <div>
                            <div className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                              {shot.id} · {shot.start}s–{shot.end}s
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {shot.camera}
                              {isHf && (
                                <span className="ml-1.5 font-mono text-[10px] text-blue-600 dark:text-blue-400">
                                  · {getHyperFramesShader(shot.transition).slug}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onSplitShot(index)}
                            aria-label={`Split ${shot.id}`}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                          >
                            <Scissors className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteShot(index)}
                            aria-label={`Delete ${shot.id}`}
                            className="rounded-lg border border-red-200 bg-white p-1.5 text-red-600 dark:border-red-900 dark:bg-slate-800"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <input
                        type="text"
                        aria-label={`${shot.id} mobile script beat`}
                        value={shot.script}
                        onChange={(e) => onUpdateShot(index, { script: e.target.value })}
                        className="mt-2.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
