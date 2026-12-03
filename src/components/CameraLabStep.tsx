import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  Film,
  Layers,
  Pause,
  Play,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { CameraRigId, ShotItem, StudioProject } from '../types/studio';
import {
  ANCIENT_JAR_CINEMA_RULES,
  CAMERA_RIGS,
  ChoreographDiffSummary,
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
  lastChoreographDiff: ChoreographDiffSummary | null;
  choreographTick: number;
  onDismissDiff: () => void;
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
type StageMode = 'timeline' | 'single';

function getCategoryStyle(category: RigCategory, isActive: boolean): string {
  if (isActive) {
    return 'border-blue-600 bg-blue-600 text-white dark:border-blue-400 dark:bg-blue-500 dark:text-slate-950';
  }
  switch (category) {
    case 'Spatial 3D':
      return 'border-blue-300/80 bg-blue-50/80 text-blue-950 hover:border-blue-500 dark:border-blue-800/80 dark:bg-blue-950/35 dark:text-blue-100';
    case 'Kinetic':
      return 'border-amber-300/80 bg-amber-50/80 text-amber-950 hover:border-amber-500 dark:border-amber-800/80 dark:bg-amber-950/35 dark:text-amber-100';
    case 'Portal & Transition':
      return 'border-purple-300/80 bg-purple-50/80 text-purple-950 hover:border-purple-500 dark:border-purple-800/80 dark:bg-purple-950/35 dark:text-purple-100';
    case 'Lens & Focus':
    default:
      return 'border-emerald-300/80 bg-emerald-50/80 text-emerald-950 hover:border-emerald-500 dark:border-emerald-800/80 dark:bg-emerald-950/35 dark:text-emerald-100';
  }
}

export function CameraLabStep({
  project,
  lastChoreographDiff,
  choreographTick,
  onDismissDiff,
  onApplyRigToShot,
  onAutoChoreograph,
  onCopyText,
}: CameraLabStepProps) {
  const [stageMode, setStageMode] = useState<StageMode>(() =>
    project.shots.length > 0 ? 'timeline' : 'single'
  );
  const [selectedRigId, setSelectedRigId] = useState<CameraRigId>(() =>
    project.shots[0]
      ? project.shots[0].rigId ||
        inferRigIdFromCameraString(project.shots[0].camera, project.shots[0].transition)
      : 'orbital_hero'
  );
  const [categoryFilter, setCategoryFilter] = useState<'All' | RigCategory>('All');
  const [codeTab, setCodeTab] = useState<CodeEngineTab>('threejs');
  const [playing, setPlaying] = useState(true);
  const [u, setU] = useState(0.28);
  const [timelineTime, setTimelineTime] = useState(0);
  const [showCraftOverlay, setShowCraftOverlay] = useState(true);
  const [steppedCadence, setSteppedCadence] = useState(false);
  const [selectedShotIdx, setSelectedShotIdx] = useState(0);
  const [attachShake, setAttachShake] = useState(false);
  const [impacts, setImpacts] = useState<ImpactEvent[]>([]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const uRef = useRef(0.28);
  const timelineTimeRef = useRef(0);
  const clockRef = useRef(0.84);
  const lastTsRef = useRef(0);

  const totalDuration = useMemo(() => {
    const lastEnd = project.shots.reduce((acc, s) => Math.max(acc, s.end), 0);
    return Math.max(1, lastEnd || project.duration || 10);
  }, [project.shots, project.duration]);

  // Whenever user clicks "Auto-Choreograph Timeline", auto-switch to Full Timeline Movie & play from 0!
  useEffect(() => {
    if (choreographTick === 0) return;
    setStageMode('timeline');
    timelineTimeRef.current = 0;
    setTimelineTime(0);
    setPlaying(true);
  }, [choreographTick]);

  // Clamp timeline playhead if project duration shrinks (e.g., switching demo packs)
  useEffect(() => {
    if (timelineTimeRef.current > totalDuration) {
      timelineTimeRef.current = 0;
      setTimelineTime(0);
    }
  }, [totalDuration]);

  // Resolve active timeline shot & normalized progress when in Full Timeline Movie mode
  const timelinePlayback = useMemo(() => {
    if (project.shots.length === 0) {
      return { shotIndex: 0, shot: undefined as ShotItem | undefined, rigId: selectedRigId, localU: u };
    }
    const clampedT = Math.max(0, Math.min(totalDuration - 0.001, timelineTime));
    let idx = project.shots.findIndex((s) => clampedT >= s.start && clampedT < s.end);
    if (idx < 0) idx = project.shots.length - 1;
    const shot = project.shots[idx];
    const span = Math.max(0.1, shot.end - shot.start);
    const localU = Math.max(0, Math.min(1, (clampedT - shot.start) / span));
    const rigId = shot.rigId || inferRigIdFromCameraString(shot.camera, shot.transition);
    return { shotIndex: idx, shot, rigId, localU };
  }, [project.shots, timelineTime, totalDuration, selectedRigId, u]);

  const effectiveRigId: CameraRigId =
    stageMode === 'timeline' && project.shots.length > 0 ? timelinePlayback.rigId : selectedRigId;
  const effectiveU: number =
    stageMode === 'timeline' && project.shots.length > 0 ? timelinePlayback.localU : u;
  const effectiveClock: number =
    stageMode === 'timeline' && project.shots.length > 0 ? timelineTime : clockRef.current;

  // Automatic stateless impacts on shots that have impactShake enabled in Full Timeline Movie mode
  const effectiveImpacts: ImpactEvent[] = useMemo(() => {
    if (stageMode !== 'timeline') return impacts;
    const shotImpacts: ImpactEvent[] = project.shots
      .filter((s) => s.impactShake || s.rigId === 'dutch_tilt' || s.rigId === 'crash_zoom')
      .map((s) => ({
        t0: Number((s.start + (s.end - s.start) * 0.28).toFixed(2)),
        amount: 0.85,
        decay: 1.55,
      }));
    return [...shotImpacts, ...impacts];
  }, [stageMode, project.shots, impacts]);

  const activeRig = useMemo(() => getCameraRigById(effectiveRigId), [effectiveRigId]);
  const selectedLibraryRig = useMemo(() => getCameraRigById(selectedRigId), [selectedRigId]);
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

  // Smooth deterministic playback loop (either full timeline movie OR 3.0s single-rig loop)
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

      if (stageMode === 'timeline' && project.shots.length > 0) {
        timelineTimeRef.current = (timelineTimeRef.current + dt) % totalDuration;
      } else {
        uRef.current = (uRef.current + dt / cycleSec) % 1.0;
      }

      accum += dt;
      if (accum >= 0.045) {
        accum = 0;
        if (stageMode === 'timeline' && project.shots.length > 0) {
          setTimelineTime(timelineTimeRef.current);
        } else {
          setU(uRef.current);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, stageMode, project.shots.length, totalDuration]);

  const rigState = useMemo(
    () => evaluateCameraRig(effectiveRigId, effectiveU, effectiveClock, effectiveImpacts),
    [effectiveRigId, effectiveU, effectiveClock, effectiveImpacts]
  );

  // Render live 16-Rig Interactive Cinema Stage (Upgraded with Ancient Jar 3D crane, gate bars, X-ray & strata visuals)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    const st = rigState;
    const animT =
      steppedCadence || effectiveRigId === 'stepped_map_tilt'
        ? st.steppedTime
        : st.isFrozenClock
        ? 1.0
        : effectiveClock;

    ctx.clearRect(0, 0, W, H);
    ctx.save();

    const isPortalRoomB =
      (effectiveRigId === 'portal_flythrough' || effectiveRigId === 'match_cut_iris') &&
      st.irisProgress >= 0.5;

    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    if (isPortalRoomB) {
      bgGrad.addColorStop(0, '#0f172a');
      bgGrad.addColorStop(1, '#1e1b4b');
    } else if (effectiveRigId === 'dutch_tilt') {
      // Underground tectonic strata backdrop
      bgGrad.addColorStop(0, project.palette.bg);
      bgGrad.addColorStop(0.58, '#2b1815');
      bgGrad.addColorStop(1, '#45120d');
    } else {
      bgGrad.addColorStop(0, project.palette.bg);
      bgGrad.addColorStop(1, '#090b12');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Apply global Dutch Roll + Trauma-Squared Impact Shake
    ctx.translate(W / 2 + st.shakeDx * 48, H / 2 + st.shakeDy * 48);
    ctx.rotate((st.rollDeg * Math.PI) / 180);
    ctx.translate(-W / 2, -H / 2);

    // ---- LAYER 1: BACKGROUND ARCHITECTURE / 3D SET ----
    ctx.save();
    if (st.bgBlurPx > 0.4) {
      ctx.filter = `blur(${Math.min(10, st.bgBlurPx)}px)`;
    }
    ctx.translate(W / 2, H / 2);
    ctx.scale(st.bgScale, st.bgScale);
    ctx.translate(-W / 2, -H / 2);

    const bgPanX = -st.camX * 30;
    const bgPanY = st.camY * 24;

    if (isPortalRoomB) {
      // Interior Control / Throne Reflection World (Room B)
      ctx.strokeStyle = `${project.palette.accent}55`;
      ctx.lineWidth = 2;
      for (let r = 44; r <= 230; r += 42) {
        ctx.beginPath();
        ctx.arc(W / 2 + bgPanX * 0.4, H * 0.46, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(250, 204, 21, 0.14)';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(W * 0.5 + bgPanX * 0.5, H * 0.36, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(
        effectiveRigId === 'match_cut_iris' ? 'MATCH-CUT WORLD B' : 'PORTAL INTERIOR WORLD B',
        W * 0.5 + bgPanX * 0.5,
        H * 0.2
      );
      ctx.textAlign = 'left';
    } else if (effectiveRigId === 'top_down_crane') {
      // Ancient Jar X-Ray -90deg Interior Cutaway: Hollow Bronze Chamber + Swinging Pendulum + 8 Radial Rods
      const cx = W / 2 + bgPanX * 0.55;
      const cy = H * 0.52 + bgPanY * 0.45;
      // Outer bronze shell cutaway rings
      ctx.strokeStyle = project.palette.primary;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(cx, cy, 108, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(24, 18, 28, 0.85)';
      ctx.beginPath();
      ctx.arc(cx, cy, 102, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `${project.palette.accent}55`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 72, 0, Math.PI * 2);
      ctx.stroke();

      // 8 radial mechanical lever rods + outer dragon nodes
      for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * Math.PI * 2 + effectiveU * 0.35;
        const rx = cx + Math.cos(ang) * 98;
        const ry = cy + Math.sin(ang) * 98;
        ctx.strokeStyle = k === 2 ? '#facc15' : 'rgba(217, 119, 6, 0.65)';
        ctx.lineWidth = k === 2 ? 3.5 : 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(rx, ry);
        ctx.stroke();

        ctx.fillStyle = k === 2 ? '#fef08a' : project.palette.accent;
        ctx.beginPath();
        ctx.arc(rx, ry, k === 2 ? 7 : 5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Live swinging central inverted pendulum weight
      const pendX = cx + Math.sin(animT * 3.8) * 34;
      const pendY = cy + Math.cos(animT * 2.1) * 14;
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(pendX, pendY);
      ctx.stroke();
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(pendX, pendY, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (effectiveRigId === 'stepped_map_tilt') {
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
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-120, 50);
      ctx.bezierCurveTo(-40, -60, 40, 60, 125, -45);
      ctx.stroke();
      ctx.restore();
    } else if (effectiveRigId === 'orbital_hero') {
      // Ancient Jar 360deg Crane Orbit Over Hero Dais + 8 Orbital Dragon Ring Nodes
      const craneLift = Math.sin(Math.PI * effectiveU); // 0 -> 1 -> 0 crane arc!
      const horizonY = H * (0.44 - craneLift * 0.22);

      // Palace courtyard floor with converging perspective grid
      ctx.fillStyle = 'rgba(180, 83, 9, 0.16)';
      ctx.fillRect(0, horizonY, W, H - horizonY);
      ctx.strokeStyle = `${project.palette.accent}35`;
      ctx.lineWidth = 1;
      for (let gx = -5; gx <= 5; gx++) {
        ctx.beginPath();
        ctx.moveTo(W / 2 + bgPanX * 0.45 + gx * 18, horizonY);
        ctx.lineTo(W / 2 + bgPanX * 1.4 + gx * 115, H);
        ctx.stroke();
      }

      // Orbiting palace colonnade pillars sweeping behind dais
      for (let b = -3; b <= 3; b++) {
        const bx = W / 2 + ((b * 96 + bgPanX * 0.7) % (W + 120));
        ctx.fillStyle = `${project.palette.primary}38`;
        ctx.fillRect(bx - 14, horizonY - 82, 28, 86);
      }

      // 3D circular marble dais & 8 golden dragon/toad orbit ring markers
      const daisX = W / 2;
      const daisY = H * (0.64 - craneLift * 0.08);
      const rx = 122;
      const ry = 28 + craneLift * 36; // opens up dramatically as camera cranes overhead!
      ctx.strokeStyle = '#facc1599';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(daisX, daisY, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();

      for (let n = 0; n < 8; n++) {
        const theta = (n / 8) * Math.PI * 2 + (st.yawDeg * Math.PI) / 180;
        const nx = daisX + Math.cos(theta) * rx;
        const ny = daisY + Math.sin(theta) * ry;
        const isFront = Math.sin(theta) > 0;
        ctx.fillStyle = isFront ? '#facc15' : '#b45309';
        ctx.beginPath();
        ctx.arc(nx, ny, isFront ? 7 : 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (effectiveRigId === 'isometric_glide') {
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
      // 3D Architectural Horizon + Deep Vanishing Perspective Lines
      const horizonY = H * (effectiveRigId === 'low_angle_push' ? 0.68 : 0.56) + bgPanY;
      ctx.fillStyle = 'rgba(217, 119, 6, 0.14)';
      ctx.fillRect(0, horizonY, W, H - horizonY);

      ctx.strokeStyle = `${project.palette.primary}45`;
      ctx.lineWidth = 1;
      for (let gx = -5; gx <= 5; gx++) {
        ctx.beginPath();
        ctx.moveTo(W / 2 + bgPanX * 0.4 + gx * 18, horizonY);
        ctx.lineTo(W / 2 + bgPanX * 1.45 + gx * 114, H);
        ctx.stroke();
      }

      // Background architectural silhouettes / palace roofs (Z=-6)
      ctx.fillStyle = `${project.palette.primary}2e`;
      for (let b = -2; b <= 3; b++) {
        const bx = bgPanX * 0.45 + b * 112 + 44;
        const bh = 95 + ((b + 4) % 3) * 28;
        ctx.fillRect(bx, horizonY - bh, 86, bh);
        ctx.strokeStyle = `${project.palette.accent}35`;
        ctx.strokeRect(bx, horizonY - bh, 86, bh);
      }

      // Underground tectonic magma fault crack on Dutch Tilt collapse shot!
      if (effectiveRigId === 'dutch_tilt') {
        ctx.strokeStyle = '#fb923c';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(W * 0.12, H * 0.78);
        ctx.lineTo(W * 0.34, H * 0.72);
        ctx.lineTo(W * 0.52, H * 0.85);
        ctx.lineTo(W * 0.74, H * 0.7);
        ctx.lineTo(W * 0.92, H * 0.82);
        ctx.stroke();
      }

      // 23% Warm-Gray Directional Ground Shadow Budget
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

    // ---- LAYER 2: Z=0 2D BILLBOARD CHARACTER / HERO OBJECT + REAL 3D CAST SHADOW ----
    if (effectiveRigId !== 'top_down_crane') {
      ctx.save();
      const charPanX = effectiveRigId === 'orbital_hero' ? 0 : -st.camX * 52;
      const charX = W * 0.5 + charPanX;
      const charY =
        effectiveRigId === 'orbital_hero'
          ? H * (0.64 - Math.sin(Math.PI * effectiveU) * 0.08)
          : H * 0.68 + st.camY * 14;
      const breath = st.isFrozenClock ? 1.0 : 1 + 0.02 * Math.sin(animT * 2.2);

      ctx.translate(charX, charY);
      ctx.scale(st.charScale, st.charScale);

      // Real 3D Cast Ground Shadow
      ctx.fillStyle = 'rgba(15, 12, 10, 0.52)';
      ctx.beginPath();
      ctx.ellipse(24, 26, 46, 13, 0.14, 0, Math.PI * 2);
      ctx.fill();

      if (effectiveRigId === 'bullet_time_orbit') {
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

      ctx.save();
      ctx.scale(1 / Math.sqrt(breath), breath);
      const isSide = Math.abs(st.yawDeg) >= 75;
      const is3Q = Math.abs(st.yawDeg) >= 45 && Math.abs(st.yawDeg) < 75;
      const torsoW = isSide ? 24 : is3Q ? 34 : 44;

      // Variable-width ink shadow outline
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

      // Head
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.ellipse(0, -76, isSide ? 18 : 22, 24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 23% directional face shadow wedge
      ctx.fillStyle = 'rgba(41, 37, 36, 0.26)';
      ctx.beginPath();
      ctx.arc(0, -76, 20, -Math.PI * 0.25, Math.PI * 0.55);
      ctx.fill();

      // Eyes (shift when >45deg sprite swaps)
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
    }

    // ---- LAYER 3: FOREGROUND DEPTH-GATE OCCLUDER (Ancient Jar Wooden Gate Bars / Porch Posts at Z=+1.8) ----
    if (
      effectiveRigId === 'foreground_wipe' ||
      effectiveRigId === 'rack_focus' ||
      effectiveRigId === 'parallax_truck'
    ) {
      ctx.save();
      if (st.fgBlurPx > 0.4) {
        ctx.filter = `blur(${Math.min(8, st.fgBlurPx)}px)`;
      }
      if (effectiveRigId === 'foreground_wipe') {
        // Multi-bar 3D wooden city-gate bars sweeping in front of moving hero (Ancient Jar 0:37-0:39!)
        for (let bar = -1; bar <= 2; bar++) {
          const barX = W * 0.25 + bar * 115 + st.fgOffsetX * (W * 0.28);
          ctx.fillStyle = '#181412';
          ctx.fillRect(barX - 14, 0, 28, H);
          ctx.fillStyle = 'rgba(250, 204, 21, 0.16)';
          ctx.fillRect(barX + 10, 0, 4, H);
        }
        // Top wooden gate beam
        ctx.fillStyle = '#14110f';
        ctx.fillRect(0, 0, W, 24);
      } else {
        const postX =
          effectiveRigId === 'rack_focus' ? W * 0.15 : W * 0.5 + st.fgOffsetX * (W * 0.42);
        ctx.fillStyle = '#1c1917';
        ctx.fillRect(postX - 26, 0, 52, H);
        ctx.fillStyle = 'rgba(250, 204, 21, 0.15)';
        ctx.fillRect(postX + 20, 0, 6, H);
      }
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

    // ---- LAYER 5: WINE-CUP REFLECTION / EYE-PUPIL CIRCULAR IRIS PORTAL ----
    if (effectiveRigId === 'portal_flythrough' || effectiveRigId === 'match_cut_iris') {
      const distFromCut = Math.abs(st.irisProgress - 0.5);
      if (distFromCut < 0.28) {
        const norm = distFromCut / 0.28;
        const holeR = Math.max(2, norm * Math.hypot(W, H) * 0.55);
        ctx.save();
        ctx.fillStyle = effectiveRigId === 'match_cut_iris' ? '#1c0d14' : '#03050a';
        ctx.beginPath();
        ctx.rect(0, 0, W, H);
        ctx.arc(W / 2, H * 0.46, holeR, 0, Math.PI * 2, true);
        ctx.fill('evenodd');
        ctx.strokeStyle = '#facc15cc';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(W / 2, H * 0.46, holeR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.restore();

    // ---- TOP HUD: Active Shot + Rig + Live Camera Telemetry ----
    ctx.fillStyle = 'rgba(9, 13, 22, 0.85)';
    ctx.fillRect(10, 10, W - 20, 26);
    ctx.fillStyle = '#facc15';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    const shotPrefix =
      stageMode === 'timeline' && timelinePlayback.shot
        ? `${timelinePlayback.shot.id} · `
        : `#${String(activeRig.index).padStart(2, '0')} `;
    ctx.fillText(
      `${shotPrefix}${activeRig.shortName.toUpperCase()} · FOV ${st.fov.toFixed(0)}° · PITCH ${st.pitchDeg.toFixed(0)}° · Z=${st.camZ.toFixed(1)}`,
      18,
      27
    );

    // ---- BOTTOM HUD: Script Caption (Timeline Mode) or Craft Lock Telemetry ----
    if (stageMode === 'timeline' && timelinePlayback.shot) {
      ctx.fillStyle = 'rgba(9, 13, 22, 0.88)';
      ctx.fillRect(10, H - 46, W - 20, 36);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '600 11px "Plus Jakarta Sans", system-ui, sans-serif';
      const line = timelinePlayback.shot.script.slice(0, 56);
      ctx.fillText(line + (timelinePlayback.shot.script.length > 56 ? '…' : ''), 18, H - 24);
    } else if (showCraftOverlay) {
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
  }, [
    rigState,
    activeRig,
    effectiveRigId,
    effectiveU,
    effectiveClock,
    project.palette,
    showCraftOverlay,
    steppedCadence,
    stageMode,
    timelinePlayback.shot,
  ]);

  const handleTriggerImpact = () => {
    const nowT = stageMode === 'timeline' ? timelineTimeRef.current : clockRef.current;
    setImpacts((prev) => [
      ...prev.filter((ev) => nowT - ev.t0 < 2.5),
      { t0: nowT, amount: 0.95, decay: 1.4 },
    ]);
  };

  const handleJumpToShot = (idx: number) => {
    const shot = project.shots[idx];
    if (!shot) return;
    const rigId = shot.rigId || inferRigIdFromCameraString(shot.camera, shot.transition);
    setSelectedShotIdx(idx);
    setSelectedRigId(rigId);
    setAttachShake(Boolean(shot.impactShake));
    setStageMode('timeline');
    timelineTimeRef.current = shot.start + 0.02;
    setTimelineTime(shot.start + 0.02);
  };

  const activeSnippet =
    codeTab === 'threejs'
      ? selectedLibraryRig.threejsSnippet
      : codeTab === 'opencv'
      ? selectedLibraryRig.opencvSnippet
      : selectedLibraryRig.ffmpegSnippet;

  const playheadPct = totalDuration > 0 ? Math.min(100, (timelineTime / totalDuration) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* UNIFIED ABOVE-THE-FOLD CINEMA THEATER: Live Stage + Visual Choreographed Timeline */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111726]">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <h1 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
              16-Rig Cinema Camera Lab
            </h1>
            <span
              data-testid="camera-duty-cycle"
              className={`font-mono text-xs font-bold tabular-nums ${
                duty.meetsViralTarget
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              Duty Cycle: {duty.dutyCyclePct}% (target ≥{VIRAL_DUTY_CYCLE_TARGET}%)
            </span>
            <span className="hidden font-mono text-xs text-slate-500 sm:inline dark:text-slate-400">
              · {RICKS_SHADOW_BUDGET_PCT}% Shadow Lock · &gt;45° Sprite Swap · {preset.shortName}
            </span>
          </div>

          <button
            type="button"
            onClick={onAutoChoreograph}
            disabled={project.shots.length === 0}
            title="Automatically upgrades flat or repetitive shots to >=75% active cinema camera motion and plays the full choreographed movie"
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-45 dark:bg-blue-500 dark:text-slate-950 dark:hover:bg-blue-400"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Auto-Choreograph Timeline (≥{VIRAL_DUTY_CYCLE_TARGET}%)</span>
          </button>
        </div>

        {/* Theater Body: Live Canvas (Left) + Visual Choreographed Timeline & Wire-to-Shot (Right) */}
        <div className="grid grid-cols-1 gap-5 p-5 lg:grid-cols-[440px_1fr]">
          {/* Left: Live Cinema Canvas + Playback Controls */}
          <div className="flex flex-col">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div
                role="group"
                aria-label="Live stage playback mode"
                className="inline-flex items-center rounded-lg bg-slate-100 p-0.5 dark:bg-slate-900"
              >
                <button
                  type="button"
                  aria-pressed={stageMode === 'timeline'}
                  disabled={project.shots.length === 0}
                  onClick={() => setStageMode('timeline')}
                  title="Play all timeline shots back-to-back with their assigned camera rigs"
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors ${
                    stageMode === 'timeline'
                      ? 'bg-white text-blue-700 shadow-xs dark:bg-slate-800 dark:text-blue-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  <Film className="h-3 w-3" aria-hidden="true" />
                  <span>Full Timeline Movie</span>
                </button>
                <button
                  type="button"
                  aria-pressed={stageMode === 'single'}
                  onClick={() => setStageMode('single')}
                  title="Loop a single selected camera rig continuously"
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors ${
                    stageMode === 'single'
                      ? 'bg-white text-blue-700 shadow-xs dark:bg-slate-800 dark:text-blue-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  <Layers className="h-3 w-3" aria-hidden="true" />
                  <span>Single Rig</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowCraftOverlay((v) => !v)}
                aria-pressed={showCraftOverlay}
                title="Show or hide sprite-angle swap and 23% shadow budget telemetry on canvas"
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                {showCraftOverlay ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                <span>Craft HUD</span>
              </button>
            </div>

            <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-slate-100 p-2 dark:border-slate-800 dark:bg-[#090d16]">
              <canvas
                ref={canvasRef}
                data-testid="camera-lab-canvas"
                data-rig={effectiveRigId}
                data-stage-mode={stageMode}
                data-duty-cycle={duty.dutyCyclePct}
                width={440}
                height={300}
                className="block h-auto w-full rounded-lg bg-[#0b1120]"
              />
            </div>

            {/* Playback + Scrubber + Impact Shake */}
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                aria-label={playing ? 'Pause preview' : 'Play preview'}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 dark:bg-blue-500 dark:text-slate-950"
              >
                {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{playing ? 'Pause' : 'Play'}</span>
              </button>

              <input
                type="range"
                aria-label={
                  stageMode === 'timeline'
                    ? 'Full timeline movie scrubber'
                    : 'Single rig progress scrubber'
                }
                min={0}
                max={1000}
                value={
                  stageMode === 'timeline'
                    ? Math.round((timelineTime / totalDuration) * 1000)
                    : Math.round(u * 1000)
                }
                onChange={(e) => {
                  const frac = Number(e.target.value) / 1000;
                  if (stageMode === 'timeline') {
                    const nextT = frac * totalDuration;
                    timelineTimeRef.current = nextT;
                    setTimelineTime(nextT);
                  } else {
                    uRef.current = frac;
                    setU(frac);
                  }
                }}
                className="h-1.5 flex-1 cursor-pointer accent-blue-600"
              />

              <button
                type="button"
                onClick={handleTriggerImpact}
                title="Trigger a damped Trauma-Squared earthquake/impact camera shake right now"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-400/70 bg-amber-50 px-2.5 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100 dark:border-amber-600/60 dark:bg-amber-950/40 dark:text-amber-300"
              >
                <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Impact Shake</span>
              </button>
            </div>

            {/* Real-Time Telemetry Strip */}
            <div className="mt-2.5 grid grid-cols-3 divide-x divide-slate-200 rounded-lg border border-slate-200 bg-slate-50 font-mono text-[11px] tabular-nums dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/60">
              <div className="px-2.5 py-2">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">BG / Char Scale</div>
                <div className="font-bold text-slate-900 dark:text-slate-100">
                  {rigState.bgScale.toFixed(2)}× / {rigState.charScale.toFixed(2)}×
                </div>
              </div>
              <div className="px-2.5 py-2">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Yaw / Pitch</div>
                <div className="font-bold text-slate-900 dark:text-slate-100">
                  {rigState.yawDeg.toFixed(0)}° / {rigState.pitchDeg.toFixed(0)}°
                </div>
              </div>
              <div className="px-2.5 py-2">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">DOF / Blur</div>
                <div className="font-bold text-slate-900 dark:text-slate-100">
                  {rigState.motionBlurPx > 0
                    ? `${rigState.motionBlurPx}px whip`
                    : `${rigState.bgBlurPx.toFixed(0)}/${rigState.fgBlurPx.toFixed(0)}px`}
                </div>
              </div>
            </div>
          </div>

          {/* Right: Visual Choreographed Shot Timeline + Before/After Diff + Assign Rig to Shot */}
          <div data-testid="choreographed-timeline-strip" className="flex min-w-0 flex-col justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Visual Choreographed Shot Timeline ({project.shots.length} Shots ·{' '}
                    {totalDuration.toFixed(1)}s)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Click any shot block below to jump the live stage straight to that camera rig.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-xs bg-blue-500" /> Spatial 3D
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" /> Kinetic
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" /> Lens/DOF
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-xs bg-purple-500" /> Portal
                  </span>
                </div>
              </div>

              {/* Before -> After Diff Banner */}
              {lastChoreographDiff && (
                <div
                  data-testid="choreograph-diff-banner"
                  className="mt-3 rounded-xl border border-emerald-300/80 bg-emerald-50/70 p-3 dark:border-emerald-700/60 dark:bg-emerald-950/30"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-emerald-950 dark:text-emerald-200">
                      Auto-Choreograph Applied: Duty Cycle{' '}
                      <span className="font-mono tabular-nums">
                        {lastChoreographDiff.beforeDutyPct}% → {lastChoreographDiff.afterDutyPct}%
                      </span>{' '}
                      ({lastChoreographDiff.changedCount}/{lastChoreographDiff.totalShots} shots
                      updated)
                    </div>
                    <button
                      type="button"
                      onClick={onDismissDiff}
                      aria-label="Dismiss choreography diff"
                      className="rounded p-0.5 text-emerald-800 hover:bg-emerald-200/60 dark:text-emerald-300 dark:hover:bg-emerald-900"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {lastChoreographDiff.changes.map((ch, idx) => (
                      <button
                        key={`${ch.id}-${idx}`}
                        type="button"
                        onClick={() => handleJumpToShot(idx)}
                        className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200/80 bg-white px-2.5 py-1 text-left text-[11px] transition-colors hover:border-blue-500 dark:border-emerald-800/70 dark:bg-[#0c111d]"
                      >
                        <span className="min-w-0 truncate">
                          <strong className="font-mono text-slate-900 dark:text-slate-100">
                            {ch.id}
                          </strong>{' '}
                          {ch.changed ? (
                            <>
                              <span className="text-slate-400 line-through">
                                {ch.fromCamera.split('(')[0].trim()}
                              </span>{' '}
                              <ArrowRight className="inline h-2.5 w-2.5 text-emerald-600" />{' '}
                              <strong className="text-blue-700 dark:text-blue-300">
                                {ch.toRigShortName}
                              </strong>
                            </>
                          ) : (
                            <span className="text-slate-600 dark:text-slate-300">
                              Kept <strong className="text-blue-700 dark:text-blue-300">{ch.toRigShortName}</strong>
                            </span>
                          )}
                        </span>
                        {ch.addedShake && (
                          <Zap
                            className="h-3 w-3 shrink-0 text-amber-500"
                            aria-label="Impact shake added"
                          />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Interactive Shot Grid + Playhead Progress Bar */}
              {project.shots.length > 0 && (
                <div className="mt-3">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {project.shots.map((shot, idx) => {
                      const rigId =
                        shot.rigId || inferRigIdFromCameraString(shot.camera, shot.transition);
                      const rig = getCameraRigById(rigId);
                      const dur = Math.max(0.2, shot.end - shot.start);
                      const isActive =
                        stageMode === 'timeline'
                          ? timelinePlayback.shotIndex === idx
                          : safeShotIdx === idx;
                      const hasShake =
                        Boolean(shot.impactShake) ||
                        rigId === 'dutch_tilt' ||
                        rigId === 'crash_zoom';

                      return (
                        <button
                          key={`${shot.id}-${idx}`}
                          type="button"
                          data-testid={`timeline-shot-${shot.id}`}
                          onClick={() => handleJumpToShot(idx)}
                          title={`${shot.id} (${shot.start}s–${shot.end}s): ${rig.name} — Click to preview this shot`}
                          className={`flex flex-col items-start rounded-lg border px-2.5 py-2 text-left transition-all ${getCategoryStyle(
                            rig.category,
                            isActive
                          )}`}
                        >
                          <div className="flex w-full items-center justify-between gap-1 font-mono text-[10px] font-bold">
                            <span>{shot.id}</span>
                            <span className="inline-flex items-center gap-0.5 tabular-nums opacity-85">
                              {hasShake && <Zap className="h-3 w-3" aria-hidden="true" />}
                              {dur.toFixed(1)}s
                            </span>
                          </div>
                          <div className="mt-0.5 w-full truncate text-xs font-extrabold">
                            {rig.shortName}
                          </div>
                          <div className="mt-0.5 w-full truncate text-[10px] opacity-80">
                            {shot.script}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Linear Playhead Progress Bar */}
                  <div className="mt-3 flex items-center gap-3">
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                      {timelineTime.toFixed(1)}s
                    </span>
                    <div
                      className="relative h-2 flex-1 cursor-pointer overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const pct = Math.max(
                          0,
                          Math.min(1, (e.clientX - rect.left) / rect.width)
                        );
                        const nextT = pct * totalDuration;
                        setStageMode('timeline');
                        timelineTimeRef.current = nextT;
                        setTimelineTime(nextT);
                      }}
                    >
                      <div
                        className="h-full bg-blue-600 transition-[width] duration-75 dark:bg-blue-400"
                        style={{ width: `${playheadPct}%` }}
                      />
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      {totalDuration.toFixed(1)}s
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Compact Assign Rig + 12fps Stop-Motion Control Bar */}
            {project.shots.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#0c111d]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    Wire Rig to Shot
                  </span>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400">
                    <input
                      type="checkbox"
                      checked={steppedCadence}
                      onChange={(e) => setSteppedCadence(e.target.checked)}
                      className="h-3.5 w-3.5 rounded accent-blue-600"
                    />
                    <span>12fps Stop-Motion Cutouts</span>
                  </label>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Target timeline shot"
                    value={safeShotIdx}
                    onChange={(e) => setSelectedShotIdx(Number(e.target.value))}
                    className="h-9 min-w-[190px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    {project.shots.map((s, idx) => (
                      <option key={`${s.id}-${idx}`} value={idx}>
                        {s.id} ({s.start}s–{s.end}s) · {s.camera.split('(')[0].trim()}
                      </option>
                    ))}
                  </select>

                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={attachShake}
                      onChange={(e) => setAttachShake(e.target.checked)}
                      className="h-3.5 w-3.5 rounded accent-blue-600"
                    />
                    <span>+ Shake</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => onApplyRigToShot(safeShotIdx, selectedRigId, attachShake)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-bold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      Apply &ldquo;{selectedLibraryRig.shortName}&rdquo; → {selectedShot?.id}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* BELOW THEATER: 16-Rig Library + 5 Anti-Flat-Slideshow Rules & Code Recipe */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111726]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3.5 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              16 Reusable Cinema Camera Movements (Click Any Rig to Audition)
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
              const selected = rig.id === effectiveRigId;
              return (
                <button
                  key={rig.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    setStageMode('single');
                    setSelectedRigId(rig.id);
                    uRef.current = 0.08;
                    setU(0.08);
                  }}
                  title={`Audition ${rig.name} on the live stage`}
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

        <div className="space-y-6">
          {/* 5 Anti-Flat-Slideshow Cinema Standards Reference */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111726]">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              5 Anti-Flat-Slideshow Cinema Rules (Ancient Jar Standard)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Baked into Three.js exports, Python v4.3 engines, and Master Prompts. Click any rule
              to preview its rig live.
            </p>
            <div className="mt-3 space-y-2">
              {ANCIENT_JAR_CINEMA_RULES.map((rule, i) => (
                <button
                  key={rule.id}
                  type="button"
                  onClick={() => {
                    setStageMode('single');
                    setSelectedRigId(rule.rigIds[0]);
                    uRef.current = 0.08;
                    setU(0.08);
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-left transition-colors hover:border-blue-500 dark:border-slate-800 dark:bg-slate-900/50"
                >
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    <span className="mr-1.5 font-mono text-blue-600 dark:text-blue-400">
                      0{i + 1}.
                    </span>
                    {rule.title}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                    {rule.cinemaFix}
                  </p>
                </button>
              ))}
            </div>
          </section>

          {/* Deterministic Code Recipe Inspector */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111726]">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Deterministic <code className="font-mono">seek(t)</code> Engine Recipe ·{' '}
              {selectedLibraryRig.shortName}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {selectedLibraryRig.description}
            </p>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div
                role="tablist"
                aria-label="Camera code engine"
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900"
              >
                {(
                  [
                    { id: 'threejs', label: 'Three.js' },
                    { id: 'opencv', label: 'OpenCV' },
                    { id: 'ffmpeg', label: 'FFmpeg' },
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
                  onCopyText(
                    activeSnippet,
                    `Copied ${selectedLibraryRig.shortName} (${codeTab}) recipe`
                  )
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
      </div>
    </div>
  );
}
