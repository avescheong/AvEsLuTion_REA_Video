import {
  PRODUCTION_MODES,
  SOUND_GRAMMARS,
  ShotItem,
  StudioProject,
} from '../types/studio';
import { computeCameraDutyCycle, getCameraRigById, inferRigIdFromCameraString } from './cameraRigs';
import { getActivePreset, getActiveProductionMode, getActiveSoundGrammar } from './forensics';

export interface CameraMoveBreakdownItem {
  label: string;
  shotCount: number;
  seconds: number;
  pct: number;
  isStatic: boolean;
}

export interface StyleCameraSummary {
  aspectLabel: string;
  orientationLabel: string;
  styleName: string;
  pipelineLabel: string;
  surfaceFeel: string;
  lightingFeel: string;
  soundLabel: string;
  pacingLabel: string;
  cutsPerMinute: number;
  avgShotSeconds: number;
  activeMotionPct: number;
  meetsViralMotion: boolean;
  dominantMove: string;
  dominantTransition: string;
  moveBreakdown: CameraMoveBreakdownItem[];
  copyablePrompt: string;
}

export function formatShortCameraLabel(camera: string): string {
  const c = camera.toLowerCase();
  if (c.includes('crash zoom')) return 'Crash Zoom';
  if (c.includes('whip')) return 'Whip Pan';
  if (c.includes('bullet-time')) return 'Bullet-Time Orbit';
  if (c.includes('orbit') || c.includes('arc')) return '3D Orbit / Arc';
  if (c.includes('foreground-wipe')) return 'Foreground Wipe';
  if (c.includes('dolly zoom') || c.includes('vertigo')) return 'Dolly Zoom';
  if (c.includes('low-angle')) return 'Low-Angle Push';
  if (c.includes('dolly-in')) return 'Dolly Push-In';
  if (c.includes('dolly-out')) return 'Dolly Pull-Out';
  if (c.includes('top-down') || c.includes('crane')) return 'Crane / Top-Down';
  if (c.includes('portal') || c.includes('pupil')) return 'Portal Dive';
  if (c.includes('iris')) return 'Iris Match-Cut';
  if (c.includes('dutch')) return 'Dutch Tension Tilt';
  if (c.includes('rack-focus')) return 'Rack Focus';
  if (c.includes('isometric')) return 'Isometric Glide';
  if (c.includes('truck left')) return 'Truck Left';
  if (c.includes('truck right')) return 'Truck Right';
  if (c.includes('pan')) return 'Horizontal Pan';
  if (c.includes('tilt')) return 'Vertical Tilt';
  if (c.includes('pedestal')) return 'Pedestal Drop';
  if (c.includes('handheld') || c.includes('drift')) return 'Handheld Drift';
  if (c.includes('static')) return 'Static Lock';
  return camera.split('(')[0].trim() || 'Camera Move';
}

export function describeSurfaceFeel(edgeDensity: number, flatRatio: number): string {
  if (flatRatio >= 0.48 && edgeDensity >= 0.13) {
    return 'Bold Ink Outlines + Flat Illustrated Cel Shading';
  }
  if (flatRatio >= 0.36 && edgeDensity >= 0.08) {
    return 'Stylized 3D Toon Shading + Crisp Contours';
  }
  if (edgeDensity >= 0.15) {
    return 'High-Detail Textured 3D / Fine Edges';
  }
  return 'Smooth 3D PBR Surfaces + Soft Gradients';
}

export function describePacing(cutsPerMinute: number): string {
  if (cutsPerMinute >= 28) return 'Fast Viral Cuts';
  if (cutsPerMinute >= 16) return 'Snappy Story Pacing';
  if (cutsPerMinute >= 8) return 'Measured Narrative Flow';
  return 'Long Continuous Takes';
}

export function computeCameraMoveBreakdown(shots: ShotItem[]): CameraMoveBreakdownItem[] {
  if (!shots.length) return [];
  const buckets = new Map<
    string,
    { label: string; shotCount: number; seconds: number; isStatic: boolean }
  >();
  let totalSec = 0;

  for (const s of shots) {
    const dur = Math.max(0.1, s.end - s.start);
    totalSec += dur;
    const label = formatShortCameraLabel(s.camera);
    const isStatic = label === 'Static Lock';
    const cur = buckets.get(label) || { label, shotCount: 0, seconds: 0, isStatic };
    cur.shotCount += 1;
    cur.seconds += dur;
    buckets.set(label, cur);
  }

  return Array.from(buckets.values())
    .map((b) => ({
      ...b,
      seconds: Number(b.seconds.toFixed(1)),
      pct: Math.round((b.seconds / Math.max(0.1, totalSec)) * 100),
    }))
    .sort((a, b) => b.seconds - a.seconds);
}

export function buildStyleAndCameraSummary(project: StudioProject): StyleCameraSummary {
  const preset = getActivePreset(project.stylePreset, project.detectedStyleKey);
  const prodMode =
    PRODUCTION_MODES[
      getActiveProductionMode(project.productionMode, project.detectedProductionMode)
    ];
  const soundMode =
    SOUND_GRAMMARS[getActiveSoundGrammar(project.soundGrammar, project.detectedSoundGrammar)];

  const isVertical = project.height > project.width;
  const isSquare = Math.abs(project.width - project.height) <= 16;
  const aspectLabel = isSquare ? '1:1' : isVertical ? '9:16' : '16:9';
  const orientationLabel = isSquare
    ? 'Square (1:1)'
    : isVertical
    ? 'Vertical Short (9:16)'
    : 'Widescreen (16:9)';

  const dur = Math.max(0.5, project.duration);
  const cutsPerMinute = Number(((project.shots.length / dur) * 60).toFixed(1));
  const avgShotSeconds = Number(
    (dur / Math.max(1, project.shots.length)).toFixed(1)
  );
  const duty = computeCameraDutyCycle(project.shots);
  const moveBreakdown = computeCameraMoveBreakdown(project.shots);

  const dominantMove =
    moveBreakdown.find((m) => !m.isStatic)?.label ||
    moveBreakdown[0]?.label ||
    'Static Lock';

  const transCounts = new Map<string, number>();
  for (const s of project.shots) {
    const t = s.transition || 'Match-on-Action (C1 Velocity Carryover)';
    transCounts.set(t, (transCounts.get(t) || 0) + 1);
  }
  let dominantTransition = 'Match-on-Action (C1 Velocity Carryover)';
  let bestTransCount = -1;
  for (const [k, v] of transCounts.entries()) {
    if (v > bestTransCount) {
      bestTransCount = v;
      dominantTransition = k;
    }
  }

  const surfaceFeel = describeSurfaceFeel(project.edgeDensity, project.flatRatio);
  const pacingLabel = describePacing(cutsPerMinute);
  const soundLabel = project.bpm
    ? `${soundMode.shortName} · ${project.bpm} BPM`
    : soundMode.shortName;

  const shotLines = project.shots
    .map((s) => {
      const rigId = s.rigId || inferRigIdFromCameraString(s.camera, s.transition);
      const rig = getCameraRigById(rigId);
      return `- ${s.id} (${s.start.toFixed(1)}s–${s.end.toFixed(1)}s): ${formatShortCameraLabel(s.camera)} [${rig.name} · ${rig.lensFeel}] -> ${s.transition}`;
    })
    .join('\n');

  const moveMixLine = moveBreakdown
    .slice(0, 5)
    .map((m) => `${m.label} (${m.pct}%)`)
    .join(', ');

  const copyablePrompt = [
    `# Extracted Visual Style & Camera Movement Blueprint`,
    `Source: ${project.fileName} (${project.width}x${project.height}, ${aspectLabel}, ${project.duration.toFixed(1)}s)`,
    ``,
    `## 1. Visual Style`,
    `- Archetype: ${preset.name}`,
    `- Production Pipeline: ${prodMode.name}`,
    `- Surface & Shading: ${surfaceFeel}`,
    `- Lighting & Mood: ${project.mood} (${preset.lightingDesc})`,
    `- Color Palette: Background ${project.palette.bg} | Primary ${project.palette.primary} | Accent ${project.palette.accent} | Text ${project.palette.text}`,
    `- Sound Grammar: ${soundLabel}`,
    ``,
    `## 2. Camera Movement Grammar`,
    `- Active Camera Motion: ${duty.dutyCyclePct}% of runtime`,
    `- Editing Pacing: ${cutsPerMinute} cuts/min (${pacingLabel}, avg ${avgShotSeconds}s/shot)`,
    `- Camera Move Mix: ${moveMixLine || 'Continuous motion'}`,
    `- Primary Transition: ${dominantTransition}`,
    ``,
    `## 3. Shot-by-Shot Camera Timeline (${project.shots.length} shots)`,
    shotLines,
  ].join('\n');

  return {
    aspectLabel,
    orientationLabel,
    styleName: preset.name,
    pipelineLabel: prodMode.shortName,
    surfaceFeel,
    lightingFeel: project.mood,
    soundLabel,
    pacingLabel,
    cutsPerMinute,
    avgShotSeconds,
    activeMotionPct: duty.dutyCyclePct,
    meetsViralMotion: duty.meetsViralTarget,
    dominantMove,
    dominantTransition,
    moveBreakdown,
    copyablePrompt,
  };
}
