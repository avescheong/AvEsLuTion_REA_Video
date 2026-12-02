import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Copy,
  Download,
  FolderInput,
  Globe,
  Layers,
  Plus,
  Rocket,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  BatchVariant,
  ContinuityModeKey,
  HYPERFRAMES_VERSION,
  PRODUCTION_MODES,
  ProductionModeSelection,
  QUICK_TOPICS,
  RenderTarget,
  SOUND_GRAMMARS,
  SoundGrammarSelection,
  StoryConfig,
  StudioProject,
} from '../types/studio';
import { buildNewStoryPrompt, computeStoryMetrics } from '../lib/pack';
import { getActiveProductionMode, getActiveSoundGrammar } from '../lib/forensics';
import { OFFLINE_ENGINE_BENCHMARKS } from '../lib/cameraRigs';
import { Simulator3DCanvas } from './Simulator3DCanvas';

interface StoryStepProps {
  project: StudioProject;
  story: StoryConfig;
  onUpdateProject: (patch: Partial<StudioProject>) => void;
  onUpdateStory: (patch: Partial<StoryConfig>) => void;
  onReloadZip: (file: File) => void;
  onCopyPrompt: (prompt: string) => void;
  onDownloadPrompt: (prompt: string) => void;
  onOneClickLaunch: (prompt: string) => void;
}

export function StoryStep({
  project,
  story,
  onUpdateProject,
  onUpdateStory,
  onReloadZip,
  onCopyPrompt,
  onDownloadPrompt,
  onOneClickLaunch,
}: StoryStepProps) {
  const zipInputRef = useRef<HTMLInputElement | null>(null);
  const [newVariantTopic, setNewVariantTopic] = useState('');
  const [newVariantLang, setNewVariantLang] = useState('English (EN)');
  const metrics = useMemo(() => computeStoryMetrics(project, story), [project, story]);
  const promptText = useMemo(() => buildNewStoryPrompt(project, story), [project, story]);

  const isHf = project.renderTarget === 'hyperframes';
  const topicMissing = story.topic.trim().length < 3;
  const canExport = !topicMissing && project.shots.length > 0;
  const batchVariants = story.batchVariants || [];

  const handleAddVariant = () => {
    const cleaned = newVariantTopic.trim() || story.topic.trim();
    if (cleaned.length < 3) return;
    const next: BatchVariant = {
      id: `V${String(batchVariants.length + 1).padStart(2, '0')}`,
      topic: cleaned,
      lang: newVariantLang,
      aspect: story.aspect,
    };
    onUpdateStory({ batchVariants: [...batchVariants, next] });
    setNewVariantTopic('');
  };

  const handleAddMultiLangTrio = () => {
    const baseTopic = story.topic.trim() || 'Why the Second Draw Always Wins';
    const langs = [
      'English (EN)',
      'Traditional Chinese (ZH_TW)',
      'Spanish (ES)',
    ];
    const existingKeys = new Set(
      batchVariants.map((v) => `${v.topic.toLowerCase()}|${v.lang}`)
    );
    const additions: BatchVariant[] = [];
    langs.forEach((lang) => {
      if (!existingKeys.has(`${baseTopic.toLowerCase()}|${lang}`)) {
        additions.push({
          id: `V${String(batchVariants.length + additions.length + 1).padStart(2, '0')}`,
          topic: baseTopic,
          lang,
          aspect: story.aspect,
        });
      }
    });
    if (additions.length > 0) {
      onUpdateStory({ batchVariants: [...batchVariants, ...additions] });
    }
  };

  const handleRemoveVariant = (id: string) => {
    onUpdateStory({
      batchVariants: batchVariants.filter((v) => v.id !== id),
    });
  };

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1.25fr_0.95fr]">
      {/* Left column: Brief Builder + Master Prompt */}
      <div className="space-y-6">
        <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111726]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
                Create a New Story in Locked Style DNA
              </h1>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {isHf
                  ? `Synced for HyperFrames v${HYPERFRAMES_VERSION} offline Kokoro-82M TTS, WebGL shader transitions, and GPU rendering.`
                  : 'Generates a 2-gate VO-first + Three.js prompt synced to your analyzed reference pack.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={zipInputRef}
                type="file"
                accept=".zip"
                aria-label="Reload saved style pack zip"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onReloadZip(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => zipInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <FolderInput className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reload .zip</span>
              </button>

              <button
                type="button"
                disabled={!canExport}
                onClick={() => onCopyPrompt(promptText)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-45 dark:bg-blue-500 dark:text-slate-950"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copy Prompt</span>
              </button>

              <button
                type="button"
                disabled={!canExport}
                onClick={() => onDownloadPrompt(promptText)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-45 dark:bg-emerald-500 dark:text-slate-950"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download .md</span>
              </button>
            </div>
          </div>

          {/* Quick Idea Selector */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Quick Ideas:
            </span>
            {QUICK_TOPICS.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => onUpdateStory({ topic: item.topic })}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-blue-400"
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Story Brief Form */}
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 sm:col-span-2 dark:text-slate-200">
              New Video Topic / Title
              <input
                type="text"
                value={story.topic}
                onChange={(e) => onUpdateStory({ topic: e.target.value })}
                placeholder="Enter your new video topic (at least 3 characters)..."
                aria-invalid={topicMissing}
                className={`h-10 rounded-lg border px-3 text-sm font-medium text-slate-900 dark:text-slate-100 ${
                  topicMissing
                    ? 'border-red-400 bg-red-50/40 dark:border-red-600 dark:bg-red-950/20'
                    : 'border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900'
                }`}
              />
              {topicMissing && (
                <span
                  role="alert"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-red-600 dark:text-red-400"
                >
                  <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  Enter a video topic (minimum 3 characters) before copying or exporting.
                </span>
              )}
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              Visual Production Mode
              <select
                aria-label="Story production mode"
                value={project.productionMode}
                onChange={(e) =>
                  onUpdateProject({ productionMode: e.target.value as ProductionModeSelection })
                }
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="auto">
                  Auto ({PRODUCTION_MODES[project.detectedProductionMode].shortName})
                </option>
                {Object.values(PRODUCTION_MODES).map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              Sound Grammar Lock
              <select
                aria-label="Story sound grammar"
                value={project.soundGrammar}
                onChange={(e) =>
                  onUpdateProject({ soundGrammar: e.target.value as SoundGrammarSelection })
                }
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="auto">
                  Auto ({SOUND_GRAMMARS[project.detectedSoundGrammar].shortName})
                </option>
                {Object.values(SOUND_GRAMMARS).map((sg) => (
                  <option key={sg.key} value={sg.key}>
                    {sg.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 sm:col-span-2 dark:text-slate-200">
              Render Pipeline Target
              <select
                value={project.renderTarget}
                onChange={(e) =>
                  onUpdateProject({ renderTarget: e.target.value as RenderTarget })
                }
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="hyperframes">
                  HyperFrames v{HYPERFRAMES_VERSION} Offline Project (Kokoro-82M TTS + WebGL Shaders + QA Check + GPU Render)
                </option>
                <option value="standalone">
                  Standalone Playwright + FFmpeg (Single HTML + Manual Frame Mux)
                </option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              Target Video Length
              <select
                value={story.duration}
                onChange={(e) => onUpdateStory({ duration: Number(e.target.value) })}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value={15}>15s Demo Test (Best First Run)</option>
                <option value={30}>30s Punchy Short</option>
                <option value={45}>45s Standard Short</option>
                <option value={60}>60s Full Viral Short</option>
                <option value={90}>90s Deep Explainer</option>
                <option value={180}>180s Mini Documentary</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              Aspect Ratio &amp; Resolution
              <select
                value={story.aspect}
                onChange={(e) => onUpdateStory({ aspect: e.target.value })}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="9:16|1080x1920">9:16 Vertical (1080×1920 — Shorts/Reels)</option>
                <option value="16:9|1920x1080">16:9 Landscape (1920×1080 — YouTube)</option>
                <option value="1:1|1080x1080">1:1 Square (1080×1080 — Social)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              Target AI Agent
              <select
                value={story.agent}
                onChange={(e) =>
                  onUpdateStory({ agent: e.target.value as StoryConfig['agent'] })
                }
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="antigravity">Antigravity / Claude Code / Codex (Full 3D + QA)</option>
                <option value="general">Gemini / ChatGPT / Any AI Chat (Single-File 3D)</option>
                <option value="demo_first">Demo-First Mode (Build 12s QA Clip First)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              Language &amp; Captions
              <select
                value={story.lang}
                onChange={(e) => onUpdateStory({ lang: e.target.value })}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="English (EN)">English (EN)</option>
                <option value="Traditional Chinese (ZH_TW)">Traditional Chinese (ZH_TW)</option>
                <option value="Simplified Chinese (ZH_CN)">Simplified Chinese (ZH_CN)</option>
                <option value="Bilingual (EN + ZH_TW)">Bilingual (EN + ZH_TW)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              Narrative Tone &amp; Pacing
              <select
                value={story.tone}
                onChange={(e) => onUpdateStory({ tone: e.target.value })}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="Fast Viral Hook (Match Reference CPM)">Fast Viral Hook (Match Ref CPM)</option>
                <option value="Suspenseful Documentary">Suspenseful Documentary</option>
                <option value="Funny / Meme Explainer">Funny / Meme Explainer</option>
                <option value="Calm Educational">Calm Educational</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              3D Asset &amp; Engine Mode
              <select
                value={story.engine}
                onChange={(e) => onUpdateStory({ engine: e.target.value })}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="Hybrid Three.js r186 + Free CC0 Local Assets (Poly Haven / Quaternius / Kenney)">
                  Hybrid Three.js + Local CC0 Assets
                </option>
                <option value="100% Procedural Three.js r186 (Zero External GLB Models)">
                  100% Procedural Three.js (Zero Downloads)
                </option>
                <option value="3D Three.js World + 2D Stylized Character Overlays">
                  3D World + 2D Character Overlays
                </option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              VO-First Workflow Gate
              <select
                value={story.voGate}
                onChange={(e) =>
                  onUpdateStory({ voGate: e.target.value as StoryConfig['voGate'] })
                }
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="two_gate">Gate 1: Clean VO First → Gate 2: 3D Video</option>
                <option value="vo_only">Gate 1 Only: Clean TTS-Ready VO + Beat Sheet</option>
                <option value="video_from_vo">Gate 2 Only: Build 3D Video From Approved VO</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              Audio &amp; Voiceover Pace
              <select
                value={story.audio}
                onChange={(e) => onUpdateStory({ audio: e.target.value })}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="2.6|Fast viral narration (~2.6 words/sec) for ElevenLabs/TTS + beat-sync cuts">
                  Fast Viral VO (~2.6 words/sec) + Beat-Sync
                </option>
                <option value="2.2|Steady documentary narration (~2.2 words/sec) for ElevenLabs/TTS">
                  Steady Doc VO (~2.2 words/sec)
                </option>
                <option value="0|Visual-only captions + procedural Web Audio SFX (no VO)">
                  No VO (Captions + SFX Only)
                </option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 sm:col-span-2 dark:text-slate-200">
              Scene Transition &amp; Camera Continuity
              <select
                value={story.continuity}
                onChange={(e) =>
                  onUpdateStory({ continuity: e.target.value as ContinuityModeKey })
                }
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="spline_momentum">Smooth Spline + C1 Velocity Carryover (Zero Ragged Cuts)</option>
                <option value="whip_portal">Whip-Pan 360° Blur &amp; Dolly-Through Portals (Viral Energy)</option>
                <option value="orbital_eyetrace">Orbital Arc Handoffs + Eye-Trace Anchoring (Documentary)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 sm:col-span-2 dark:text-slate-200">
              Opening Hook Idea (0–3s, Optional)
              <input
                type="text"
                value={story.hook}
                onChange={(e) => onUpdateStory({ hook: e.target.value })}
                placeholder="Leave blank to let AI craft a viral 0–3s visual + spoken hook..."
                className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-800 sm:col-span-2 dark:text-slate-200">
              Key Facts, Approved VO, or Must-Include Scenes (Optional)
              <textarea
                rows={2}
                value={story.notes}
                onChange={(e) => onUpdateStory({ notes: e.target.value })}
                placeholder="Paste facts, beats, or approved narration..."
                className="rounded-lg border border-slate-300 bg-white p-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>
          </div>

          {/* Live Story Budget Strip */}
          <div className="mt-5 grid grid-cols-2 divide-x divide-y divide-slate-200 rounded-lg border border-slate-200 bg-slate-50 sm:grid-cols-5 sm:divide-y-0 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/60">
            <div className="p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Locked Ref</div>
              <div className="mt-0.5 truncate font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                {project.fileName}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Target Shots</div>
              <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-blue-600 dark:text-blue-400">
                {metrics.targetShots}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Avg Sec/Shot</div>
              <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-blue-600 dark:text-blue-400">
                {metrics.secPerShot}s
              </div>
            </div>
            <div className="p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">VO Budget</div>
              <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-blue-600 dark:text-blue-400">
                {metrics.targetWords ? `~${metrics.targetWords}w` : 'SFX Only'}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Palette</div>
              <div className="mt-0.5 font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                {project.palette.bg} / {project.palette.accent}
              </div>
            </div>
          </div>
        </section>

        {/* 100x Parallel Batch Factory Queue & Offline VM Engine Speed Benchmark */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111726]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <Layers className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <span>100x Parallel Batch Factory Queue</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Queue multi-language or multi-topic variants. Embedded directly into{' '}
                <span className="font-mono text-slate-700 dark:text-slate-300">
                  scripts/batch_factory.sh
                </span>{' '}
                with parallel chunk rendering + 2-pass <span className="font-mono">-14 LUFS</span>{' '}
                normalization.
              </p>
            </div>

            <button
              type="button"
              onClick={handleAddMultiLangTrio}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:border-blue-400 hover:bg-blue-100/70 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300"
            >
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Multi-Language Trio (EN + ZH_TW + ES)</span>
            </button>
          </div>

          {/* Add Variant Row */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <input
              type="text"
              aria-label="New batch variant topic"
              value={newVariantTopic}
              onChange={(e) => setNewVariantTopic(e.target.value)}
              placeholder={`Optional variant topic (defaults to "${story.topic.slice(0, 34)}...")`}
              className="h-9 min-w-[200px] flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <select
              aria-label="Batch variant language"
              value={newVariantLang}
              onChange={(e) => setNewVariantLang(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="English (EN)">English (EN)</option>
              <option value="Traditional Chinese (ZH_TW)">Traditional Chinese (ZH_TW)</option>
              <option value="Simplified Chinese (ZH_CN)">Simplified Chinese (ZH_CN)</option>
              <option value="Spanish (ES)">Spanish (ES)</option>
              <option value="Japanese (JA)">Japanese (JA)</option>
            </select>
            <button
              type="button"
              onClick={handleAddVariant}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-950"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Variant</span>
            </button>
          </div>

          {/* Queued Variants List */}
          <div
            data-testid="batch-variant-list"
            className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-slate-50 dark:divide-slate-800 dark:border-slate-800 dark:bg-[#0c111d]"
          >
            {batchVariants.length === 0 ? (
              <div className="px-3.5 py-3 text-xs text-slate-500 dark:text-slate-400">
                Single-video render mode active (1 variant). Click{' '}
                <strong className="text-slate-800 dark:text-slate-200">
                  Add Multi-Language Trio
                </strong>{' '}
                or add custom variants to export a multi-episode{' '}
                <span className="font-mono">batch_factory.sh</span> queue.
              </div>
            ) : (
              batchVariants.map((v, idx) => (
                <div
                  key={v.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                      #{String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="mx-2 font-semibold text-slate-900 dark:text-slate-100">
                      {v.topic}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      · {v.lang} · {v.aspect.split('|')[0]}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveVariant(v.id)}
                    aria-label={`Remove variant ${v.id}`}
                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Offline VM Render Engine Speed Benchmarks */}
          <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                <Zap className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>Offline VM Render Speed Benchmark (30s 1080p @ 30fps, CPU-Only)</span>
              </h3>
              <span className="font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                Up to 11.5× faster than MoviePy
              </span>
            </div>

            <div className="space-y-2">
              {OFFLINE_ENGINE_BENCHMARKS.map((item) => {
                const widthPct = Math.min(100, Math.round((item.secondsPer30s1080p / 86.6) * 100));
                const isSlow = item.secondsPer30s1080p >= 60;
                const isOpenCv = item.name.includes('OpenCV');
                return (
                  <div key={item.name} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {item.name}
                        <span className="ml-1.5 font-normal text-slate-500 dark:text-slate-400">
                          — {item.bestUse}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {item.secondsPer30s1080p.toFixed(1)}s{' '}
                        <span
                          className={
                            isSlow
                              ? 'text-slate-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }
                        >
                          ({item.speedupVsMoviePy})
                        </span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full ${
                          isSlow
                            ? 'bg-slate-400 dark:bg-slate-600'
                            : isOpenCv
                              ? 'bg-emerald-500'
                              : 'bg-blue-600 dark:bg-blue-400'
                        }`}
                        style={{ width: `${Math.max(8, widthPct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Ready-to-Drop Master Prompt */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111726]">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Ready-to-Drop Master Prompt
            </h2>
            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              Live synced
            </span>
          </div>

          <pre
            data-testid="story-prompt-preview"
            className="max-h-[420px] overflow-auto rounded-xl border border-slate-200 bg-[#0b1120] p-4 font-mono text-xs leading-relaxed text-slate-200 whitespace-pre-wrap break-words dark:border-slate-800"
          >
            {promptText}
          </pre>
        </section>
      </div>

      {/* Right column: Sticky 3D Simulator + 1-Click Launch */}
      <aside className="rounded-xl border border-slate-200 bg-white p-5 lg:sticky lg:top-20 dark:border-slate-800 dark:bg-[#111726]">
        <Simulator3DCanvas project={project} story={story} />

        <button
          type="button"
          disabled={!canExport}
          onClick={() => onOneClickLaunch(promptText)}
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-blue-500 dark:text-slate-950 dark:hover:bg-blue-400"
        >
          <Rocket className="h-4 w-4" aria-hidden="true" />
          <span>1-Click Copy Prompt + Download Pack (.zip)</span>
        </button>

        <p className="mt-2.5 text-center text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          {isHf
            ? `Copies your tailored prompt (${PRODUCTION_MODES[getActiveProductionMode(project.productionMode, project.detectedProductionMode)].shortName} · ${SOUND_GRAMMARS[getActiveSoundGrammar(project.soundGrammar, project.detectedSoundGrammar)].shortName}) and downloads the 15-file HyperFrames v${HYPERFRAMES_VERSION} + 16-Rig Camera DSL + OpenCV & Batch Factory ZIP.`
            : 'Copies your tailored prompt and downloads the 13-file Standalone + 16-Rig Camera DSL + OpenCV & Batch Factory ZIP.'}
        </p>
      </aside>
    </div>
  );
}
