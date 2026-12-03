export type StylePresetKey = 'zelva' | 'rick' | 'vox' | 'pixel' | 'roblox' | 'zack' | 'fern';
export type StylePresetSelection = 'auto' | StylePresetKey;
export type ProductionMode = 'pure_3d' | 'parallax_25d' | 'hybrid_3d_2d';
export type ProductionModeSelection = 'auto' | ProductionMode;
export type SoundGrammar = 'zero_music_sfx' | 'beat_synced_bgm' | 'ambient_doc';
export type SoundGrammarSelection = 'auto' | SoundGrammar;
export type ContinuityModeKey = 'spline_momentum' | 'whip_portal' | 'orbital_eyetrace';
export type StepId = 'analyze' | 'camera' | 'pack' | 'story';
export type RenderTarget = 'hyperframes' | 'standalone';
export type SkillEngineTarget = 'v43_chibi' | 'inkbeat_3d_dual';
export type CameraRigId =
  | 'dolly_zoom'
  | 'whip_pan'
  | 'orbital_hero'
  | 'foreground_wipe'
  | 'dutch_tilt'
  | 'top_down_crane'
  | 'portal_flythrough'
  | 'handheld_breath'
  | 'bullet_time_orbit'
  | 'parallax_truck'
  | 'rack_focus'
  | 'isometric_glide'
  | 'crash_zoom'
  | 'low_angle_push'
  | 'match_cut_iris'
  | 'stepped_map_tilt';

export type ExportFileKey =
  | 'styleSpec'
  | 'videoMd'
  | 'geminiDirector'
  | 'assetManifest'
  | 'cameraRigsDsl'
  | 'starterHtml'
  | 'opencvRenderPy'
  | 'batchFactorySh'
  | 'pipelineSh'
  | 'hyperframesPkg'
  | 'offlineSetupSh';
export type PackSubtabId = 'files' | 'skill' | 'sheet' | 'shots';

export const HYPERFRAMES_VERSION = '0.10.4';
export const HYPERFRAMES_MIN_NODE = '22.19.0';

export const PRODUCTION_MODES: Record<
  ProductionMode,
  { key: ProductionMode; name: string; shortName: string; summary: string; zDepthSpec: string }
> = {
  parallax_25d: {
    key: 'parallax_25d',
    name: '2.5D Parallax Cutouts (Zelva / Retro Ink)',
    shortName: '2.5D Parallax Cutouts',
    summary:
      'Generate locked-style empty sets + #00FF00 green-screen characters & literal props in batches of 6, layered across 3D Z-depth planes with breathing micro-motion.',
    zDepthSpec: 'BG (Z=-6) · Props (Z=-2) · Characters (Z=0, breathing + sway) · Foreground Occluder (Z=+1.5)',
  },
  pure_3d: {
    key: 'pure_3d',
    name: 'Pure 3D Code + Local CC0 (Zack D. / Roblox / Fern)',
    shortName: 'Pure 3D Code',
    summary:
      'Deterministic Three.js PBR scenes with Poly Haven HDRIs, Quaternius/Kenney CC0 assets, and C1 spline camera handoffs.',
    zDepthSpec: 'Full 3D World Space (PBR Meshes + Studio Lighting + Centripetal Camera Splines)',
  },
  hybrid_3d_2d: {
    key: 'hybrid_3d_2d',
    name: 'Hybrid 3D World + 2D Cutout Characters (Rick Clips)',
    shortName: 'Hybrid 3D + 2D',
    summary:
      'Low-poly 3D Three.js environments paired with crisp chroma-keyed 2D character billboards and literal prop cutouts.',
    zDepthSpec: '3D Room/World Geometry + Z-Locked 2D Character Billboards & Prop Anchors',
  },
};

export const SOUND_GRAMMARS: Record<
  SoundGrammar,
  { key: SoundGrammar; name: string; shortName: string; rule: string }
> = {
  zero_music_sfx: {
    key: 'zero_music_sfx',
    name: 'Zero-Music (Dry VO + Room-Tone + Ducked SFX)',
    shortName: 'Zero-Music + SFX',
    rule: 'STRICTLY ZERO BACKGROUND MUSIC. Use dry narration + subtle low room-tone bed (-34 LUFS) + 15–20 crisp local SFX hits (whooshes, paper slaps, doors, stings) ducked -14 dB under voice.',
  },
  beat_synced_bgm: {
    key: 'beat_synced_bgm',
    name: 'Beat-Synced BGM + VO + Punch SFX',
    shortName: 'Beat-Synced BGM',
    rule: 'Sync shot cuts and kinetic transitions to measured BPM grid with music ducked -16 dB under VO and transient riser/impact SFX.',
  },
  ambient_doc: {
    key: 'ambient_doc',
    name: 'Minimal Ambient Bed + Documentary VO',
    shortName: 'Ambient Doc Bed',
    rule: 'Hold a sparse, low-mid ambient drone bed (-24 dB under VO) with subtle spatial foley accents on major chapter reveals.',
  },
};

export const SCENE_RECIPES = [
  'Villain Walking at Camera',
  'Crowd Sideways Sweep',
  'Evidence Slam on Table',
  'Victim Tight Close-Up',
  'Looming Silhouette',
  'Split-Screen Confrontation',
  'Parallax Street Dolly',
  'Dramatic Desk Reveal',
  'Over-Shoulder Eavesdrop',
  'Newspaper / Headline Pop',
  'Flashback Vignette Push',
  'Final Punch-In Payoff',
] as const;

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
  rigId?: CameraRigId;
  impactShake?: boolean;
  label: string;
  transition: string;
  recipe?: string;
  thumb: string;
}

export interface BatchVariant {
  id: string;
  topic: string;
  lang: string;
  aspect: string;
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
  batchVariants?: BatchVariant[];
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
  detectedProductionMode: ProductionMode;
  productionMode: ProductionModeSelection;
  detectedSoundGrammar: SoundGrammar;
  soundGrammar: SoundGrammarSelection;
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
  defaultProductionMode: ProductionMode;
  stylePrefixHint: string;
}

export const CAMERA_MOVES = [
  'Static Lock (FOV 45)',
  'Dolly-In (45->35 easeOut)',
  'Dolly-Out (35->50 easeInOut)',
  'Dolly Zoom (Vertigo)',
  'Truck Right (linear)',
  'Truck Left (linear)',
  'Foreground-Wipe Reveal (f/1.8 Post)',
  'Pan Right (easeInOut)',
  'Tilt Up (reveal)',
  'Pedestal Down',
  'Orbit / Arc 35deg',
  'Bullet-Time Freeze Orbit (120deg)',
  'Z-Axis Eye-Pupil Portal Dive',
  'Whip Pan (fast)',
  'Crash Zoom (snap)',
  'Rack-Focus Depth Shift (near->far)',
  'Dutch-Angle Tension Tilt (12deg)',
  'Top-Down Flat-Lay Crane (-90deg)',
  'Isometric Diorama Glide (35.3deg)',
  'Low-Angle Power Push',
  'Match-Cut Iris Bridge',
  'Stepped-Cadence 12fps Map Tilt',
  'Handheld Drift (subtle)',
] as const;

export const SHOT_LABELS = [
  'parallax_25d',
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
  zelva: {
    key: 'zelva',
    name: 'Zelva Studio (2.5D Retro Ink)',
    shortName: 'Zelva 2.5D Retro',
    shader: 'Hand-inked editorial caricature cutouts layered at 3D Z-depth planes (BG Z=-6, Props Z=-2, Chars Z=0) with subtle paper grain',
    captions: 'Heavy Condensed Sans 64px, Bold Yellow #FACC15, 5px Black Stroke, Y=72%, 2–4 word pops',
    lightingDesc: 'Dramatic chiaroscuro editorial key light + warm parchment shadows + volumetric dust shafts',
    defaultProductionMode: 'parallax_25d',
    stylePrefixHint:
      '1960s hand-inked retro editorial illustration, variable-width black ink outlines, cross-hatched shading, exaggerated caricature proportions (1:3.5 head-to-body), subtle aged paper grain, moody chiaroscuro lighting',
  },
  rick: {
    key: 'rick',
    name: 'Rick Clips (3D Stickman)',
    shortName: 'Rick Clips',
    shader: 'Low-poly 3D PBR room + crisp 2D billboard stickman sprites',
    captions: 'Heavy Sans 68px, Yellow #FACC15 highlight, 5px Black Stroke, Y=70%',
    lightingDesc: 'Warm indoor practical key + soft sky fill',
    defaultProductionMode: 'hybrid_3d_2d',
    stylePrefixHint:
      'Minimalist stylized 3D interior room with bold matte colors and crisp white 2D hand-drawn expressive stickman characters with thick black ink outlines',
  },
  vox: {
    key: 'vox',
    name: 'Vox / Netflix Documentary',
    shortName: 'Vox Documentary',
    shader: 'Paper-grain editorial 3D cards, orthographic map extrusions, subtle vignette',
    captions: 'Editorial Sans 48px, Off-white #F8FAFC on dark translucent bar, Y=82%',
    lightingDesc: 'Clean studio flat-key + soft ambient occlusion',
    defaultProductionMode: 'parallax_25d',
    stylePrefixHint:
      'Editorial halftone collage aesthetic, crisp cutout photography & vintage archival paper texture, bold graphic shapes, clean flat documentary lighting',
  },
  pixel: {
    key: 'pixel',
    name: 'Engineered Within (Pixel 3D)',
    shortName: 'Engineered Within',
    shader: 'Low-res nearest-neighbor pixelation pass + ordered Bayer dither + beat-pulse lighting',
    captions: 'Pixel/Mono 54px, Cyan #38BDF8 + White, Y=76%',
    lightingDesc: 'High-contrast cyan/cobalt rim + beat-synced key',
    defaultProductionMode: 'pure_3d',
    stylePrefixHint:
      'Low-res retro PS1/voxel 3D render with ordered Bayer dithering, crisp pixel edges, high-contrast cyan and cobalt rim lighting',
  },
  roblox: {
    key: 'roblox',
    name: 'Viral Roblox Story',
    shortName: 'Roblox Story',
    shader: 'Blocky plastic PBR (roughness 0.35), bright HDRI sky, crisp contact shadows',
    captions: 'Rounded Bold 66px, White #FFFFFF + Pop-in scale 0.1s, Y=72%',
    lightingDesc: 'Bright daylight HDRI + crisp directional sun',
    defaultProductionMode: 'pure_3d',
    stylePrefixHint:
      'Vibrant blocky toy-plastic 3D render (roughness 0.35), bright daylight HDRI sky, crisp directional sunlight and clean contact shadows',
  },
  zack: {
    key: 'zack',
    name: 'Zack D. Films (Photoreal 3D)',
    shortName: 'Zack D. Films',
    shader: 'Photoreal PBR + Poly Haven studio HDRI + rigged Quaternius anatomy cutaway',
    captions: 'Clean Bold Sans 62px, White/Yellow keywords, Y=75%',
    lightingDesc: 'Three-point studio PBR softboxes + cool rim light',
    defaultProductionMode: 'pure_3d',
    stylePrefixHint:
      'Photorealistic 3D educational cutaway visualization, clean studio PBR softbox lighting, subsurface material detail, crisp depth of field',
  },
  fern: {
    key: 'fern',
    name: 'Fern (Long-Form 3D Doc)',
    shortName: 'Fern 3D Doc',
    shader: 'Moody volumetric key/rim lighting, desaturated architectural PBR, slow dolly reveals',
    captions: 'Minimal Subtitle 44px, Soft Gray/White, Y=85%',
    lightingDesc: 'Low-key volumetric shafts + dramatic 5:1 contrast',
    defaultProductionMode: 'pure_3d',
    stylePrefixHint:
      'Moody desaturated architectural 3D documentary render, low-key volumetric light shafts, dramatic 5:1 contrast, cinematic wide lens',
  },
};

export const QUICK_TOPICS = [
  { label: 'Why Second Draw Wins (Ricks Clips)', topic: 'Why the Second Draw Always Wins in a Western Standoff' },
  { label: '1970s Heist (2.5D Retro)', topic: 'How One Man Pulled Off the Most Absurd 1970s Bank Heist' },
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

