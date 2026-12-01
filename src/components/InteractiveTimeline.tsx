import React, { useEffect, useRef, useState } from 'react';
import { DeltaPoint, ShotItem } from '../types/studio';

interface InteractiveTimelineProps {
  deltas: DeltaPoint[];
  audioBins: number[];
  shots: ShotItem[];
  duration: number;
  currentTime: number;
  cutThreshold: number;
  onSeek: (time: number) => void;
  onToggleCutAtTime?: (time: number) => void;
}

export function InteractiveTimeline({
  deltas,
  audioBins,
  shots,
  duration,
  currentTime,
  cutThreshold,
  onSeek,
  onToggleCutAtTime,
}: InteractiveTimelineProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{
    t: number;
    diff: number;
    isCut: boolean;
    shotId: string;
    xRatio: number;
  } | null>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const W = c.width;
    const H = c.height;
    ctx.fillStyle = '#0b1120';
    ctx.fillRect(0, 0, W, H);

    // Subtle horizontal grid lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
    ctx.lineWidth = 1;
    for (let y = H * 0.25; y < H; y += H * 0.25) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Audio energy bars
    if (audioBins.length) {
      const bw = W / audioBins.length;
      ctx.fillStyle = 'rgba(52, 211, 153, 0.28)';
      audioBins.forEach((v, i) => {
        const bh = Math.min(1, Math.max(0, v)) * (H * 0.62);
        ctx.fillRect(i * bw, H - bh, Math.max(1, bw - 1), bh);
      });
    }

    // Cut sensitivity reference line
    const threshNorm = Math.min(1, (cutThreshold / 100) * 1.8);
    const threshY = H - threshNorm * (H - 20) - 10;
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, threshY);
    ctx.lineTo(W, threshY);
    ctx.stroke();
    ctx.restore();

    // HSV Bhattacharyya delta line
    if (deltas.length) {
      ctx.strokeStyle = '#60a5fa';
      ctx.lineWidth = 2;
      ctx.beginPath();
      deltas.forEach((d, i) => {
        const x = (i / Math.max(1, deltas.length - 1)) * W;
        const y = H - Math.min(1, d.diff * 1.8) * (H - 20) - 10;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      // Cut markers
      deltas.forEach((d, i) => {
        if (!d.isCut) return;
        const x = (i / Math.max(1, deltas.length - 1)) * W;
        ctx.strokeStyle = '#f87171';
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      });
    }

    // Shot ID ticks along top
    if (duration > 0 && shots.length > 0) {
      ctx.font = '600 10px "JetBrains Mono", monospace';
      shots.forEach((s) => {
        const x = Math.min(W - 28, Math.max(4, (s.start / duration) * W + 4));
        ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
        ctx.fillText(s.id, x, 13);
      });
    }

    // Hover crosshair
    if (hoverInfo) {
      const hx = hoverInfo.xRatio * W;
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, 0);
      ctx.lineTo(hx, H);
      ctx.stroke();
    }

    // Live playhead indicator
    if (duration > 0) {
      const px = Math.min(W - 1, Math.max(1, (currentTime / duration) * W));
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, H);
      ctx.stroke();

      ctx.fillStyle = '#3b82f6';
      ctx.beginPath();
      ctx.moveTo(px - 5, 0);
      ctx.lineTo(px + 5, 0);
      ctx.lineTo(px, 7);
      ctx.closePath();
      ctx.fill();
    }
  }, [deltas, audioBins, shots, duration, currentTime, cutThreshold, hoverInfo]);

  const computeFromPointer = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xRatio = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const t = Number((xRatio * Math.max(0.1, duration)).toFixed(2));
    const idx = Math.min(deltas.length - 1, Math.max(0, Math.round(xRatio * (deltas.length - 1))));
    const point = deltas[idx] || { t, diff: 0, isCut: false };
    const shot = shots.find((s) => t >= s.start && t <= s.end) || shots[shots.length - 1];
    return {
      t,
      diff: point.diff,
      isCut: point.isCut,
      shotId: shot ? shot.id : '—',
      xRatio,
    };
  };

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span className="font-mono tabular-nums">
          {hoverInfo ? (
            <>
              <strong className="text-slate-900 dark:text-slate-100">{hoverInfo.shotId}</strong>
              {' · '}t={hoverInfo.t.toFixed(2)}s{' · '}Δ={(hoverInfo.diff * 100).toFixed(0)}%
              {hoverInfo.isCut ? ' · CUT' : ''}
            </>
          ) : (
            <>Playhead t={currentTime.toFixed(2)}s / {duration.toFixed(1)}s · Click to seek</>
          )}
        </span>
        <span className="text-[11px]">
          Blue: HSV Delta · Red: Cut · Green: Audio · Amber: Threshold ({cutThreshold}%)
        </span>
      </div>

      <canvas
        ref={canvasRef}
        data-testid="timeline-canvas"
        width={680}
        height={152}
        className="h-[152px] w-full cursor-crosshair rounded-lg border border-slate-200 bg-[#0b1120] dark:border-slate-700"
        onMouseMove={(e) => setHoverInfo(computeFromPointer(e))}
        onMouseLeave={() => setHoverInfo(null)}
        onClick={(e) => {
          const info = computeFromPointer(e);
          if (e.shiftKey && onToggleCutAtTime) {
            onToggleCutAtTime(info.t);
          } else {
            onSeek(info.t);
          }
        }}
        title="Click to seek preview; Shift+Click to toggle a cut boundary"
      />
    </div>
  );
}
