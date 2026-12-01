export type StylePresetKey = 'rick' | 'vox' | 'pixel' | 'roblox' | 'zack' | 'fern';
export type StylePresetSelection = 'auto' | StylePresetKey;
export type ContinuityModeKey = 'spline_momentum' | 'whip_portal' | 'orbital_eyetrace';
export type StepId = 'analyze' | 'pack' | 'story';
export type RenderTarget = 'hyperframes' | 'standalone';
export type ExportFileKey =
  | 'styleSpec'
  | 'videoMd'
  | 'starterHtml'
  | 'pipelineSh'
  | 'hyperframesPkg'
  | 'offlineSetupSh';
export type PackSubtabId = 'files' | 'sheet' | 'shots';

export const HYPERFRAMES_VERSION = '0.10.4';
export const HYPERFRAMES_MIN_NODE = '22.19.0';

export const HYPERFRAMES_SHADER_MAP: Record<string, { slug: string; label: string }> = {
  'Match-on-Action (C1 Velocity Carryover)': { slug: 'cinematic-zoom', label: 'Cinematic Zoom' },
  'Whip-Pan Blur Bridge (360° Shutter)': { slug: 'whip-pan', label: 'Whip Pan' },
  'Dolly-Through Portal (FOV Ramp)': { slug: 'cinematic-zoom', label: 'Cinematic Zoom' },
  'Orbital Arc Handoff (Tangential)': { slug: 'light-leak', label: 'Light Leak' },
  'Eye-Trace Focal Anchor': { slug: 'chromatic-split', label: 'Chromatic Split' },
  'Unified Centripetal Spline (Zero Cut)': { slug: 'cross-warp-morph', label: 'Cross-Warp Morph' },
  'Cross-Dissolve Blend': { slug: 'cross-warp-morph', label: 'Cross-Warp Morph' },
  'Fade to/from Black': { slug: 'film-burn', label: 'Film Burn' },
};

export interface PaletteColors {
  bg: string;
  primary: string;
  accent: string;
  text: string;
}

export interface ShotItem {
  id: string;
  start: number;
  end: number;
  script: string;
  seen: string;
  act: string;
  camera: string;
  label: string;
  transition: string;
  thumb: string;
}

export interface DeltaPoint {
  t: number;
  diff: number;
  isCut: boolean;
}

export interface OpticalFlowVector {
  tx: number;
  ty: number;
  div: number;
  mag: number;
}

export interface CachedFrameMetric {
  t: number;
  bhatt: number;
  meanRgb: number;
  varY: number;
  flow: OpticalFlowVector;
  edgeDensity: number;
  flatRatio: number;
  thumbUrl: string;
  hist?: number[];
}

export interface StoryConfig {
  topic: string;
  duration: number;
  aspect: string; // e.g. '9:16|1080x1920'
  agent: 'antigravity' | 'general' | 'demo_first';
  lang: string;
  tone: string;
  engine: string;
  voGate: 'two_gate' | 'vo_only' | 'video_from_vo';
  audio: string; // e.g. '2.6|Fast viral narration...'
  continuity: ContinuityModeKey;
  hook: string;
  notes: string;
}

export interface StudioProject {
  isDemo: boolean;
  fileName: string;
  fileSizeBytes: number;
  width: number;
  height: number;
  duration: number;
  targetFps: number;
  sampleFps: number;
  cutThreshold: number;
  bpm: number;
  mood: string;
  contrastRatio: string;
  edgeDensity: number;
  flatRatio: number;
  detectedStyleKey: StylePresetKey;
  stylePreset: StylePresetSelection;
  renderTarget: RenderTarget;
  airGapped: boolean;
  palette: PaletteColors;
  deltas: DeltaPoint[];
  audioBins: number[];
  shots: ShotItem[];
}

export interface StylePresetInfo {
  key: StylePresetKey;
  name: string;
  shortName: string;
  shader: string;
  captions: string;
  lightingDesc: string;
}

export const CAMERA_MOVES = [
  'Static Lock (FOV 45)',
  'Dolly-In (45->35 easeOut)',
  'Dolly-Out (35->50 easeInOut)',
  'Truck Right (linear)',
  'Truck Left (linear)',
  'Pan Right (easeInOut)',
  'Tilt Up (reveal)',
  'Pedestal Down',
  'Orbit / Arc 35deg',
  'Whip Pan (fast)',
  'Crash Zoom (snap)',
  'Handheld Drift (subtle)',
] as const;

export const SHOT_LABELS = [
  'cg_3d',
  'code_render',
  'still_motion',
  'anim_2d',
  'live_action',
  'ai_video',
  'static_hold',
] as const;

export const TRANSITIONS = [
  'Match-on-Action (C1 Velocity Carryover)',
  'Whip-Pan Blur Bridge (360° Shutter)',
  'Dolly-Through Portal (FOV Ramp)',
  'Orbital Arc Handoff (Tangential)',
  'Eye-Trace Focal Anchor',
  'Unified Centripetal Spline (Zero Cut)',
  'Cross-Dissolve Blend',
  'Fade to/from Black',
] as const;

export const CONTINUITY_MODES: Record<
  ContinuityModeKey,
  { name: string; shortName: string; rule: string }
> = {
  spline_momentum: {
    name: 'Continuous Centripetal Spline + C1 Momentum Carryover',
    shortName: 'Spline + Momentum',
    rule: "Connect related shots on a unified THREE.CatmullRomCurve3(waypoints, false, 'centripetal') sampled by arc-length getPointAt(u) (arcLengthDivisions=1000). Never ease camera velocity to zero at a transition cut; match Shot N exit velocity vector to Shot N+1 entry velocity using C1 Cubic Hermite time-warping (use MathUtils.smootherstep only for true C2 holds). Keep camera on one side of the 180-degree axis or arc visibly across it.",
  },
  whip_portal: {
    name: 'Whip-Pan 360° Shutter Bridges + Dolly-Through Portals',
    shortName: 'Whip-Pan & Portals',
    rule: 'Peak camera pan/dolly speed across every shot boundary with directional sub-frame shutter accumulation (360-degree shutter) or push physically through a foreground occluder/portal (fade portal mesh before camera.near=0.1 to prevent clipping) with a smooth +8deg kinetic FOV ramp + camera.updateProjectionMatrix().',
  },
  orbital_eyetrace: {
    name: 'Orbital Arc Handoffs + Eye-Trace Focal Anchoring',
    shortName: 'Orbital + Eye-Trace',
    rule: 'Maintain consistent orbital angular direction (CCW) and lock the primary lookAt focal anchor to the same screen-space region across cuts (Walter Murch Eye-Trace). Blend tangentially over 0.8-1.5s using dual position/lookAt centripetal splines and Quaternion.slerp for overhead moves to prevent gimbal flips.',
  },
};

export const PRESETS: Record<StylePresetKey, StylePresetInfo> = {
  rick: {
    key: 'rick',
    name: 'Rick Clips (3D Stickman)',
    shortName: 'Rick Clips',
    shader: 'Low-poly 3D PBR room + crisp 2D billboard stickman sprites',
    captions: 'Heavy Sans 68px, Yellow #FACC15 highlight, 5px Black Stroke, Y=70%',
    lightingDesc: 'Warm indoor practical key + soft sky fill',
  },
  vox: {
    key: 'vox',
    name: 'Vox / Netflix Documentary',
    shortName: 'Vox Documentary',
    shader: 'Paper-grain editorial 3D cards, orthographic map extrusions, subtle vignette',
    captions: 'Editorial Sans 48px, Off-white #F8FAFC on dark translucent bar, Y=82%',
    lightingDesc: 'Clean studio flat-key + soft ambient occlusion',
  },
  pixel: {
    key: 'pixel',
    name: 'Engineered Within (Pixel 3D)',
    shortName: 'Engineered Within',
    shader: 'Low-res nearest-neighbor pixelation pass + ordered Bayer dither + beat-pulse lighting',
    captions: 'Pixel/Mono 54px, Cyan #38BDF8 + White, Y=76%',
    lightingDesc: 'High-contrast cyan/cobalt rim + beat-synced key',
  },
  roblox: {
    key: 'roblox',
    name: 'Viral Roblox Story',
    shortName: 'Roblox Story',
    shader: 'Blocky plastic PBR (roughness 0.35), bright HDRI sky, crisp contact shadows',
    captions: 'Rounded Bold 66px, White #FFFFFF + Pop-in scale 0.1s, Y=72%',
    lightingDesc: 'Bright daylight HDRI + crisp directional sun',
  },
  zack: {
    key: 'zack',
    name: 'Zack D. Films (Photoreal 3D)',
    shortName: 'Zack D. Films',
    shader: 'Photoreal PBR + Poly Haven studio HDRI + rigged Quaternius anatomy cutaway',
    captions: 'Clean Bold Sans 62px, White/Yellow keywords, Y=75%',
    lightingDesc: 'Three-point studio PBR softboxes + cool rim light',
  },
  fern: {
    key: 'fern',
    name: 'Fern (Long-Form 3D Doc)',
    shortName: 'Fern 3D Doc',
    shader: 'Moody volumetric key/rim lighting, desaturated architectural PBR, slow dolly reveals',
    captions: 'Minimal Subtitle 44px, Soft Gray/White, Y=85%',
    lightingDesc: 'Low-key volumetric shafts + dramatic 5:1 contrast',
  },
};

export const QUICK_TOPICS = [
  { label: 'Deep-Sea Fish Pressure', topic: 'Why Deep-Sea Fish Explode When Brought to the Surface' },
  { label: 'Inside a Black Hole', topic: 'What Actually Happens Inside a Black Hole' },
  { label: 'Why Planes Avoid Tibet', topic: 'Why Planes Never Fly Over Tibet' },
  { label: 'Mechanical Watch 3D', topic: 'How a Mechanical Watch Keeps Time Without Batteries' },
] as const;

export const DEFAULT_STORY_CONFIG: StoryConfig = {
  topic: 'Why Deep-Sea Fish Explode When Brought to the Surface',
  duration: 60,
  aspect: '9:16|1080x1920',
  agent: 'antigravity',
  lang: 'English (EN)',
  tone: 'Fast Viral Hook (Match Reference CPM)',
  engine: 'Hybrid Three.js r186 + Free CC0 Local Assets (Poly Haven / Quaternius / Kenney)',
  voGate: 'two_gate',
  audio: '2.6|Fast viral narration (~2.6 words/sec) for ElevenLabs/TTS + beat-sync cuts',
  continuity: 'spline_momentum',
  hook: '',
  notes: '',
};
