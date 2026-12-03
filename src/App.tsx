import { useCallback, useEffect, useRef, useState } from 'react';
import { HelpCircle, Moon, RotateCcw, Sun, X } from 'lucide-react';
import {
  CAMERA_MOVES,
  CachedFrameMetric,
  CameraRigId,
  DEFAULT_STORY_CONFIG,
  ExportFileKey,
  PaletteColors,
  ShotItem,
  SkillEngineTarget,
  StepId,
  StoryConfig,
  StudioProject,
} from './types/studio';
import {
  buildAncientJarDemoProject,
  buildDemoCachedFrames,
  buildDemoProject,
  buildRetro25DDemoProject,
  buildRicksClipsDemoProject,
  makeDemoThumb,
} from './lib/demoData';
import {
  clearSavedStudioState,
  loadSavedProject,
  loadSavedStory,
  loadSavedTheme,
  saveProject,
  saveStory,
  saveTheme,
} from './lib/storage';
import {
  detectCutsFromFrames,
  getActivePreset,
  renumberShots,
  reorderShots,
  splitShot,
} from './lib/forensics';
import {
  buildPackZipEntries,
  createZipBlob,
  getExportFiles,
  parseStylePackZip,
} from './lib/pack';
import {
  autoChoreographShots,
  ChoreographDiffSummary,
  computeCameraDutyCycle,
  computeChoreographDiff,
  getCameraRigById,
} from './lib/cameraRigs';
import {
  compileSkillPack,
  createSkillPackZipBlob,
} from './lib/skillPackBuilder';
import { ENGINE_V43_TEMPLATES } from './lib/skillTemplateRegistry';
import { INKBEAT_DUAL_TEMPLATES } from './lib/inkbeatTemplateRegistry';
import { renderContactSheetBlob } from './lib/contactSheet';
import { runOfflineVideoForensics } from './lib/videoAnalyzer';
import { Header } from './components/Header';
import { AnalyzeStep } from './components/AnalyzeStep';
import { CameraLabStep } from './components/CameraLabStep';
import { PackStep } from './components/PackStep';
import { StoryStep } from './components/StoryStep';
import { HelpGuideModal } from './components/HelpGuideModal';

const STEP_TIPS: Record<StepId, { label: string; tip: string }> = {
  analyze: {
    label: 'Step 01 · Analyze',
    tip: 'Drop any reference video and click Run Offline Forensics — or try "Ancient Jar 3D Demo" to inspect a complete 8-shot cinema setup.',
  },
  camera: {
    label: 'Step 02 · Camera Lab',
    tip: 'Click "Auto-Choreograph Timeline" to automatically upgrade flat shots and watch the Full Timeline Movie play through every camera rig.',
  },
  pack: {
    label: 'Step 03 · Export Pack',
    tip: 'Review your storyboard table, check the green Preflight Gate, then download either a HyperFrames project ZIP or a 14-engine Runnable Skill Pack.',
  },
  story: {
    label: 'Step 04 · Story Factory',
    tip: 'Enter a brand-new topic to generate a 2-gate AI director prompt locked 1-of-1 to your extracted palette, pacing, and cinema camera rules.',
  },
};

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 450);
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadSavedTheme());
  const [activeStep, setActiveStep] = useState<StepId>('analyze');
  const [project, setProject] = useState<StudioProject>(() => loadSavedProject() || buildDemoProject());
  const [story, setStory] = useState<StoryConfig>(() => loadSavedStory() || DEFAULT_STORY_CONFIG);

  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Cached frame metrics allow live cut-sensitivity re-detection without re-decoding video
  const [cachedFrames, setCachedFrames] = useState<CachedFrameMetric[]>(() =>
    buildDemoCachedFrames()
  );

  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState({ percent: 0, stage: '' });
  const [statusMessage, setStatusMessage] = useState(
    'Upload any local .mp4, .webm, or .mov video — or explore the interactive built-in demo.'
  );
  const abortControllerRef = useRef<AbortController | null>(null);

  const [isExporting, setIsExporting] = useState(false);
  const [previewTime, setPreviewTime] = useState(0);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [showStepTip, setShowStepTip] = useState(true);
  const [lastChoreographDiff, setLastChoreographDiff] =
    useState<ChoreographDiffSummary | null>(null);
  const [choreographTick, setChoreographTick] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  // Apply light/dark theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    saveTheme(theme);
  }, [theme]);

  // Auto-persist project & story edits cleanly to localStorage
  useEffect(() => {
    saveProject(project);
  }, [project]);

  useEffect(() => {
    saveStory(story);
  }, [story]);

  // Revoke object URL on unmount / replacement
  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  // Demo reference preview timer when no local video is uploaded
  useEffect(() => {
    if (videoUrl || !isPreviewPlaying || activeStep !== 'analyze') return;
    let rafId = 0;
    let lastTs = 0;
    const dur = Math.max(1, project.duration);

    const loop = (ts: number) => {
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.1, (ts - lastTs) / 1000);
      lastTs = ts;
      setPreviewTime((prev) => Number(((prev + dt) % dur).toFixed(2)));
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [videoUrl, isPreviewPlaying, activeStep, project.duration]);

  // Keyboard shortcuts: 1/2/3/4 step switch & ? help modal when not typing in an input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '1') setActiveStep('analyze');
      else if (e.key === '2') setActiveStep('camera');
      else if (e.key === '3') setActiveStep('pack');
      else if (e.key === '4') setActiveStep('story');
      else if (e.key === '?') setHelpOpen((prev) => !prev);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const copyText = useCallback(
    async (txt: string, msg: string) => {
      try {
        await navigator.clipboard.writeText(txt);
      } catch {
        const ta = document.createElement('textarea');
        ta.value = txt;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      showToast(msg);
    },
    [showToast]
  );

  const handleSelectFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith('video/')) {
        showToast('Please select a valid video file (.mp4, .webm, .mov).');
        return;
      }
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      const nextUrl = URL.createObjectURL(file);
      setVideoFile(file);
      setVideoUrl(nextUrl);
      setCachedFrames([]);
      setIsPreviewPlaying(false);
      setPreviewTime(0);
      setProject((prev) => ({
        ...prev,
        isDemo: false,
        fileName: file.name,
        fileSizeBytes: file.size,
      }));
      setStatusMessage(
        `Loaded ${file.name}. Click "Run Offline Forensics" to extract its 3D style DNA.`
      );
      showToast(`Video loaded: ${file.name}`);
    },
    [videoUrl, showToast]
  );

  const handleVideoLoadedMetadata = useCallback(() => {
    const vid = videoRef.current;
    if (!vid) return;
    const width = vid.videoWidth || 1080;
    const height = vid.videoHeight || 1920;
    const duration = Number((vid.duration || 10).toFixed(2));
    setProject((prev) => ({ ...prev, width, height, duration }));
  }, []);

  const handleRunForensics = useCallback(async () => {
    if (!videoFile || !videoRef.current) return;
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsScanning(true);
    setIsPreviewPlaying(false);
    setScanProgress({ percent: 2, stage: 'Initializing offline forensics...' });

    try {
      const result = await runOfflineVideoForensics({
        file: videoFile,
        videoEl: videoRef.current,
        sampleFps: project.sampleFps,
        cutThreshold: project.cutThreshold,
        onProgress: setScanProgress,
        signal: controller.signal,
      });

      setCachedFrames(result.frames);
      setProject((prev) => ({
        ...prev,
        isDemo: false,
        bpm: result.bpm,
        audioBins: result.audioBins,
        detectedSoundGrammar: result.detectedSoundGrammar,
        palette: result.palette,
        contrastRatio: result.contrastRatio,
        mood: result.mood,
        edgeDensity: result.edgeDensity,
        flatRatio: result.flatRatio,
        detectedStyleKey: result.detectedStyleKey,
        detectedProductionMode: result.detectedProductionMode,
        deltas: result.deltas,
        shots: result.shots,
      }));
      const preset = getActivePreset(project.stylePreset, result.detectedStyleKey);
      setStatusMessage(
        `Forensics complete: ${result.shots.length} shots detected, ${result.contrastRatio} contrast, ${preset.name}.`
      );
      showToast(`Extracted ${result.shots.length} shots from ${videoFile.name}`);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        setStatusMessage('Offline forensics scan cancelled.');
        showToast('Scan cancelled');
      } else {
        setStatusMessage('Could not decode video frames. Try a standard H.264 MP4 or WebM file.');
        showToast('Video analysis failed');
      }
    } finally {
      setIsScanning(false);
      abortControllerRef.current = null;
    }
  }, [videoFile, project.sampleFps, project.cutThreshold, project.stylePreset, showToast]);

  const handleCancelScan = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const handleLoadDemo = useCallback(() => {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideoFile(null);
    setVideoUrl(null);
    setPreviewTime(0);
    setIsPreviewPlaying(false);
    setCachedFrames(buildDemoCachedFrames());
    setProject(buildDemoProject());
    setStatusMessage('Built-in 3D demo pack loaded. Click Play or scrub the timeline to inspect shots.');
    showToast('Loaded built-in 3D demo pack');
  }, [videoUrl, showToast]);

  const handleLoadRetroDemo = useCallback(() => {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideoFile(null);
    setVideoUrl(null);
    setPreviewTime(0);
    setIsPreviewPlaying(false);
    setCachedFrames([]);
    setProject(buildRetro25DDemoProject());
    setStory((prev) => ({
      ...prev,
      topic: 'How One Man Pulled Off the Most Absurd 1970s Bank Heist',
    }));
    setStatusMessage(
      'Loaded Zelva 2.5D Retro Ink demo (Zero-Music + SFX · Empty Sets + #00FF00 Character Cutouts).'
    );
    showToast('Loaded 2.5D Retro Ink demo pack');
  }, [videoUrl, showToast]);

  const handleLoadRicksDemo = useCallback(() => {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideoFile(null);
    setVideoUrl(null);
    setPreviewTime(0);
    setIsPreviewPlaying(false);
    setCachedFrames([]);
    const demo = buildRicksClipsDemoProject();
    const duty = computeCameraDutyCycle(demo.shots);
    setProject(demo);
    setStory((prev) => ({
      ...prev,
      topic: 'Why the Second Draw Always Wins in a Western Standoff',
    }));
    setStatusMessage(
      `Loaded Ricks Clips Hybrid 3D+2D demo (${duty.dutyCyclePct}% camera duty cycle · 23% shadow budget · Eye-Pupil Portal dive).`
    );
    showToast('Loaded Ricks Clips camera study demo');
  }, [videoUrl, showToast]);

  const handleLoadAncientJarDemo = useCallback(
    (jumpToCamera = false) => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      setVideoFile(null);
      setVideoUrl(null);
      setPreviewTime(0);
      setIsPreviewPlaying(false);
      setCachedFrames([]);
      setLastChoreographDiff(null);
      const demo = buildAncientJarDemoProject();
      const duty = computeCameraDutyCycle(demo.shots);
      setProject(demo);
      setStory((prev) => ({
        ...prev,
        topic: 'The Ancient Bronze Jar That Warned an Empire Before the Earthquake Hit',
        aspect: '16:9|1920x1080',
      }));
      setStatusMessage(
        `Loaded Ancient Jar 3D Cinema demo (${demo.shots.length} shots · ${duty.dutyCyclePct}% camera motion · 360° crane orbit, gate bars, X-ray cutaway).`
      );
      if (jumpToCamera) {
        setActiveStep('camera');
        setChoreographTick((t) => t + 1);
      }
      showToast('Loaded Ancient Jar 3D Cinema demo');
    },
    [videoUrl, showToast]
  );

  const handleApplyRigToShot = useCallback(
    (shotIndex: number, rigId: CameraRigId, impactShake: boolean) => {
      const rig = getCameraRigById(rigId);
      setProject((prev) => {
        const nextShots = prev.shots.map((s, idx) =>
          idx === shotIndex
            ? {
                ...s,
                rigId: rig.id,
                camera: rig.cameraMoveLabel,
                impactShake,
              }
            : s
        );
        return { ...prev, shots: nextShots };
      });
      showToast(
        `Applied ${rig.name}${impactShake ? ' + Impact Shake' : ''} to S${String(shotIndex + 1).padStart(2, '0')}`
      );
    },
    [showToast]
  );

  const handleAutoChoreograph = useCallback(() => {
    setProject((prev) => {
      const styleKey =
        prev.stylePreset === 'auto' ? prev.detectedStyleKey : prev.stylePreset;
      const upgraded = autoChoreographShots(prev.shots, styleKey);
      const diff = computeChoreographDiff(prev.shots, upgraded);
      setLastChoreographDiff(diff);
      setChoreographTick((t) => t + 1);
      return { ...prev, shots: upgraded };
    });
    showToast('Auto-choreographed timeline! Playing Full Timeline Movie now.');
  }, [showToast]);

  const handleResetWorkspace = useCallback(() => {
    clearSavedStudioState();
    setStory(DEFAULT_STORY_CONFIG);
    handleLoadDemo();
    showToast('Workspace reset to defaults');
  }, [handleLoadDemo, showToast]);

  // Live cut-sensitivity adjustment using cached frame metrics
  const handleCutThresholdChange = useCallback(
    (nextThreshold: number) => {
      setProject((prev) => {
        if (cachedFrames.length > 0) {
          const { deltas, shots } = detectCutsFromFrames(
            cachedFrames,
            prev.duration,
            nextThreshold
          );
          return { ...prev, cutThreshold: nextThreshold, deltas, shots };
        }
        return { ...prev, cutThreshold: nextThreshold };
      });
    },
    [cachedFrames]
  );

  // Toggle manual cut at timestamp on timeline
  const handleToggleCutAtTime = useCallback(
    (t: number) => {
      if (cachedFrames.length > 0) {
        let closestIdx = 0;
        let bestDist = Infinity;
        cachedFrames.forEach((f, idx) => {
          const d = Math.abs(f.t - t);
          if (d < bestDist) {
            bestDist = d;
            closestIdx = idx;
          }
        });
        if (closestIdx <= 0) return;

        const existingCuts = new Set<number>();
        project.deltas.forEach((d, idx) => {
          if (d.isCut && idx > 0) existingCuts.add(idx);
        });
        const removing = existingCuts.has(closestIdx);
        if (removing) existingCuts.delete(closestIdx);
        else existingCuts.add(closestIdx);

        const { deltas, shots } = detectCutsFromFrames(
          cachedFrames,
          project.duration,
          project.cutThreshold,
          existingCuts
        );
        setProject((prev) => ({ ...prev, deltas, shots }));
        showToast(
          removing
            ? `Removed cut near ${cachedFrames[closestIdx].t.toFixed(1)}s`
            : `Added cut at ${cachedFrames[closestIdx].t.toFixed(1)}s`
        );
      }
    },
    [cachedFrames, project.deltas, project.duration, project.cutThreshold, showToast]
  );

  const handlePaletteChange = useCallback((key: keyof PaletteColors, hex: string) => {
    setProject((prev) => ({
      ...prev,
      palette: { ...prev.palette, [key]: hex },
    }));
  }, []);

  const handleUpdateShot = useCallback((index: number, patch: Partial<ShotItem>) => {
    setProject((prev) => {
      const next = prev.shots.map((s, i) => (i === index ? { ...s, ...patch } : s));
      const maxEnd = next.reduce((acc, s) => Math.max(acc, s.end), prev.duration);
      return { ...prev, shots: next, duration: Math.max(prev.duration, maxEnd) };
    });
  }, []);

  const handleAddShot = useCallback(() => {
    setProject((prev) => {
      const lastEnd = prev.shots.length ? prev.shots[prev.shots.length - 1].end : 0;
      const n = prev.shots.length + 1;
      const newEnd = Number((lastEnd + 2.5).toFixed(2));
      const newShot: ShotItem = {
        id: 'S' + String(n).padStart(2, '0'),
        start: Number(lastEnd.toFixed(2)),
        end: newEnd,
        script: `Beat ${n}: New scene narration`,
        seen: '3D hero subject + environment props',
        act: 'Smooth camera-linked animation',
        camera: CAMERA_MOVES[n % CAMERA_MOVES.length],
        label: 'cg_3d',
        transition: 'Match-on-Action (C1 Velocity Carryover)',
        thumb: makeDemoThumb(
          `S${String(n).padStart(2, '0')} BEAT`,
          prev.palette.bg,
          prev.palette.accent,
          n
        ),
      };
      return {
        ...prev,
        duration: Math.max(prev.duration, newEnd),
        shots: [...prev.shots, newShot],
      };
    });
    showToast('Added new shot to timeline');
  }, [showToast]);

  const handleDeleteShot = useCallback(
    (index: number) => {
      setProject((prev) => ({
        ...prev,
        shots: renumberShots(prev.shots.filter((_, i) => i !== index)),
      }));
      showToast('Removed shot');
    },
    [showToast]
  );

  const handleSplitShot = useCallback(
    (index: number) => {
      setProject((prev) => ({
        ...prev,
        shots: splitShot(prev.shots, index),
      }));
      showToast('Split shot into two segments');
    },
    [showToast]
  );

  const handleReorderShot = useCallback((fromIndex: number, toIndex: number) => {
    setProject((prev) => ({
      ...prev,
      shots: reorderShots(prev.shots, fromIndex, toIndex),
    }));
  }, []);

  // Guaranteed async ZIP export (awaits full Contact Sheet thumbnail decoding first!)
  const handleDownloadZip = useCallback(async () => {
    if (project.shots.length === 0) {
      showToast('Add at least one shot before exporting a pack.');
      return;
    }
    setIsExporting(true);
    try {
      const pngBlob = await renderContactSheetBlob(project);
      const pngBytes = pngBlob ? new Uint8Array(await pngBlob.arrayBuffer()) : new Uint8Array();
      const entries = buildPackZipEntries(project, story, pngBytes);
      const zip = createZipBlob(entries);
      const isHf = project.renderTarget === 'hyperframes';
      downloadBlob(zip, isHf ? 'rea_hyperframes_pack.zip' : 'rea_style_pack.zip');
      showToast(
        isHf
          ? `Exported rea_hyperframes_pack.zip (${entries.length} files incl. index.html, package.json & setup_offline.sh)`
          : `Exported rea_style_pack.zip (${entries.length} files + verified contact sheet)`
      );
    } catch {
      showToast('Failed to assemble style pack ZIP.');
    } finally {
      setIsExporting(false);
    }
  }, [project, story, showToast]);

  const handleDownloadSkillPack = useCallback(
    async (customSlug?: string, engineTarget: SkillEngineTarget = 'v43_chibi') => {
      if (project.shots.length === 0) {
        showToast('Add at least one shot before minting a Runnable Skill Pack.');
        return;
      }
      setIsExporting(true);
      try {
        const templates =
          engineTarget === 'inkbeat_3d_dual'
            ? INKBEAT_DUAL_TEMPLATES
            : ENGINE_V43_TEMPLATES;
        const compiled = await compileSkillPack(
          project,
          story,
          templates,
          customSlug,
          engineTarget
        );
        if (!compiled.allPassed) {
          const failed = compiled.preflight
            .filter((c) => !c.passed)
            .map((c) => c.label)
            .join(', ');
          showToast(`Skill Pack blocked by Preflight Gate: ${failed}`);
          return;
        }
        const blob = createSkillPackZipBlob(compiled);
        downloadBlob(blob, compiled.zipFileName);
        showToast(
          engineTarget === 'inkbeat_3d_dual'
            ? `Minted ${compiled.zipFileName} (${compiled.files.length} files · Inkbeat 3D Dual R3F + Python · SHA-256 verified)`
            : `Minted ${compiled.zipFileName} (${compiled.files.length} files · 14 Python engines · SHA-256 verified)`
        );
      } catch {
        showToast('Failed to compile Runnable Skill Pack ZIP.');
      } finally {
        setIsExporting(false);
      }
    },
    [project, story, showToast]
  );

  const handleDownloadSingleFile = useCallback(
    (key: ExportFileKey) => {
      const files = getExportFiles(project, story);
      const item = files[key];
      downloadBlob(new Blob([item.content], { type: item.mime }), item.name);
      showToast(`Downloaded ${item.name}`);
    },
    [project, story, showToast]
  );

  const handleDownloadSheetPng = useCallback(async () => {
    const blob = await renderContactSheetBlob(project);
    if (blob) {
      downloadBlob(blob, 'storyboard_contact_sheet.png');
      showToast('Downloaded storyboard_contact_sheet.png');
    }
  }, [project, showToast]);

  const handleReloadZip = useCallback(
    async (file: File) => {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const parsed = await parseStylePackZip(bytes, file.name);
        const restoredShots = parsed.shots.map((s, idx) => ({
          ...s,
          thumb:
            s.thumb ||
            makeDemoThumb(s.id, parsed.palette.bg, parsed.palette.accent, idx),
        }));
        setCachedFrames([]);
        setProject((prev) => ({
          ...prev,
          isDemo: false,
          fileName: parsed.fileName,
          width: parsed.width,
          height: parsed.height,
          duration: parsed.duration,
          targetFps: parsed.targetFps,
          bpm: parsed.bpm,
          mood: parsed.mood,
          contrastRatio: parsed.contrastRatio,
          edgeDensity: parsed.edgeDensity,
          flatRatio: parsed.flatRatio,
          detectedStyleKey: parsed.detectedStyleKey,
          detectedProductionMode: parsed.detectedProductionMode,
          productionMode: parsed.productionMode,
          detectedSoundGrammar: parsed.detectedSoundGrammar,
          soundGrammar: parsed.soundGrammar,
          renderTarget: parsed.renderTarget,
          airGapped: parsed.airGapped,
          palette: parsed.palette,
          shots: restoredShots,
        }));
        if (parsed.story) {
          setStory((prev) => ({ ...prev, ...parsed.story }));
        }
        showToast(`Reloaded Style DNA from ${parsed.fileName} (${restoredShots.length} shots)`);
      } catch (err) {
        showToast((err as Error)?.message || 'Failed to parse ZIP archive.');
      }
    },
    [showToast]
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-[#090c14] dark:text-slate-100">
      <Header
        activeStep={activeStep}
        onSelectStep={setActiveStep}
        onExportZip={handleDownloadZip}
        isExporting={isExporting}
        shotCount={project.shots.length}
      />

      {/* Quiet workspace utility bar (Theme toggle + local status + reset — keeps Top Bar clean) */}
      <div className="border-b border-slate-200/80 bg-white/60 dark:border-slate-800/80 dark:bg-[#0c111d]/70">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs text-slate-500 sm:px-6 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-emerald-700 dark:text-emerald-400">
              100% Offline Engine
            </span>
            <span aria-hidden="true">·</span>
            <span>Auto-saved locally</span>
            <span aria-hidden="true" className="hidden sm:inline">
              ·
            </span>
            <span className="hidden sm:inline">Press 1–4 to switch steps</span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              data-testid="open-help-guide"
              onClick={() => setHelpOpen(true)}
              title="Open the interactive Quick Start, Button Cheat-Sheet, and Ancient Jar Cinema Guide (Shortcut: ?)"
              className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 transition-colors hover:border-blue-400 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"
            >
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Help &amp; Guide</span>
            </button>

            <button
              type="button"
              onClick={handleResetWorkspace}
              title="Clear local edits and restore the default studio demo"
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Reset</span>
            </button>

            <div
              role="group"
              aria-label="Color theme"
              className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900"
            >
              <button
                type="button"
                onClick={() => setTheme('light')}
                aria-pressed={theme === 'light'}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                  theme === 'light'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <Sun className="h-3 w-3" aria-hidden="true" />
                <span>White</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                aria-pressed={theme === 'dark'}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                  theme === 'dark'
                    ? 'bg-slate-800 text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <Moon className="h-3 w-3" aria-hidden="true" />
                <span>Black</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-[1280px] px-4 py-6 pb-16 sm:px-6">
        {/* Compact Dismissible Contextual Step Tip Bar */}
        {showStepTip && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-[#111726] dark:text-slate-300">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] font-bold text-blue-600 dark:text-blue-400">
                {STEP_TIPS[activeStep].label}
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                |
              </span>
              <span>{STEP_TIPS[activeStep].tip}</span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setHelpOpen(true)}
                className="shrink-0 font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                Button Guide (?)
              </button>
              <button
                type="button"
                onClick={() => setShowStepTip(false)}
                aria-label="Hide step tip"
                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {activeStep === 'analyze' && (
          <AnalyzeStep
            project={project}
            videoFile={videoFile}
            videoUrl={videoUrl}
            videoRef={videoRef}
            isScanning={isScanning}
            scanProgress={scanProgress}
            statusMessage={statusMessage}
            hasCachedFrames={cachedFrames.length > 0}
            previewTime={previewTime}
            isPreviewPlaying={isPreviewPlaying}
            onSelectFile={handleSelectFile}
            onRunForensics={handleRunForensics}
            onCancelScan={handleCancelScan}
            onLoadDemo={handleLoadDemo}
            onLoadRetroDemo={handleLoadRetroDemo}
            onLoadRicksDemo={handleLoadRicksDemo}
            onLoadAncientJarDemo={() => handleLoadAncientJarDemo(false)}
            onUpdateProject={(patch) => setProject((p) => ({ ...p, ...patch }))}
            onCutThresholdChange={handleCutThresholdChange}
            onPaletteChange={handlePaletteChange}
            onSeekPreview={setPreviewTime}
            onTogglePreviewPlay={() => setIsPreviewPlaying((p) => !p)}
            onToggleCutAtTime={handleToggleCutAtTime}
            onVideoLoadedMetadata={handleVideoLoadedMetadata}
            onDownloadZip={handleDownloadZip}
            onGoCameraLab={() => setActiveStep('camera')}
            onGoStory={() => setActiveStep('story')}
          />
        )}

        {activeStep === 'camera' && (
          <CameraLabStep
            project={project}
            lastChoreographDiff={lastChoreographDiff}
            choreographTick={choreographTick}
            onDismissDiff={() => setLastChoreographDiff(null)}
            onApplyRigToShot={handleApplyRigToShot}
            onAutoChoreograph={handleAutoChoreograph}
            onCopyText={copyText}
          />
        )}

        {activeStep === 'pack' && (
          <PackStep
            project={project}
            story={story}
            onUpdateProject={(patch) => setProject((p) => ({ ...p, ...patch }))}
            onDownloadZip={handleDownloadZip}
            onDownloadSkillPack={handleDownloadSkillPack}
            onDownloadSingleFile={handleDownloadSingleFile}
            onCopyText={copyText}
            onDownloadSheetPng={handleDownloadSheetPng}
            onUpdateShot={handleUpdateShot}
            onAddShot={handleAddShot}
            onDeleteShot={handleDeleteShot}
            onSplitShot={handleSplitShot}
            onReorderShot={handleReorderShot}
            onAutoChoreograph={handleAutoChoreograph}
            onGoStory={() => setActiveStep('story')}
          />
        )}

        {activeStep === 'story' && (
          <StoryStep
            project={project}
            story={story}
            onUpdateProject={(patch) => setProject((p) => ({ ...p, ...patch }))}
            onUpdateStory={(patch) => setStory((s) => ({ ...s, ...patch }))}
            onReloadZip={handleReloadZip}
            onCopyPrompt={(prompt) =>
              copyText(prompt, 'Copied Master Prompt! Drop ZIP + paste into any AI.')
            }
            onDownloadPrompt={(prompt) => {
              downloadBlob(
                new Blob([prompt], { type: 'text/markdown' }),
                'NEW_STORY_PROMPT.md'
              );
              showToast('Downloaded NEW_STORY_PROMPT.md');
            }}
            onOneClickLaunch={(prompt) => {
              copyText(prompt, 'Prompt copied + downloading style pack ZIP!');
              handleDownloadZip();
            }}
          />
        )}
      </main>

      <HelpGuideModal
        isOpen={helpOpen}
        activeStep={activeStep}
        onClose={() => setHelpOpen(false)}
        onSelectStep={setActiveStep}
        onTryAncientJar={() => handleLoadAncientJarDemo(true)}
      />

      {/* Accessible toast notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-5 bottom-5 z-50 rounded-xl border border-blue-400/40 bg-slate-900 px-4 py-2.5 text-xs font-semibold text-slate-50 shadow-xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
