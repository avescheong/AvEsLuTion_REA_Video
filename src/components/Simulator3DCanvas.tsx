import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, EyeOff, Pause, Play } from 'lucide-react';
import { CAMERA_MOVES, StoryConfig, StudioProject } from '../types/studio';
import { getActivePreset, getActiveProductionMode } from '../lib/forensics';
import { computeStoryMetrics } from '../lib/pack';

interface Simulator3DCanvasProps {
  project: StudioProject;
  story: StoryConfig;
}

function project3D(
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  fov: number
): [number, number] {
  const scale = fov / Math.max(0.4, z);
  return [w / 2 + x * scale, h / 2 - y * scale];
}

export function Simulator3DCanvas({ project, story }: Simulator3DCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [playing, setPlaying] = useState(true);
  const [showSafeZones, setShowSafeZones] = useState(false);
  const [simTime, setSimTime] = useState(0);
  const timeRef = useRef(0);
  const lastTsRef = useRef(0);

  const metrics = computeStoryMetrics(project, story);
  const preset = getActivePreset(project.stylePreset, project.detectedStyleKey);
  const prodMode = getActiveProductionMode(project.productionMode, project.detectedProductionMode);
  const is25D = prodMode === 'parallax_25d' || preset.key === 'zelva';
  const dur = Math.max(5, Math.min(Number(story.duration) || 60, 180));
  const shotDur = dur / Math.max(1, metrics.targetShots);

  // Determine canvas dimensions by aspect ratio
  const dims =
    metrics.aspect === '16:9'
      ? { w: 400, h: 225 }
      : metrics.aspect === '1:1'
      ? { w: 290, h: 290 }
      : { w: 220, h: 390 };

  // Actual camera vocabulary from analyzed shots (fixes hardcoded camera bug!)
  const cameraVocab =
    project.shots.length > 0
      ? project.shots.map((s) => s.camera)
      : [...CAMERA_MOVES];

  // Animation loop — runs ONLY while playing (zero idle CPU waste)
  useEffect(() => {
    if (!playing) {
      lastTsRef.current = 0;
      return;
    }
    let rafId = 0;
    let uiSyncAccum = 0;

    const tick = (ts: number) => {
      if (!lastTsRef.current) lastTsRef.current = ts;
      const dt = Math.min(0.08, (ts - lastTsRef.current) / 1000);
      lastTsRef.current = ts;
      timeRef.current = (timeRef.current + dt) % dur;

      // Throttle React state sync to ~15Hz while drawing canvas smoothly
      uiSyncAccum += dt;
      if (uiSyncAccum >= 0.065) {
        uiSyncAccum = 0;
        setSimTime(timeRef.current);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, dur]);

  // Keep time clamped if duration changes
  useEffect(() => {
    if (timeRef.current >= dur) {
      timeRef.current = 0;
      setSimTime(0);
    }
  }, [dur]);

  // Draw current frame reflecting actual archetype, palette, camera move, and continuity bridge
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const W = dims.w;
    const H = dims.h;
    const t = simTime;
    const shotIdx = Math.min(metrics.targetShots - 1, Math.floor(t / Math.max(0.1, shotDur)));
    const localP = (t % Math.max(0.1, shotDur)) / Math.max(0.1, shotDur);
    const camName = cameraVocab[shotIdx % cameraVocab.length];
    const styleKey = preset.key;

    // 1. Style-archetype background & atmosphere
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    if (styleKey === 'roblox') {
      grad.addColorStop(0, '#38bdf8');
      grad.addColorStop(0.55, project.palette.primary);
      grad.addColorStop(1, project.palette.bg);
    } else if (styleKey === 'vox') {
      grad.addColorStop(0, '#1e293b');
      grad.addColorStop(1, project.palette.bg);
    } else if (styleKey === 'fern') {
      grad.addColorStop(0, '#030712');
      grad.addColorStop(1, project.palette.bg);
    } else {
      grad.addColorStop(0, project.palette.bg);
      grad.addColorStop(1, '#05070c');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Fern volumetric light shaft
    if (styleKey === 'fern') {
      ctx.save();
      const shaft = ctx.createLinearGradient(W * 0.2, 0, W * 0.65, H * 0.8);
      shaft.addColorStop(0, `${project.palette.accent}35`);
      shaft.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = shaft;
      ctx.beginPath();
      ctx.moveTo(W * 0.15, 0);
      ctx.lineTo(W * 0.52, 0);
      ctx.lineTo(W * 0.85, H);
      ctx.lineTo(W * 0.35, H);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 2. Camera motion math driven by actual analyzed shot camera
    let camZ = 4.7;
    let camX = 0;
    let rotY = t * 0.85;
    let rotX = 0.26;
    const fov = Math.min(W, H) * 1.12;

    if (camName.includes('Dolly-In')) camZ = 5.5 - localP * 1.65;
    else if (camName.includes('Dolly-Out')) camZ = 3.6 + localP * 1.8;
    else if (camName.includes('Truck Right')) camX = -0.95 + localP * 1.9;
    else if (camName.includes('Truck Left')) camX = 0.95 - localP * 1.9;
    else if (camName.includes('Orbit')) rotY = shotIdx * 0.9 + localP * 1.9;
    else if (camName.includes('Tilt')) rotX = 0.45 - localP * 0.35;
    else if (camName.includes('Crash Zoom')) camZ = localP < 0.25 ? 5.9 - localP * 9.2 : 3.6;
    else if (camName.includes('Whip')) camX = Math.sin(localP * Math.PI) * 2.1;
    else if (camName.includes('Handheld')) {
      camX = Math.sin(t * 6.5) * 0.08;
      rotX = 0.26 + Math.cos(t * 4.8) * 0.04;
    }

    if (is25D) {
      // 2.5D Z-Depth Parallax Cutout Stage (BG Z=-6, Prop Z=-2, Breathing Character Z=0, FG Z=+1.5)
      const pan = Math.sin(t * 0.9) * 18 - camX * 14;
      const dollyZoom = 1 + (5.0 - camZ) * 0.08;

      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.scale(dollyZoom, dollyZoom);
      ctx.translate(-W / 2, -H / 2);

      // Layer 1 (Z=-6): Empty background set moving slowly (0.35x parallax)
      const bgShift = pan * 0.35;
      ctx.fillStyle = `${project.palette.primary}22`;
      for (let col = -1; col <= 3; col++) {
        ctx.fillRect(bgShift + col * (W * 0.34), H * 0.14, W * 0.18, H * 0.62);
      }
      // Editorial light shaft
      const shaft = ctx.createLinearGradient(W * 0.1 + bgShift, 0, W * 0.7 + bgShift, H * 0.85);
      shaft.addColorStop(0, `${project.palette.accent}35`);
      shaft.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = shaft;
      ctx.beginPath();
      ctx.moveTo(W * 0.15 + bgShift, 0);
      ctx.lineTo(W * 0.52 + bgShift, 0);
      ctx.lineTo(W * 0.86 + bgShift, H);
      ctx.lineTo(W * 0.38 + bgShift, H);
      ctx.closePath();
      ctx.fill();

      // Layer 2 (Z=-2): Literal prop anchor card (0.75x parallax)
      const propX = W * 0.72 + pan * 0.75;
      const propY = H * 0.56 + Math.sin(t * 2.8) * 3;
      ctx.save();
      ctx.translate(propX, propY);
      ctx.rotate(-0.08 + Math.sin(t * 1.9) * 0.03);
      ctx.fillStyle = project.palette.accent;
      ctx.strokeStyle = '#090b10';
      ctx.lineWidth = 2.6;
      ctx.fillRect(-24, -18, 48, 36);
      ctx.strokeRect(-24, -18, 48, 36);
      ctx.fillStyle = '#090b10';
      ctx.font = '800 9px "JetBrains Mono", monospace';
      ctx.fillText('PROP', -14, 3);
      ctx.restore();

      // Layer 3 (Z=0): Hand-inked caricature cutout with breathing + subtle weight sway (1.0x parallax)
      const charX = W * 0.44 + pan;
      const charY = H * 0.68;
      const breath = 1 + 0.022 * Math.sin(t * 2.2);
      const sway = Math.sin(t * 1.4) * 0.04;
      ctx.save();
      ctx.translate(charX, charY);
      ctx.rotate(sway);
      ctx.scale(1 / Math.sqrt(breath), breath);
      // Shoulders / coat silhouette
      ctx.fillStyle = project.palette.primary;
      ctx.strokeStyle = '#05070c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-28, -56, 56, 62, 12);
      ctx.fill();
      ctx.stroke();
      // Expressive caricature head (1:3.5 proportion)
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.ellipse(0, -78, 22, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Ink brow & cross-hatch shadow detail
      ctx.fillStyle = '#090b10';
      ctx.fillRect(-13, -84, 9, 3);
      ctx.fillRect(4, -85, 9, 3);
      ctx.beginPath();
      ctx.arc(-8, -77, 2.5, 0, Math.PI * 2);
      ctx.arc(8, -77, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Layer 4 (Z=+1.5): Foreground parallax occluder (1.55x parallax)
      const fgX = -12 + pan * 1.55;
      ctx.fillStyle = 'rgba(5, 7, 12, 0.72)';
      ctx.fillRect(fgX, H * 0.25, W * 0.14, H * 0.75);
      ctx.restore();
    } else {
      // 3. Perspective 3D ground grid
      ctx.strokeStyle = `${project.palette.primary}55`;
      ctx.lineWidth = 1;
      for (let gx = -4; gx <= 4; gx++) {
        const a = project3D(gx - camX, -1.25, 2.0, W, H, fov);
        const b = project3D(gx - camX, -1.25, 11.0, W, H, fov);
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
      }
      for (let gz = 2.5; gz <= 10.5; gz += 1.2) {
        const a = project3D(-4 - camX, -1.25, gz, W, H, fov);
        const b = project3D(4 - camX, -1.25, gz, W, H, fov);
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
      }

      // 4. 3D hero geometry (adapted to active Style Archetype)
      const rawVerts: Array<[number, number, number]> = [
        [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
        [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
      ];
      const scaleY = styleKey === 'vox' ? 1.15 : styleKey === 'roblox' ? 1.25 : 0.85;
      const scaleX = styleKey === 'vox' ? 1.2 : 0.85;
      const scaleZ = styleKey === 'vox' ? 0.14 : 0.85;

      const verts = rawVerts.map(([vx, vy, vz]) => {
        const x = vx * scaleX;
        const y = vy * scaleY;
        const z = vz * scaleZ;
        const cy = Math.cos(rotY);
        const sy = Math.sin(rotY);
        const x1 = x * cy - z * sy;
        const z1 = x * sy + z * cy;
        const cx = Math.cos(rotX);
        const sx = Math.sin(rotX);
        const y2 = y * cx - z1 * sx;
        const z2 = y * sx + z1 * cx;
        return { x: x1 - camX, y: y2 + Math.sin(t * 2.4) * 0.11, z: z2 + camZ };
      });

      const faces = [
        { idx: [0, 1, 2, 3], col: project.palette.primary },
        { idx: [4, 5, 6, 7], col: project.palette.accent },
        { idx: [0, 1, 5, 4], col: project.palette.primary },
        { idx: [2, 3, 7, 6], col: project.palette.accent },
        { idx: [1, 2, 6, 5], col: project.palette.accent },
        { idx: [0, 3, 7, 4], col: project.palette.primary },
      ]
        .map((f) => ({
          ...f,
          depth: f.idx.reduce((acc, k) => acc + verts[k].z, 0) / 4,
        }))
        .sort((a, b) => b.depth - a.depth);

      faces.forEach((f, fi) => {
        const pts = f.idx.map((k) => project3D(verts[k].x, verts[k].y, verts[k].z, W, H, fov));
        ctx.beginPath();
        pts.forEach((pt, pi) => (pi === 0 ? ctx.moveTo(pt[0], pt[1]) : ctx.lineTo(pt[0], pt[1])));
        ctx.closePath();
        ctx.fillStyle = f.col;
        ctx.globalAlpha = 0.72 + fi / 18;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = styleKey === 'pixel' ? '#38bdf8' : 'rgba(255,255,255,0.45)';
        ctx.lineWidth = styleKey === 'pixel' ? 1.8 : 1.1;
        ctx.stroke();
      });

      // Rick Clips 2D stickman billboard overlay in 3D space
      if (styleKey === 'rick' || prodMode === 'hybrid_3d_2d') {
        const [sx, sy] = project3D(-1.35 - camX * 0.5, -0.35, camZ - 0.6, W, H, fov);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(sx, sy - 26, 9, 0, Math.PI * 2);
        ctx.moveTo(sx, sy - 17);
        ctx.lineTo(sx, sy + 6);
        ctx.moveTo(sx - 12, sy - 8);
        ctx.lineTo(sx + 14, sy - 12 + Math.sin(t * 5) * 4);
        ctx.moveTo(sx, sy + 6);
        ctx.lineTo(sx - 9, sy + 24);
        ctx.moveTo(sx, sy + 6);
        ctx.lineTo(sx + 9, sy + 24);
        ctx.stroke();
      }

      // Engineered Within pixelation / scanline overlay
      if (styleKey === 'pixel') {
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        for (let py = 0; py < H; py += 4) {
          ctx.fillRect(0, py, W, 1);
        }
      }
    }

    // 5. Continuity bridge effect at shot boundaries
    const bridgeProgress =
      localP < 0.14 ? 1 - localP / 0.14 : localP > 0.88 ? (localP - 0.88) / 0.12 : 0;
    if (bridgeProgress > 0) {
      ctx.save();
      ctx.globalAlpha = bridgeProgress * 0.3;
      if (story.continuity === 'whip_portal') {
        ctx.fillStyle = project.palette.accent;
        for (let b = 0; b < 5; b++) {
          ctx.fillRect(0, (H / 5) * b + bridgeProgress * 16, W, 5);
        }
      } else if (story.continuity === 'orbital_eyetrace') {
        ctx.strokeStyle = project.palette.accent;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(W / 2, H / 2, Math.min(W, H) * 0.28, t, t + Math.PI * 1.1);
        ctx.stroke();
      } else {
        ctx.strokeStyle = project.palette.accent;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(W / 2, H / 2, Math.max(W, H) * (0.14 + bridgeProgress * 0.4), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 6. Top shot & archetype badge
    ctx.fillStyle = 'rgba(11, 17, 32, 0.78)';
    ctx.fillRect(8, 8, W - 16, 22);
    ctx.fillStyle = is25D ? '#facc15' : '#93c5fd';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillText(
      `S${String(shotIdx + 1).padStart(2, '0')}/${metrics.targetShots} · ${is25D ? '2.5D Parallax' : preset.shortName}`,
      14,
      23
    );

    // 7. Live caption overlay wrapped by measured pixel width (never clips canvas edges)
    const rawCaption =
      shotIdx === 0 && story.hook.trim()
        ? story.hook.trim()
        : story.topic.trim() || 'Enter a Story Topic';
    const capSize = Math.max(12, Math.round(W * 0.062));
    ctx.textAlign = 'center';
    ctx.font = `800 ${capSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#000000';
    ctx.fillStyle = styleKey === 'rick' || is25D ? '#facc15' : project.palette.text;

    const maxLineW = W - 26;
    const words = rawCaption.split(/\s+/);
    const lines: string[] = [];
    let currentLine = '';
    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxLineW || !currentLine) {
        currentLine = candidate;
      } else {
        lines.push(currentLine);
        currentLine = word;
        if (lines.length === 2) break;
      }
    }
    if (currentLine && lines.length < 3) lines.push(currentLine);
    const visibleLines = lines.slice(0, 2);
    const capY = H * 0.76;
    visibleLines.forEach((line, li) => {
      const yPos = capY + li * Math.round(capSize * 1.28);
      ctx.strokeText(line, W / 2, yPos);
      ctx.fillText(line, W / 2, yPos);
    });
    ctx.textAlign = 'left';

    // 8. Optional Shorts / Reels / TikTok UI Safe-Zone overlay
    if (showSafeZones) {
      ctx.save();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.2)';
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.8)';
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1;
      // Top safe zone
      ctx.fillRect(0, 0, W, H * 0.12);
      // Right social buttons rail (9:16)
      if (metrics.aspect === '9:16') {
        ctx.fillRect(W * 0.82, H * 0.42, W * 0.18, H * 0.4);
      }
      // Bottom caption/description danger zone
      ctx.fillRect(0, H * 0.84, W, H * 0.16);
      ctx.strokeRect(8, H * 0.12, metrics.aspect === '9:16' ? W * 0.82 - 12 : W - 16, H * 0.72);
      ctx.fillStyle = '#fecaca';
      ctx.font = '600 9px "JetBrains Mono", monospace';
      ctx.fillText('SAFE ZONE', 14, H * 0.12 + 12);
      ctx.restore();
    }
  }, [simTime, dims.w, dims.h, project, story, preset, metrics.targetShots, metrics.aspect, shotDur, cameraVocab, showSafeZones]);

  const currentShotIdx = Math.min(metrics.targetShots - 1, Math.floor(simTime / Math.max(0.1, shotDur)));
  const currentCam = cameraVocab[currentShotIdx % cameraVocab.length];

  const stepShot = (delta: number) => {
    const nextIdx = (currentShotIdx + delta + metrics.targetShots) % metrics.targetShots;
    const nextT = Number((nextIdx * shotDur + 0.05).toFixed(2));
    timeRef.current = nextT;
    setSimTime(nextT);
  };

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
          Live 3D Style-DNA Preview
        </span>
        <button
          type="button"
          onClick={() => setShowSafeZones((v) => !v)}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
            showSafeZones
              ? 'border-red-400/60 bg-red-500/10 text-red-600 dark:text-red-400'
              : 'border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
          }`}
          aria-pressed={showSafeZones}
        >
          {showSafeZones ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
          <span>Safe Zones</span>
        </button>
      </div>

      <div className="flex min-h-[300px] items-center justify-center rounded-xl border border-slate-200 bg-slate-100 p-3 dark:border-slate-800 dark:bg-[#090d16]">
        <canvas
          ref={canvasRef}
          data-testid="sim3d-canvas"
          data-style={preset.key}
          data-mode={prodMode}
          data-aspect={metrics.aspect}
          width={dims.w}
          height={dims.h}
          className="block max-h-[370px] max-w-full rounded-lg bg-[#0b1120] shadow-lg"
        />
      </div>

      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setPlaying((p) => !p)}
          aria-label={playing ? 'Pause 3D preview' : 'Play 3D preview'}
          className="inline-flex h-8 items-center gap-1 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-blue-700 dark:bg-blue-500 dark:text-slate-950"
        >
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          <span>{playing ? 'Pause' : 'Play'}</span>
        </button>

        <button
          type="button"
          onClick={() => stepShot(-1)}
          aria-label="Previous shot"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <input
          type="range"
          aria-label="3D preview timeline scrubber"
          min={0}
          max={1000}
          value={Math.round((simTime / Math.max(1, dur)) * 1000)}
          onChange={(e) => {
            const nextT = (Number(e.target.value) / 1000) * dur;
            timeRef.current = nextT;
            setSimTime(nextT);
          }}
          className="h-1.5 flex-1 cursor-pointer accent-blue-600"
        />

        <button
          type="button"
          onClick={() => stepShot(1)}
          aria-label="Next shot"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-2 flex items-center justify-between font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
        <span>
          t = {simTime.toFixed(2)}s / {dur}s · {metrics.aspect}
        </span>
        <span className="truncate pl-2">
          S{String(currentShotIdx + 1).padStart(2, '0')} · {currentCam.split('(')[0].trim()}
        </span>
      </div>
    </div>
  );
}
