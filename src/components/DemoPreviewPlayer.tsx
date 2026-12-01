import React, { useEffect, useRef } from 'react';
import { Pause, Play } from 'lucide-react';
import { PaletteColors, ShotItem } from '../types/studio';

interface DemoPreviewPlayerProps {
  videoUrl: string | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  shots: ShotItem[];
  palette: PaletteColors;
  duration: number;
  currentTime: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onTimeChange: (t: number) => void;
  onVideoLoadedMetadata?: () => void;
}

export function DemoPreviewPlayer({
  videoUrl,
  videoRef,
  shots,
  palette,
  duration,
  currentTime,
  isPlaying,
  onTogglePlay,
  onTimeChange,
  onVideoLoadedMetadata,
}: DemoPreviewPlayerProps) {
  const demoCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Sync play/pause for real uploaded video
  useEffect(() => {
    const vid = videoRef.current;
    if (!videoUrl || !vid) return;
    if (isPlaying) {
      vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  }, [videoUrl, isPlaying, videoRef]);

  // Draw crisp animated reference demo stage when no local video is uploaded
  useEffect(() => {
    if (videoUrl) return;
    const c = demoCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const W = c.width;
    const H = c.height;
    const shotIdx = Math.max(
      0,
      shots.findIndex((s) => currentTime >= s.start && currentTime < s.end)
    );
    const shot = shots[shotIdx] || shots[shots.length - 1];
    const localP = shot
      ? Math.min(1, Math.max(0, (currentTime - shot.start) / Math.max(0.05, shot.end - shot.start)))
      : 0;

    // Background studio gradient
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, palette.bg);
    grad.addColorStop(1, '#050811');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Perspective floor grid
    const driftX = (localP - 0.5) * 40;
    ctx.strokeStyle = `${palette.accent}38`;
    ctx.lineWidth = 1;
    for (let x = -4; x <= 4; x++) {
      ctx.beginPath();
      ctx.moveTo(W / 2 + x * 44 - driftX * 0.3, H * 0.62);
      ctx.lineTo(W / 2 + x * 115 - driftX, H);
      ctx.stroke();
    }
    for (let row = 0; row < 6; row++) {
      const y = H * 0.62 + Math.pow(row / 5, 1.5) * (H * 0.38);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Animated 3D-feel hero object per shot
    const cx = W / 2 + Math.sin(currentTime * 1.4) * 16;
    const cy = H * 0.42 + Math.cos(currentTime * 2.1) * 7;
    const scale =
      shot?.camera.includes('Dolly-In') || shot?.camera.includes('Crash')
        ? 0.85 + localP * 0.35
        : shot?.camera.includes('Dolly-Out')
        ? 1.2 - localP * 0.3
        : 1.0;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    // Soft rim glow
    const glow = ctx.createRadialGradient(0, 0, 10, 0, 0, 92);
    glow.addColorStop(0, `${palette.accent}55`);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 92, 0, Math.PI * 2);
    ctx.fill();

    // Rotating beveled hero cube / sphere / cards by shot index
    const rot = currentTime * 1.1;
    ctx.rotate(Math.sin(rot) * 0.25);
    if (shotIdx % 3 === 0) {
      ctx.fillStyle = palette.primary;
      ctx.fillRect(-38, -38, 76, 76);
      ctx.fillStyle = palette.accent;
      ctx.fillRect(-38, -38, 76, 20);
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 2;
      ctx.strokeRect(-38, -38, 76, 76);
    } else if (shotIdx % 3 === 1) {
      for (let k = -1; k <= 1; k++) {
        ctx.fillStyle = k === 0 ? palette.accent : palette.primary;
        ctx.fillRect(-26 + k * 34, -26 + Math.abs(k) * 8, 52, 64);
        ctx.strokeStyle = 'rgba(255,255,255,0.4)';
        ctx.strokeRect(-26 + k * 34, -26 + Math.abs(k) * 8, 52, 64);
      }
    } else {
      ctx.fillStyle = palette.primary;
      ctx.beginPath();
      ctx.arc(0, 0, 40, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 66, 20, rot * 0.4, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Top shot telemetry overlay
    ctx.fillStyle = 'rgba(11, 17, 32, 0.78)';
    ctx.fillRect(12, 12, W - 24, 28);
    ctx.fillStyle = '#93c5fd';
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.fillText(
      `DEMO REFERENCE  ·  ${shot?.id || 'S01'}  ·  ${shot?.camera.split('(')[0].trim() || 'Static'}`,
      20,
      30
    );

    // Bottom caption scrim + script line
    if (shot) {
      const scrim = ctx.createLinearGradient(0, H * 0.72, 0, H);
      scrim.addColorStop(0, 'rgba(0,0,0,0)');
      scrim.addColorStop(1, 'rgba(0,0,0,0.82)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, H * 0.72, W, H * 0.28);

      ctx.textAlign = 'center';
      ctx.font = '700 15px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = palette.text;
      ctx.fillText(shot.script.slice(0, 56), W / 2, H - 22);
      ctx.textAlign = 'left';
    }
  }, [videoUrl, shots, palette, currentTime]);

  const activeShot = shots.find((s) => currentTime >= s.start && currentTime < s.end) || shots[0];

  return (
    <div className="flex h-full flex-col justify-between gap-3">
      <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-[#0b1120] dark:border-slate-700">
        {videoUrl ? (
          <video
            ref={videoRef}
            src={videoUrl}
            playsInline
            muted
            onLoadedMetadata={onVideoLoadedMetadata}
            onTimeUpdate={(e) => onTimeChange(e.currentTarget.currentTime)}
            className="h-[240px] w-full bg-[#0b1120] object-contain"
          />
        ) : (
          <canvas
            ref={demoCanvasRef}
            data-testid="demo-preview-canvas"
            width={480}
            height={270}
            className="block h-[240px] w-full object-cover"
          />
        )}
      </div>

      {/* Unified playback controls */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={isPlaying ? 'Pause reference preview' : 'Play reference preview'}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 transition-colors hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-blue-400"
        >
          {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          <span>{isPlaying ? 'Pause' : 'Play'}</span>
        </button>

        <input
          type="range"
          aria-label="Reference timeline scrubber"
          min={0}
          max={Math.max(0.1, duration)}
          step={0.05}
          value={Math.min(duration, currentTime)}
          onChange={(e) => {
            const nextT = Number(e.target.value);
            if (videoUrl && videoRef.current) {
              videoRef.current.currentTime = nextT;
            }
            onTimeChange(nextT);
          }}
          className="h-1.5 flex-1 cursor-pointer accent-blue-600"
        />

        <span className="shrink-0 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
          {currentTime.toFixed(1)}s / {duration.toFixed(1)}s
        </span>
      </div>

      {/* Quick shot jump strip */}
      {shots.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {shots.slice(0, 8).map((s) => {
            const isCurrent = activeShot?.id === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  if (videoUrl && videoRef.current) {
                    videoRef.current.currentTime = s.start;
                  }
                  onTimeChange(s.start);
                }}
                className={`rounded-md px-2 py-1 font-mono text-[11px] font-semibold transition-colors ${
                  isCurrent
                    ? 'bg-blue-600 text-white dark:bg-blue-500 dark:text-slate-950'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {s.id}
              </button>
            );
          })}
          {shots.length > 8 && (
            <span className="font-mono text-[11px] text-slate-400">+{shots.length - 8} more</span>
          )}
        </div>
      )}
    </div>
  );
}
