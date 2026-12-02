import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Pause,
  Play,
  Sparkles,
  Zap,
} from 'lucide-react';
import { CameraRigId, ShotItem, StudioProject } from '../types/studio';
import {
  CAMERA_RIGS,
  computeCameraDutyCycle,
  evaluateCameraRig,
  getCameraRigById,
  ImpactEvent,
  inferRigIdFromCameraString,
  RICKS_SHADOW_BUDGET_PCT,
  RigCategory,
  VIRAL_DUTY_CYCLE_TARGET,
} from '../lib/cameraRigs';
import { getActivePreset } from '../lib/forensics';

interface CameraLabStepProps {
  project: StudioProject;
  onApplyRigToShot: (shotIndex: number, rigId: CameraRigId, impactShake: boolean) => void;
  onAutoChoreograph: () => void;
  onCopyText: (txt: string, msg: string) => void;
}

const CATEGORIES: Array<'All' | RigCategory> = [
  'All',
  'Kinetic',
  'Spatial 3D',
  'Lens & Focus',
  'Portal & Transition',
];

type CodeEngineTab = 'threejs' | 'opencv' | 'ffmpeg';

export function CameraLabStep({
  project,
  onApplyRigToShot,
  onAutoChoreograph,
  onCopyText,
}: CameraLabStepProps) {
  const [selectedRigId, setSelectedRigId] = useState<CameraRigId>(() =>
    project.shots[0]
      ? project.shots[0].rigId || inferRigIdFromCameraString(project.shots[0].camera, project.shots[0].transition)
      : 'portal_flythrough'
  );
  const [categoryFilter, setCategoryFilter] = useState<'All' | RigCategory>('All');
  const [codeTab, setCodeTab] = useState<CodeEngineTab>('threejs');
  const [playing, setPlaying] = useState(true);
  const [u, setU] = useState(0.28);
  const [showCraftOverlay, setShowCraftOverlay] = useState(true);
  const [steppedCadence, setSteppedCadence] = useState(false);
  const [selectedShotIdx, setSelectedShotIdx] = useState(0);
  const [attachShake, setAttachShake] = useState(false);
  const [impacts, setImpacts] = useState<ImpactEvent[]>([]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const uRef = useRef(0.28);
  const clockRef = useRef(0.84);
  const lastTsRef = useRef(0);

  const activeRig = useMemo(() => getCameraRigById(selectedRigId), [selectedRigId]);
  const preset = useMemo(
    () => getActivePreset(project.stylePreset, project.detectedStyleKey),
    [project.stylePreset, project.detectedStyleKey]
  );
  const duty = useMemo(() => computeCameraDutyCycle(project.shots), [project.shots]);

  const filteredRigs = useMemo(() => {
    if (categoryFilter === 'All') return CAMERA_RIGS;
    return CAMERA_RIGS.filter((r) => r.category === categoryFilter);
  }, [categoryFilter]);

  const safeShotIdx = Math.min(selectedShotIdx, Math.max(0, project.shots.length - 1));
  const selectedShot: ShotItem | undefined = project.shots[safeShotIdx];

  // Smooth deterministic playback loop (3.0s per rig cycle)
  useEffect(() => {
    if (!playing) {
      lastTsRef.current = 0;
      return;
    }
    let rafId = 0;
    let accum = 0;
    const cycleSec = 3.0;

    const tick = (ts: number) => {
      if (!lastTsRef.current) lastTsRef.current = ts;
      const dt = Math.min(0.06, (ts - lastTsRef.current) / 1000);
      lastTsRef.current = ts;
      clockRef.current += dt;
      uRef.current = (uRef.current + dt / cycleSec) % 1.0;

      accum += dt;
      if (accum >= 0.045) {
        accum = 0;
        setU(uRef.current);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing]);

  const rigState = useMemo(
    () => evaluateCameraRig(selectedRigId, u, clockRef.current, impacts),
    [selectedRigId, u, impacts]
  );

  // Render live 16-Rig Interactive Cinema Stage
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    const st = rigState;
    const animT = steppedCadence || selectedRigId === 'stepped_map_tilt'
      ? st.steppedTime
      : st.isFrozenClock
      ? 1.0
      : clockRef.current;

    ctx.clearRect(0, 0, W, H);
    ctx.save();

    // Base Room A backdrop
    const isPortalRoomB =
      (selectedRigId === 'portal_flythrough' || selectedRigId === 'match_cut_iris') &&
      st.irisProgress >= 0.5;

    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    if (isPortalRoomB) {
      bgGrad.addColorStop(0, '#0f172a');
      bgGrad.addColorStop(1, '#1e1b4b');
    } else {
      bgGrad.addColorStop(0, project.palette.bg);
      bgGrad.addColorStop(1, '#090b12');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Apply global Dutch Roll + Trauma-Squared Impact Shake
    ctx.translate(W / 2 + st.shakeDx * 46, H / 2 + st.shakeDy * 46);
    ctx.rotate((st.rollDeg * Math.PI) / 180);
    ctx.translate(-W / 2, -H / 2);

    // ---- LAYER 1: BACKGROUND ARCHITECTURE / 3D SET (scales independently for Dolly Zoom!) ----
    ctx.save();
    if (st.bgBlurPx > 0.4) {
      ctx.filter = `blur(${Math.min(10, st.bgBlurPx)}px)`;
    }
    ctx.translate(W / 2, H / 2);
    ctx.scale(st.bgScale, st.bgScale);
    ctx.translate(-W / 2, -H / 2);

    const bgPanX = -st.camX * 28;
    const bgPanY = st.camY * 22;

    if (isPortalRoomB) {
      // Brain Control Room interior (Ricks Clips Shot S9)
      ctx.strokeStyle = '#38bdf866';
      ctx.lineWidth = 2;
      for (let r = 48; r <= 240; r += 44) {
        ctx.beginPath();
        ctx.arc(W / 2 + bgPanX * 0.4, H * 0.46, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Circular wooden porthole window
      ctx.fillStyle = '#0ea5e933';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(W * 0.5 + bgPanX * 0.5, H * 0.34, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('BRAIN CONTROL ROOM', W * 0.5 + bgPanX * 0.5, H * 0.2);
      ctx.textAlign = 'left';
    } else if (selectedRigId === 'top_down_crane' || selectedRigId === 'stepped_map_tilt') {
      // Evidence Board / GIS Map Flat-Lay + 0->24deg tilt illusion
      const tiltCompression = 1 - (Math.abs(st.pitchDeg) / 90) * 0.25;
      ctx.save();
      ctx.translate(W / 2 + bgPanX * 0.6, H / 2 + bgPanY * 0.6);
      ctx.scale(1, tiltCompression);
      ctx.fillStyle = '#e2d7c5';
      ctx.fillRect(-170, -110, 340, 220);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1;
      for (let gx = -150; gx <= 150; gx += 30) {
        ctx.beginPath();
        ctx.moveTo(gx, -110);
        ctx.lineTo(gx, 110);
        ctx.stroke();
      }
      for (let gy = -90; gy <= 90; gy += 30) {
        ctx.beginPath();
        ctx.moveTo(-170, gy);
        ctx.lineTo(170, gy);
        ctx.stroke();
      }
      // Highlighted GIS route line
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-120, 50);
      ctx.bezierCurveTo(-40, -60, 40, 60, 125, -45);
      ctx.stroke();
      ctx.restore();
    } else if (selectedRigId === 'isometric_glide') {
      // True Isometric Architectural Grid (35.3deg pitch, 45deg yaw)
      ctx.strokeStyle = `${project.palette.accent}44`;
      ctx.lineWidth = 1.2;
      for (let i = -6; i <= 6; i++) {
        ctx.beginPath();
        ctx.moveTo(W / 2 + bgPanX + i * 38 - 180, H * 0.58 + bgPanY - i * 22 + 104);
        ctx.lineTo(W / 2 + bgPanX + i * 38 + 180, H * 0.58 + bgPanY - i * 22 - 104);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(W / 2 + bgPanX + i * 38 - 180, H * 0.58 + bgPanY + i * 22 - 104);
        ctx.lineTo(W / 2 + bgPanX + i * 38 + 180, H * 0.58 + bgPanY + i * 22 + 104);
        ctx.stroke();
      }
      // Isometric building block
      const bx = W / 2 + bgPanX * 0.7;
      const by = H * 0.54 + bgPanY * 0.5;
      ctx.fillStyle = `${project.palette.primary}99`;
      ctx.beginPath();
      ctx.moveTo(bx, by - 64);
      ctx.lineTo(bx + 68, by - 28);
      ctx.lineTo(bx, by + 8);
      ctx.lineTo(bx - 68, by - 28);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = `${project.palette.bg}`;
      ctx.beginPath();
      ctx.moveTo(bx - 68, by - 28);
      ctx.lineTo(bx, by + 8);
      ctx.lineTo(bx, by + 72);
      ctx.lineTo(bx - 68, by + 36);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = `${project.palette.accent}55`;
      ctx.beginPath();
      ctx.moveTo(bx + 68, by - 28);
      ctx.lineTo(bx, by + 8);
      ctx.lineTo(bx, by + 72);
      ctx.lineTo(bx + 68, by + 36);
      ctx.closePath();
      ctx.fill();
    } else {
      // Western / Architectural 3D Horizon + Saloon Facade Columns
      const horizonY = H * (selectedRigId === 'low_angle_push' ? 0.68 : 0.58) + bgPanY;
      // Warm ground plane
      ctx.fillStyle = 'rgba(217, 119, 6, 0.14)';
      ctx.fillRect(0, horizonY, W, H - horizonY);

      // Perspective vanishing floor lines
      ctx.strokeStyle = `${project.palette.primary}40`;
      ctx.lineWidth = 1;
      for (let gx = -5; gx <= 5; gx++) {
        ctx.beginPath();
        ctx.moveTo(W / 2 + bgPanX * 0.4 + gx * 18, horizonY);
        ctx.lineTo(W / 2 + bgPanX * 1.4 + gx * 110, H);
        ctx.stroke();
      }

      // Background Saloon / Facade silhouettes (Z=-6)
      ctx.fillStyle = `${project.palette.primary}2c`;
      for (let b = -2; b <= 3; b++) {
        const bx = bgPanX * 0.45 + b * 112 + 44;
        const bh = 95 + ((b + 4) % 3) * 28;
        ctx.fillRect(bx, horizonY - bh, 86, bh);
        ctx.strokeStyle = `${project.palette.accent}35`;
        ctx.strokeRect(bx, horizonY - bh, 86, bh);
      }

      // 23% Warm-Gray Directional Ground Shadow Budget (Ricks Clips craft lock)
      ctx.fillStyle = 'rgba(28, 25, 23, 0.46)';
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 12);
      ctx.lineTo(W * 0.62 + bgPanX * 0.4, horizonY + 12);
      ctx.lineTo(W * 0.44 + bgPanX * 0.8, H);
      ctx.lineTo(0, H);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // ---- LAYER 2: Z=0 2D BILLBOARD CHARACTER + REAL 3D CAST SHADOW + MULTI-ANGLE SWAP ----
    ctx.save();
    const charPanX = -st.camX * 52;
    const charX = W * 0.5 + charPanX;
    const charY = H * 0.68 + st.camY * 14;
    const breath = st.isFrozenClock ? 1.0 : 1 + 0.02 * Math.sin(animT * 2.2);

    ctx.translate(charX, charY);
    ctx.scale(st.charScale, st.charScale);

    // Real 3D Cast Ground Shadow (RGBADepthPacking equivalent)
    ctx.fillStyle = 'rgba(15, 12, 10, 0.52)';
    ctx.beginPath();
    ctx.ellipse(26, 26, 46, 13, 0.14, 0, Math.PI * 2);
    ctx.fill();

    // Bullet-Time suspended projectile orbit ring
    if (selectedRigId === 'bullet_time_orbit') {
      ctx.strokeStyle = '#facc15aa';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, -48, 86, 24, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      const px = Math.cos((st.yawDeg * Math.PI) / 180) * 86;
      const py = -48 + Math.sin((st.yawDeg * Math.PI) / 180) * 24;
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(px, py, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Character Billboard Silhouette (changes geometry on >45deg sprite swap!)
    ctx.save();
    ctx.scale(1 / Math.sqrt(breath), breath);
    const isSide = Math.abs(st.yawDeg) >= 75;
    const is3Q = Math.abs(st.yawDeg) >= 45 && Math.abs(st.yawDeg) < 75;
    const torsoW = isSide ? 24 : is3Q ? 34 : 44;

    // Thick bottom-right variable-width ink shadow outline (Ricks Clips craft rule)
    ctx.fillStyle = '#090b10';
    ctx.beginPath();
    ctx.roundRect(-torsoW / 2 + 3, -52 + 3, torsoW, 68, 10);
    ctx.fill();

    // Body
    ctx.fillStyle = isPortalRoomB ? '#38bdf8' : project.palette.primary;
    ctx.strokeStyle = '#090b10';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-torsoW / 2, -52, torsoW, 68, 10);
    ctx.fill();
    ctx.stroke();

    // Head (with directional sun shading + eye shift based on sprite angle)
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.ellipse(0, -76, isSide ? 18 : 22, 24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Directional 23% face shadow wedge
    ctx.fillStyle = 'rgba(41, 37, 36, 0.26)';
    ctx.beginPath();
    ctx.arc(0, -76, 20, -Math.PI * 0.25, Math.PI * 0.55);
    ctx.fill();

    // Eyes (shift laterally when 3/4 or side sprite swaps in)
    const eyeShift = st.yawDeg >= 45 ? 7 : st.yawDeg <= -45 ? -7 : 0;
    ctx.fillStyle = '#090b10';
    ctx.beginPath();
    ctx.arc(-6 + eyeShift, -78, 3, 0, Math.PI * 2);
    if (!isSide) ctx.arc(7 + eyeShift, -78, 3, 0, Math.PI * 2);
    ctx.fill();

    // Legs
    ctx.strokeStyle = '#090b10';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-10, 16);
    ctx.lineTo(-14, 42);
    ctx.moveTo(10, 16);
    ctx.lineTo(14, 42);
    ctx.stroke();
    ctx.restore();
    ctx.restore();

    // ---- LAYER 3: FOREGROUND OCCLUDER (Z=+1.5, f/1.8 near-plane blur) ----
    if (selectedRigId === 'foreground_wipe' || selectedRigId === 'rack_focus' || selectedRigId === 'parallax_truck') {
      ctx.save();
      if (st.fgBlurPx > 0.4) {
        ctx.filter = `blur(${Math.min(9, st.fgBlurPx)}px)`;
      }
      const postX =
        selectedRigId === 'rack_focus'
          ? W * 0.16
          : W * 0.5 + st.fgOffsetX * (W * 0.42);
      ctx.fillStyle = '#1c1917';
      ctx.fillRect(postX - 24, 0, 48, H);
      ctx.fillStyle = 'rgba(250, 204, 21, 0.14)';
      ctx.fillRect(postX + 18, 0, 6, H);
      ctx.restore();
    }

    // ---- LAYER 4: WHIP-PAN 180deg SHUTTER BLUR STREAKS ----
    if (st.motionBlurPx > 2) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.65, st.motionBlurPx / 24);
      ctx.fillStyle = project.palette.accent;
      for (let i = 0; i < 14; i++) {
        const sy = (i / 14) * H + ((animT * 90) % 24);
        ctx.fillRect(0, sy, W, 3 + (i % 3));
      }
      ctx.restore();
    }

    // ---- LAYER 5: EYE-PUPIL / MATCH-CUT CIRCULAR IRIS PORTAL ----
    if (selectedRigId === 'portal_flythrough' || selectedRigId === 'match_cut_iris') {
      const distFromCut = Math.abs(st.irisProgress - 0.5); // 0 right at black pupil cut!
      if (distFromCut < 0.24) {
        const norm = distFromCut / 0.24;
        const holeR = Math.max(2, norm * Math.hypot(W, H) * 0.55);
        ctx.save();
        ctx.fillStyle = '#03050a';
        ctx.beginPath();
        ctx.rect(0, 0, W, H);
        ctx.arc(W / 2, H * 0.46, holeR, 0, Math.PI * 2, true);
        ctx.fill('evenodd');
        ctx.strokeStyle = '#facc15aa';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(W / 2, H * 0.46, holeR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.restore();

    // ---- CRAFT OVERLAY HUD (Sprite Swap Compass, Shadow Budget, Frozen Clock) ----
    ctx.fillStyle = 'rgba(9, 13, 22, 0.82)';
    ctx.fillRect(10, 10, W - 20, 26);
    ctx.fillStyle = '#facc15';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillText(
      `#${String(activeRig.index).padStart(2, '0')} ${activeRig.shortName.toUpperCase()} · FOV ${st.fov.toFixed(0)}° · Z=${st.camZ.toFixed(1)}`,
      18,
      27
    );

    if (showCraftOverlay) {
      ctx.fillStyle = 'rgba(9, 13, 22, 0.84)';
      ctx.fillRect(10, H - 36, W - 20, 26);
      ctx.fillStyle = st.spriteSwapTriggered ? '#34d399' : '#cbd5e1';
      ctx.font = '600 10px "JetBrains Mono", monospace';
      const rightLabel = st.isFrozenClock
        ? 'CLOCK FROZEN (BULLET-TIME)'
        : st.spriteSwapTriggered
        ? `SPRITE SWAP: ${st.spriteAngleLabel}`
        : `SPRITE: ${st.spriteAngleLabel} · SHADOW ${RICKS_SHADOW_BUDGET_PCT}%`;
      ctx.fillText(rightLabel, 18, H - 19);
    }
  }, [rigState, activeRig, selectedRigId, project.palette, showCraftOverlay, steppedCadence]);

  const handleTriggerImpact = () => {
    const nowT = clockRef.current;
    setImpacts((prev) => [
      ...prev.filter((ev) => nowT - ev.t0 < 2.5),
      { t0: nowT, amount: 0.92, decay: 1.45 },
    ]);
  };

  const activeSnippet =
    codeTab === 'threejs'
      ? activeRig.threejsSnippet
      : codeTab === 'opencv'
      ? activeRig.opencvSnippet
      : activeRig.ffmpegSnippet;

  return (
    <div className="space-y-6">
      {/* Top Cinema Duty Cycle & Craft Standards Bar (Single-Elevation, Clean Dividers) */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111726]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
              16-Rig Cinema Camera Lab
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Audition deterministic <code className="font-mono">seek(t)</code> camera moves, trigger
              Trauma-Squared impact physics, and wire viral choreography directly into your timeline.
            </p>
          </div>

          <button
            type="button"
            onClick={onAutoChoreograph}
            disabled={project.shots.length === 0}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-45 dark:bg-blue-500 dark:text-slate-950 dark:hover:bg-blue-400"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Auto-Choreograph Timeline (≥{VIRAL_DUTY_CYCLE_TARGET}%)</span>
          </button>
        </div>

        <div className="grid grid-cols-2 divide-x divide-y divide-slate-200 sm:grid-cols-4 sm:divide-y-0 dark:divide-slate-800">
          <div className="min-w-0 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Camera Duty Cycle</div>
            <div
              data-testid="camera-duty-cycle"
              className={`mt-1 font-mono text-base font-bold tabular-nums ${
                duty.meetsViralTarget
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {duty.dutyCyclePct}%{' '}
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                / ≥{VIRAL_DUTY_CYCLE_TARGET}% viral
              </span>
            </div>
          </div>

          <div className="min-w-0 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Shadow Budget Lock</div>
            <div className="mt-1 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {RICKS_SHADOW_BUDGET_PCT}% Warm-Gray
            </div>
          </div>

          <div className="min-w-0 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">2D Sprite Swap Rule</div>
            <div className="mt-1 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
              &gt;45° Orbit Angle
            </div>
          </div>

          <div className="min-w-0 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Active Archetype</div>
            <div className="mt-1 truncate text-sm font-bold text-slate-900 dark:text-slate-100">
              {preset.shortName}
            </div>
          </div>
        </div>
      </section>

      {/* Main 2-Column Interactive Camera Lab */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        {/* LEFT COLUMN: 16-Rig Interactive Library + Engine Code Inspector */}
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111726]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3.5 dark:border-slate-800">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                16 Reusable Viral Camera Movements
              </h2>

              <div
                role="group"
                aria-label="Filter camera rigs by category"
                className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900"
              >
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={categoryFilter === cat}
                    onClick={() => setCategoryFilter(cat)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      categoryFilter === cat
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {filteredRigs.map((rig) => {
                const selected = rig.id === selectedRigId;
                return (
                  <button
                    key={rig.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setSelectedRigId(rig.id);
                      uRef.current = 0.08;
                      setU(0.08);
                    }}
                    className={`flex flex-col items-start rounded-lg border p-3 text-left transition-colors ${
                      selected
                        ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/35'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/40 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex w-full items-baseline justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        <span className="mr-1.5 font-mono text-[11px] text-slate-400">
                          {String(rig.index).padStart(2, '0')}.
                        </span>
                        {rig.name}
                      </span>
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {rig.lensFeel} · {rig.category}
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                      {rig.bestFor}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Deterministic Code Recipe Inspector (Three.js / OpenCV / FFmpeg) */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111726]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Deterministic <code className="font-mono">seek(t)</code> Engine Recipe
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {activeRig.description}
                </p>
              </div>
            </div>

            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
              <div
                role="tablist"
                aria-label="Camera code engine"
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900"
              >
                {(
                  [
                    { id: 'threejs', label: 'Three.js seek(t)' },
                    { id: 'opencv', label: 'OpenCV + PyCairo (Solution A)' },
                    { id: 'ffmpeg', label: 'FFmpeg lavfi (Solution C)' },
                  ] as Array<{ id: CodeEngineTab; label: string }>
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={codeTab === t.id}
                    onClick={() => setCodeTab(t.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                      codeTab === t.id
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() =>
                  onCopyText(activeSnippet, `Copied ${activeRig.shortName} (${codeTab}) recipe`)
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copy Recipe</span>
              </button>
            </div>

            <pre
              data-testid="camera-rig-code"
              className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-[#0b1120] p-4 font-mono text-xs leading-relaxed text-slate-200 dark:border-slate-800"
            >
              {activeSnippet}
            </pre>
          </section>
        </div>

        {/* RIGHT COLUMN: Sticky Live Cinema Stage + Impact Trigger + Wire-to-Shot */}
        <aside className="rounded-xl border border-slate-200 bg-white p-5 lg:sticky lg:top-20 dark:border-slate-800 dark:bg-[#111726]">
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Live Rig Stage · {activeRig.shortName}
            </span>
            <button
              type="button"
              onClick={() => setShowCraftOverlay((v) => !v)}
              aria-pressed={showCraftOverlay}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              {showCraftOverlay ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
              <span>Craft HUD</span>
            </button>
          </div>

          <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-slate-100 p-2.5 dark:border-slate-800 dark:bg-[#090d16]">
            <canvas
              ref={canvasRef}
              data-testid="camera-lab-canvas"
              data-rig={selectedRigId}
              data-duty-cycle={duty.dutyCyclePct}
              width={440}
              height={320}
              className="block h-auto w-full rounded-lg bg-[#0b1120]"
            />
          </div>

          {/* Playback + Trauma-Squared Impact Trigger */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              aria-label={playing ? 'Pause rig preview' : 'Play rig preview'}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 dark:bg-blue-500 dark:text-slate-950"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{playing ? 'Pause' : 'Play'}</span>
            </button>

            <input
              type="range"
              aria-label="Camera rig progress scrubber"
              min={0}
              max={1000}
              value={Math.round(u * 1000)}
              onChange={(e) => {
                const nextU = Number(e.target.value) / 1000;
                uRef.current = nextU;
                setU(nextU);
              }}
              className="h-1.5 flex-1 cursor-pointer accent-blue-600"
            />

            <button
              type="button"
              onClick={handleTriggerImpact}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-400/70 bg-amber-50 px-2.5 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100 dark:border-amber-600/60 dark:bg-amber-950/40 dark:text-amber-300"
            >
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Impact Shake</span>
            </button>
          </div>

          {/* Real-Time Deterministic Telemetry Readout */}
          <div className="mt-3 grid grid-cols-3 divide-x divide-slate-200 rounded-lg border border-slate-200 bg-slate-50 font-mono text-[11px] tabular-nums dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/60">
            <div className="p-2.5">
              <div className="text-[10px] text-slate-500 dark:text-slate-400">BG / Char Scale</div>
              <div className="mt-0.5 font-bold text-slate-900 dark:text-slate-100">
                {rigState.bgScale.toFixed(2)}× / {rigState.charScale.toFixed(2)}×
              </div>
            </div>
            <div className="p-2.5">
              <div className="text-[10px] text-slate-500 dark:text-slate-400">Yaw / Roll</div>
              <div className="mt-0.5 font-bold text-slate-900 dark:text-slate-100">
                {rigState.yawDeg.toFixed(0)}° / {rigState.rollDeg.toFixed(1)}°
              </div>
            </div>
            <div className="p-2.5">
              <div className="text-[10px] text-slate-500 dark:text-slate-400">DOF / Blur</div>
              <div className="mt-0.5 font-bold text-slate-900 dark:text-slate-100">
                {rigState.motionBlurPx > 0
                  ? `${rigState.motionBlurPx}px whip`
                  : `${rigState.bgBlurPx.toFixed(0)}/${rigState.fgBlurPx.toFixed(0)}px`}
              </div>
            </div>
          </div>

          {/* Anti-Ice-Skating Cadence Switch */}
          <label className="mt-3 flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700 dark:border-slate-800 dark:text-slate-300">
            <span>Step 2D cutouts at 12 fps (Vox / Stop-Motion feel)</span>
            <input
              type="checkbox"
              checked={steppedCadence}
              onChange={(e) => setSteppedCadence(e.target.checked)}
              className="h-4 w-4 rounded accent-blue-600"
            />
          </label>

          {/* Direct Wire-to-Shot Control */}
          <div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
              Assign This Rig to a Timeline Shot
            </div>
            {project.shots.length === 0 ? (
              <p className="mt-1.5 text-xs text-slate-500">
                Load a demo or analyze a video first to assign camera rigs to shots.
              </p>
            ) : (
              <div className="mt-2.5 space-y-2.5">
                <select
                  aria-label="Target timeline shot"
                  value={safeShotIdx}
                  onChange={(e) => setSelectedShotIdx(Number(e.target.value))}
                  className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  {project.shots.map((s, idx) => (
                    <option key={`${s.id}-${idx}`} value={idx}>
                      {s.id} ({s.start}s–{s.end}s) · {s.camera.split('(')[0].trim()}
                    </option>
                  ))}
                </select>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={attachShake}
                    onChange={(e) => setAttachShake(e.target.checked)}
                    className="h-4 w-4 rounded accent-blue-600"
                  />
                  <span>Attach Trauma-Squared Impact Shake on beat</span>
                </label>

                <button
                  type="button"
                  onClick={() => onApplyRigToShot(safeShotIdx, selectedRigId, attachShake)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    Apply &ldquo;{activeRig.shortName}&rdquo; to {selectedShot?.id}
                  </span>
                </button>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
