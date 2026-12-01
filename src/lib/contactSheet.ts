import { StudioProject } from '../types/studio';
import { getActivePreset } from './forensics';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Renders the full storyboard contact sheet asynchronously, awaiting every shot thumbnail
 * decode BEFORE resolving so PNG downloads and ZIP bundles never contain blank boxes.
 */
export async function renderContactSheetToCanvas(
  canvas: HTMLCanvasElement,
  project: StudioProject
): Promise<void> {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const preset = getActivePreset(project.stylePreset, project.detectedStyleKey);
  const cols = 4;
  const count = Math.max(1, project.shots.length);
  const rows = Math.ceil(count / cols);
  const cellW = 290;
  const cellH = 190;
  const pad = 18;
  const headerH = 84;

  canvas.width = cols * cellW + (cols + 1) * pad;
  canvas.height = headerH + rows * cellH + (rows + 1) * pad;

  // Background
  ctx.fillStyle = '#0b1120';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Header brand stripe + typography
  ctx.fillStyle = project.palette.accent;
  ctx.fillRect(pad, 20, 5, 42);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 19px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`AvEsLuTion — REA Video Contact Sheet  ·  ${preset.name}`, pad + 16, 38);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 12px "JetBrains Mono", monospace';
  const metaLine = `${project.fileName}  |  ${project.width}x${project.height} @ ${project.targetFps}fps  |  ${project.duration.toFixed(1)}s  |  ${project.shots.length} shots  |  ${project.bpm ? `${project.bpm} BPM` : 'Silent'}  |  Contrast ${project.contrastRatio}`;
  ctx.fillText(metaLine, pad + 16, 58);

  // Palette swatches on right side of header
  const paletteEntries = Object.entries(project.palette);
  let swatchX = canvas.width - pad - paletteEntries.length * 88;
  paletteEntries.forEach(([key, hex]) => {
    ctx.fillStyle = hex;
    ctx.fillRect(swatchX, 24, 18, 18);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.strokeRect(swatchX, 24, 18, 18);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillText(key.toUpperCase(), swatchX + 23, 33);
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(hex, swatchX + 23, 44);
    swatchX += 88;
  });

  // Hairline divider
  ctx.strokeStyle = 'rgba(148,163,184,0.18)';
  ctx.beginPath();
  ctx.moveTo(pad, headerH - 4);
  ctx.lineTo(canvas.width - pad, headerH - 4);
  ctx.stroke();

  // Preload all thumbnails concurrently
  const loadedImages = await Promise.all(project.shots.map((s) => loadImage(s.thumb)));

  if (project.shots.length === 0) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('No shots in timeline yet. Add a shot or run forensics analysis.', pad, headerH + 40);
    return;
  }

  project.shots.forEach((s, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = pad + col * (cellW + pad);
    const y = headerH + pad + row * (cellH + pad);

    // Card shell
    ctx.fillStyle = '#131c31';
    ctx.fillRect(x, y, cellW, cellH);
    ctx.strokeStyle = '#26344f';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, cellW, cellH);

    // Frame thumbnail area
    const imgX = x + 8;
    const imgY = y + 8;
    const imgW = cellW - 16;
    const imgH = cellH - 54;
    const img = loadedImages[i];
    if (img) {
      ctx.drawImage(img, imgX, imgY, imgW, imgH);
    } else {
      const grad = ctx.createLinearGradient(imgX, imgY, imgX + imgW, imgY + imgH);
      grad.addColorStop(0, project.palette.bg);
      grad.addColorStop(1, '#090d18');
      ctx.fillStyle = grad;
      ctx.fillRect(imgX, imgY, imgW, imgH);
      ctx.fillStyle = project.palette.accent;
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.fillText(s.id, imgX + 12, imgY + 26);
    }

    // Metadata footer
    ctx.fillStyle = '#60a5fa';
    ctx.font = '700 11.5px "JetBrains Mono", monospace';
    ctx.fillText(`${s.id}  ${s.start.toFixed(1)}s–${s.end.toFixed(1)}s  ·  ${s.label}`, x + 9, y + cellH - 25);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '500 11px "Plus Jakarta Sans", sans-serif';
    const camShort = s.camera.split('(')[0].trim();
    const captionTrim = `${camShort} · ${s.script}`.slice(0, 42);
    ctx.fillText(captionTrim, x + 9, y + cellH - 9);
  });
}

export async function renderContactSheetBlob(project: StudioProject): Promise<Blob | null> {
  const offscreen = document.createElement('canvas');
  await renderContactSheetToCanvas(offscreen, project);
  return new Promise((resolve) => {
    offscreen.toBlob((blob) => resolve(blob), 'image/png');
  });
}
