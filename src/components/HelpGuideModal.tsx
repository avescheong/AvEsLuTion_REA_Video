import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Camera,
  CheckCircle2,
  Compass,
  Film,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { StepId } from '../types/studio';
import { ANCIENT_JAR_CINEMA_RULES, getCameraRigById } from '../lib/cameraRigs';

interface HelpGuideModalProps {
  isOpen: boolean;
  activeStep: StepId;
  onClose: () => void;
  onSelectStep: (step: StepId) => void;
  onTryAncientJar: () => void;
}

type GuideTab = 'quickstart' | 'buttons' | 'cinema';

const QUICKSTART_STEPS: Array<{
  step: StepId;
  index: string;
  title: string;
  goal: string;
  doThis: string;
}> = [
  {
    step: 'analyze',
    index: '01',
    title: 'Analyze Reference Video',
    goal: 'Extract colors, cut pacing, contrast, lighting, and audio grammar from any reference video (or built-in demo).',
    doThis:
      'Drop an MP4/WebM and click "Run Offline Forensics" — or click "Load Ancient Jar Demo (3D Cinema)" to inspect a complete 8-shot cinema blueprint immediately.',
  },
  {
    step: 'camera',
    index: '02',
    title: '16-Rig Cinema Camera Lab',
    goal: 'Replace flat, lifeless 2D slideshows with real 3D crane orbits, foreground gate occlusion, X-ray cutaways, and impact shakes.',
    doThis:
      'Click "Auto-Choreograph Timeline (≥75%)" to automatically upgrade every shot, then watch the "Full Timeline Movie" play through all shots on the live stage.',
  },
  {
    step: 'pack',
    index: '03',
    title: 'Export Pack & Runnable Skill',
    goal: 'Download either a HyperFrames/Three.js project bundle or a self-contained 14-engine Python Runnable Skill Pack (.zip).',
    doThis:
      'Fine-tune any shot row in the storyboard table, verify the green Preflight Gate checks, then download your ZIP.',
  },
  {
    step: 'story',
    index: '04',
    title: 'Story Factory (New Topic, Same Look)',
    goal: 'Turn your extracted style DNA into a brand-new video on any topic while locking the exact visual look and camera language.',
    doThis:
      'Type your new topic, pick duration/aspect/language, and click "Copy Master Prompt" (or "1-Click Launch") to drop the prompt + ZIP into your AI director.',
  },
];

const BUTTON_CHEATSHEET: Array<{
  section: string;
  items: Array<{ button: string; whatItDoes: string }>;
}> = [
  {
    section: 'Step 01 · Analyze',
    items: [
      {
        button: 'Upload Video + Run Offline Forensics',
        whatItDoes:
          'Scans your local video completely offline in the browser to measure shot cuts, dominant colors, contrast, and BPM — nothing is uploaded.',
      },
      {
        button: 'Load Ancient Jar Demo (3D Cinema)',
        whatItDoes:
          'Loads an 8-shot 16:9 imperial cinema demo with 360° crane orbits, wooden city-gate bar occlusion, wine-cup match-cut iris, and X-ray top-down cutaway.',
      },
      {
        button: 'Load Ricks Clips / 2.5D Retro / 3D Demo',
        whatItDoes:
          'Loads alternative style archetypes (Western hybrid 3D+2D, Retro Ink 2.5D cutouts, or Pure 3D explainer) so you can compare pacing and camera styles.',
      },
      {
        button: 'Advanced Settings',
        whatItDoes:
          'Lets you override the detected Style Archetype, Production Mode (Pure 3D vs 2.5D Parallax), Sound Grammar (Zero-Music vs BGM), or Cut Sensitivity.',
      },
      {
        button: 'Toggle Cut @ Time / Auto-Fix Contrast',
        whatItDoes:
          'Manually adds or removes a shot cut at the playhead, or fixes low-contrast text colors so captions pass WCAG 4.5:1 readability.',
      },
    ],
  },
  {
    section: 'Step 02 · Camera Lab',
    items: [
      {
        button: 'Auto-Choreograph Timeline (≥75%)',
        whatItDoes:
          'Automatically assigns varied cinema camera rigs across every shot in your timeline, shows a Before → After diff table, and plays the full choreographed movie.',
      },
      {
        button: 'Single Rig vs Full Timeline Movie',
        whatItDoes:
          'Switch between auditioning one camera rig in a 3-second loop ("Single Rig") or watching your entire shot sequence play continuously ("Full Timeline Movie").',
      },
      {
        button: 'Impact Shake (Trauma²)',
        whatItDoes:
          'Fires a physically damped earthquake/impact camera jolt on the live stage so you can test slapstick hits or collapsing structures.',
      },
      {
        button: 'Craft HUD & Step 12fps Cutouts',
        whatItDoes:
          'Craft HUD displays live FOV, Z-depth, >45° sprite angle swaps, and shadow budget. Stepping to 12fps gives characters tactile stop-motion cadence.',
      },
      {
        button: 'Apply Rig to Shot',
        whatItDoes:
          'Saves the currently selected camera rig (and optional Impact Shake) directly onto the chosen shot (S01, S02, …) in your timeline.',
      },
    ],
  },
  {
    section: 'Step 03 · Export Pack & Step 04 · Story Factory',
    items: [
      {
        button: 'Download Style Pack / HyperFrames Bundle (.zip)',
        whatItDoes:
          'Exports your STYLE_SPEC.md, Three.js / HyperFrames index.html, CAMERA_RIGS_DSL.json, OpenCV renderer, and verified storyboard contact sheet PNG.',
      },
      {
        button: 'Download Runnable Skill Pack (.zip)',
        whatItDoes:
          'Mints a ready-to-upload AI Skill ZIP containing SKILL.md, IP-scrubbed style_dna_config.json, 14 parameterized Python engines, and SHA-256 verification.',
      },
      {
        button: 'Copy Master Prompt / 1-Click Launch',
        whatItDoes:
          'Generates a 2-gate director prompt (clean voiceover first, then assets & code) locked to your extracted camera rules and palette.',
      },
      {
        button: 'Add Multi-Language Trio',
        whatItDoes:
          'Queues 3 language variants (EN / ES / HI) into your batch_factory.sh script for parallel offline rendering.',
      },
    ],
  },
];

export function HelpGuideModal({
  isOpen,
  activeStep,
  onClose,
  onSelectStep,
  onTryAncientJar,
}: HelpGuideModalProps) {
  const [tab, setTab] = useState<GuideTab>('quickstart');

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-guide-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-xs sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#101624]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6 dark:border-slate-800">
          <div>
            <h2
              id="help-guide-title"
              className="text-base font-extrabold tracking-tight text-slate-900 sm:text-lg dark:text-slate-100"
            >
              AvEsLuTion REA Studio — Quick Guide &amp; Button Reference
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Press <kbd className="rounded border border-slate-300 px-1.5 py-0.5 font-mono text-[10px] dark:border-slate-700">?</kbd> anytime to open this guide, or <kbd className="rounded border border-slate-300 px-1.5 py-0.5 font-mono text-[10px] dark:border-slate-700">1</kbd>–<kbd className="rounded border border-slate-300 px-1.5 py-0.5 font-mono text-[10px] dark:border-slate-700">4</kbd> to jump between steps.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close help guide"
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-2.5 sm:px-6 dark:border-slate-800 dark:bg-[#0c111d]">
          <div role="tablist" aria-label="Help guide sections" className="flex flex-wrap gap-2">
            {(
              [
                { id: 'quickstart', label: '4-Step Quick Start', icon: Compass },
                { id: 'buttons', label: 'Every Button Explained', icon: BookOpen },
                { id: 'cinema', label: 'Ancient Jar Cinema Camera Upgrade', icon: Camera },
              ] as Array<{ id: GuideTab; label: string; icon: typeof Compass }>
            ).map((item) => {
              const Icon = item.icon;
              const selected = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    selected
                      ? 'bg-blue-600 text-white dark:bg-blue-500 dark:text-slate-950'
                      : 'border border-slate-200 bg-white text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {tab === 'quickstart' && (
            <div className="space-y-4">
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                You only need to follow <strong>4 short steps</strong> from left to right. Every edit auto-saves locally in your browser — nothing leaves your machine.
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {QUICKSTART_STEPS.map((s) => {
                  const isCurrent = activeStep === s.step;
                  return (
                    <div
                      key={s.step}
                      className={`flex flex-col justify-between rounded-xl border p-4 ${
                        isCurrent
                          ? 'border-blue-500 bg-blue-50/50 dark:border-blue-500 dark:bg-blue-950/25'
                          : 'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-900/50'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                            STEP {s.index}
                          </span>
                          {isCurrent && (
                            <span className="font-mono text-[10px] font-bold uppercase text-blue-700 dark:text-blue-300">
                              You are here
                            </span>
                          )}
                        </div>
                        <h3 className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">
                          {s.title}
                        </h3>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          {s.goal}
                        </p>
                        <p className="mt-2 rounded-lg bg-white p-2.5 text-[11px] leading-relaxed text-slate-700 dark:bg-[#0c111d] dark:text-slate-300">
                          <strong className="text-slate-900 dark:text-white">What to click: </strong>
                          {s.doThis}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          onSelectStep(s.step);
                          onClose();
                        }}
                        className="mt-3 inline-flex items-center gap-1 self-start text-xs font-bold text-blue-600 hover:underline dark:text-blue-400"
                      >
                        <span>Go to Step {s.index}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'buttons' && (
            <div className="space-y-5">
              {BUTTON_CHEATSHEET.map((group) => (
                <div key={group.section}>
                  <h3 className="mb-2.5 text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {group.section}
                  </h3>
                  <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                    {group.items.map((item) => (
                      <div
                        key={item.button}
                        className="grid grid-cols-1 gap-1.5 p-3 sm:grid-cols-[240px_1fr] sm:items-baseline sm:gap-4"
                      >
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {item.button}
                        </div>
                        <div className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          {item.whatItDoes}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'cinema' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300/70 bg-amber-50/70 p-4 dark:border-amber-700/60 dark:bg-amber-950/30">
                <div className="max-w-xl">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Why Ancient Jar Feels Like 3D Cinema (vs Flat 2D Slideshows)
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                    Flat 2D videos stay locked at one eye-level plane with tiny 2–3% zooms. AvEsLuTion REA Studio now enforces these 5 cinema camera rules automatically across Camera Lab, Three.js exports, Python v4.3 engines, and Master Prompts:
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onTryAncientJar();
                    onClose();
                  }}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-amber-700 dark:bg-amber-500 dark:text-slate-950"
                >
                  <Film className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Load Ancient Jar &amp; Watch Timeline</span>
                </button>
              </div>

              <div className="space-y-2.5">
                {ANCIENT_JAR_CINEMA_RULES.map((rule, idx) => (
                  <div
                    key={rule.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 dark:border-slate-800 dark:bg-slate-900/50"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        <span className="mr-1.5 font-mono text-blue-600 dark:text-blue-400">
                          0{idx + 1}.
                        </span>
                        {rule.title}
                      </h4>
                      <span className="font-mono text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        Rigs:{' '}
                        {rule.rigIds.map((rid) => getCameraRigById(rid).shortName).join(' · ')}
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="flex items-start gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                        <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-500" aria-hidden="true" />
                        <span>
                          <strong className="text-slate-800 dark:text-slate-200">Flat mistake: </strong>
                          {rule.flatMistake}
                        </span>
                      </div>
                      <div className="flex items-start gap-1.5 text-xs text-slate-700 dark:text-slate-300">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                        <span>
                          <strong className="text-slate-900 dark:text-white">Cinema fix: </strong>
                          {rule.cinemaFix}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3 sm:px-6 dark:border-slate-800 dark:bg-[#0c111d]">
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            Tip: Hover over any studio button to see a quick plain-English tooltip.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-bold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-950"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
