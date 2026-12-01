import {
  CONTINUITY_MODES,
  ExportFileKey,
  HYPERFRAMES_MIN_NODE,
  HYPERFRAMES_SHADER_MAP,
  HYPERFRAMES_VERSION,
  PaletteColors,
  RenderTarget,
  ShotItem,
  StoryConfig,
  StudioProject,
  StylePresetKey,
} from '../types/studio';
import {
  autoClassifyStyle,
  getActivePreset,
  getContrastRatio,
  validateShots,
} from './forensics';

/** Escape Markdown table cell delimiters & linebreaks so exported Markdown never corrupts */
export function escapeMdCell(value: string): string {
  return String(value ?? '')
    .replace(/\r?\n/g, ' ')
    .replace(/\|/g, '\\|')
    .trim();
}

/** Escape closing script tags and HTML comments when embedding JSON inside <script> */
export function escapeHtmlScript(json: string): string {
  return json
    .replace(/<\//g, '<\\/')
    .replace(/<!--/g, '<\\!--');
}

export function getHyperFramesShader(transition: string): { slug: string; label: string } {
  return (
    HYPERFRAMES_SHADER_MAP[transition] || {
      slug: 'cinematic-zoom',
      label: 'Cinematic Zoom',
    }
  );
}

export interface HyperFramesPreflightCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

/**
 * Evaluates real, deterministic HyperFrames v0.10.4 authoring & offline-readiness checks
 * based on the current StudioProject state.
 */
export function evaluateHyperFramesPreflight(
  project: StudioProject
): HyperFramesPreflightCheck[] {
  const issues = validateShots(project.shots);
  const contrast = getContrastRatio(project.palette.bg, project.palette.text);
  const durationValid = project.duration > 0;
  const allShadersMapped =
    project.shots.length > 0 &&
    project.shots.every((s) => Boolean(getHyperFramesShader(s.transition).slug));

  return [
    {
      id: 'no-timeline-guard',
      label: '45s Timeout Guard',
      passed: durationValid,
      detail: durationValid
        ? `data-no-timeline + data-duration="${project.duration.toFixed(2)}" locked`
        : 'Duration must be > 0s for HyperFrames frame sources',
    },
    {
      id: 'wcag-contrast',
      label: 'WCAG Caption Contrast',
      passed: contrast >= 4.5,
      detail: `${contrast}:1 (hyperframes check requires >= 4.5:1)`,
    },
    {
      id: 'blank-span-guard',
      label: 'Shot Timeline Continuity',
      passed: issues.length === 0,
      detail:
        issues.length === 0
          ? `${project.shots.length} contiguous shots (0 blank_span overlaps)`
          : `${issues.length} timeline error(s) will fail hyperframes check`,
    },
    {
      id: 'shader-transitions',
      label: 'WebGL Shader Transitions',
      passed: allShadersMapped,
      detail: allShadersMapped
        ? `${project.shots.length}/${project.shots.length} mapped to @hyperframes/shader-transitions`
        : 'Add at least 1 shot to map WebGL shader transitions',
    },
    {
      id: 'air-gap-lock',
      label: 'Air-Gapped Offline Lock',
      passed: project.airGapped,
      detail: project.airGapped
        ? `Pinned v${HYPERFRAMES_VERSION} · Page network blocked · Telemetry off · Vendored Three.js`
        : 'CDN fallback enabled (turn on Air-Gap Lock for strict offline isolation)',
    },
  ];
}

export function computeStoryMetrics(project: StudioProject, story: StoryConfig) {
  const refCpm = project.duration > 0 ? (project.shots.length / project.duration) * 60 : 25;
  const dur = Math.max(5, Number(story.duration) || 60);
  const targetShots = Math.max(4, Math.round((refCpm / 60) * dur));
  const secPerShot = Number((dur / targetShots).toFixed(2));
  const [wpsStr, audioPlan] = (story.audio || '2.6|Fast viral narration').split('|');
  const wps = Number(wpsStr) || 0;
  const targetWords = wps > 0 ? Math.round(dur * wps) : 0;
  const [aspect, resolution] = (story.aspect || '9:16|1080x1920').split('|');

  return {
    refCpm: Number(refCpm.toFixed(1)),
    targetShots,
    secPerShot,
    targetWords,
    audioPlan: audioPlan || 'Custom audio plan',
    aspect: aspect || '9:16',
    resolution: resolution || '1080x1920',
  };
}

export function buildStyleSpecMd(project: StudioProject): string {
  const preset = getActivePreset(project.stylePreset, project.detectedStyleKey);
  const isHf = project.renderTarget === 'hyperframes';
  const cpm =
    project.duration > 0
      ? ((project.shots.length / project.duration) * 60).toFixed(1)
      : '0.0';

  const rows = project.shots
    .map((s) => {
      const shader = getHyperFramesShader(s.transition);
      const transCol = isHf
        ? `${escapeMdCell(s.transition)} (\`${shader.slug}\`)`
        : escapeMdCell(s.transition);
      return `| ${escapeMdCell(s.id)} | ${s.start}–${s.end}s | ${escapeMdCell(s.script)} | ${escapeMdCell(s.seen)} | ${escapeMdCell(s.act)} | ${escapeMdCell(s.camera)} | ${transCol} |`;
    })
    .join('\n');

  const hfContract = isHf
    ? `\n## 2. HyperFrames v${HYPERFRAMES_VERSION} Offline Engine Lock
- **Composition Root:** \`data-composition-id="rea-scene"\` \`data-start="0"\` \`data-width="${project.width}"\` \`data-height="${project.height}"\` \`data-duration="${project.duration.toFixed(2)}"\` \`data-fps="${project.targetFps}"\` \`data-no-timeline\`
- **Frame Source API:** Register Three.js renderer via \`window.__hyperframes.registerFrameSource\` (seek-safe, deterministic PRNG; never use \`Math.random()\` or \`Date.now()\`)
- **Audio Sync:** Use \`data-media-start\` + unique \`id\` on \`<audio>\` / \`<video>\` elements (add \`data-has-audio="true"\` on audio-bearing video clips)
- **Performance Guard:** Avoid heavy \`backdrop-filter\` or large \`filter: blur()\` radii; vendor Three.js & fonts via \`window.__hyperframes.assetUrl("assets/...")\`
- **Network Isolation:** \`HYPERFRAMES_NO_TELEMETRY=1\`, \`DO_NOT_TRACK=1\`, \`PRODUCER_RESTRICT_PAGE_NETWORK=${project.airGapped ? 'true' : 'false'}\`
`
    : '';

  return `# STYLE_SPEC: ${preset.name} (AvEsLuTion — REA Video)
- **Reference File:** \`${project.fileName}\`
- **Render Target:** ${isHf ? `HyperFrames v${HYPERFRAMES_VERSION} Offline Project (Apache-2.0)` : 'Standalone Playwright + FFmpeg'}
- **Format:** ${project.width}x${project.height}, ${project.targetFps} fps, ${project.duration.toFixed(1)}s, ${cpm} cuts/min
- **Audio & Lighting DNA:** ${project.bpm ? project.bpm + ' BPM' : 'Silent'} | ${project.mood} | Key-to-Fill \`${project.contrastRatio}\` | Edge/Flat \`${project.edgeDensity}/${project.flatRatio}\`

## 1. Visual & Shader Lock (Three.js r186)
- **Palette:** BG \`${project.palette.bg}\` | Primary \`${project.palette.primary}\` | Accent \`${project.palette.accent}\` | Text \`${project.palette.text}\`
- **Materials & Post:** ${preset.shader}
- **Lighting Rig:** ${preset.lightingDesc}
- **2D Captions:** ${preset.captions}
${hfContract}
## ${isHf ? '3' : '2'}. Shot-by-Shot Direction Table
| Shot | Time (t) | Script Beat | \`seen\` (3D Props) | \`act\` (Motion) | Camera (\`shot-director\`) | ${isHf ? 'Transition (`@hyperframes/shader-transitions`)' : 'Transition'} |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
${rows}
`;
}

export function buildVideoMd(project: StudioProject): string {
  const preset = getActivePreset(project.stylePreset, project.detectedStyleKey);
  const isHf = project.renderTarget === 'hyperframes';
  const lines = project.shots
    .map((s) => {
      const shaderNote = isHf ? ` | hf_shader: \`${getHyperFramesShader(s.transition).slug}\`` : '';
      return `- **${s.id}** (${s.start}s–${s.end}s) | made~: \`${s.label}\` | camera: ${s.camera} | transition: ${s.transition}${shaderNote} | seen: ${s.seen} | act: ${s.act} | story: ${s.script}`;
    })
    .join('\n');

  return `---
brand: "AvEsLuTion — REA Video"
source: "${project.fileName.replace(/"/g, '\\"')}"
render_target: "${project.renderTarget}"
hyperframes_version: "${isHf ? HYPERFRAMES_VERSION : 'none'}"
air_gapped: ${project.airGapped}
style: "${preset.name.replace(/"/g, '\\"')}"
resolution: "${project.width}x${project.height}"
duration_s: ${project.duration.toFixed(2)}
shots: ${project.shots.length}
bpm: ${project.bpm}
contrast_ratio: "${project.contrastRatio}"
mood: "${project.mood.replace(/"/g, '\\"')}"
---

# VIDEO.md — Offline Forensic Breakdown

## Overview
- **Mood:** ${project.mood}
- **Palette:** BG ${project.palette.bg}, Primary ${project.palette.primary}, Accent ${project.palette.accent}, Text ${project.palette.text}
- **Contact Sheet:** \`refs/sheets/storyboard_contact_sheet.png\`

## Timeline (\`refs/timeline.json\`)
${lines}
`;
}

/**
 * Generates either:
 * 1) A HyperFrames v0.10.4-compliant `index.html` composition (with `data-composition-id`,
 *    `data-no-timeline`, `data-duration`, `window.__hyperframes.registerFrameSource`,
 *    `data-media-start` audio element, deterministic PRNG, and vendored `assetUrl` option), OR
 * 2) A Standalone Playwright + FFmpeg Three.js WebGL `rea_3d_starter.html`.
 */
export function buildStarterHtml(project: StudioProject): string {
  const preset = getActivePreset(project.stylePreset, project.detectedStyleKey);
  const isHf = project.renderTarget === 'hyperframes';
  const cleanShots = project.shots.map(({ thumb: _thumb, ...rest }) => ({
    ...rest,
    ...(isHf ? { shaderTransition: getHyperFramesShader(rest.transition).slug } : {}),
  }));
  const shotsJson = escapeHtmlScript(JSON.stringify(cleanShots, null, 2));
  const paletteJson = escapeHtmlScript(JSON.stringify(project.palette));
  const contrastNum = Math.max(1.5, parseFloat(project.contrastRatio) || 4.0);
  const fillIntensity = Number((2.2 / contrastNum).toFixed(2));
  const totalDur = Math.max(1, Number(project.duration.toFixed(2)));
  const slugId =
    project.fileName
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .toLowerCase() || 'rea-scene';

  const importMapTarget =
    isHf && project.airGapped
      ? './assets/vendor/three.module.min.js'
      : 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

  const bodyAttrs = isHf
    ? ` data-composition-id="${slugId}" data-start="0" data-width="${project.width}" data-height="${project.height}" data-duration="${totalDur}" data-fps="${project.targetFps}" data-no-timeline`
    : '';

  const hfAudioHook = isHf
    ? `\n  <!-- HyperFrames audio graph: always use unique id + data-media-start (never data-playback-start) -->\n  <!-- <audio id="vo-master" src="assets/audio/vo_master.wav" data-media-start="0" data-volume="1.0"></audio> -->`
    : '';

  const hfBridgeCode = isHf
    ? `
// Register seek-safe Three.js frame source with HyperFrames v${HYPERFRAMES_VERSION} (prevents 45s timeline timeout)
const hfBridge = window.__hyperframes || window.__hf;
if (hfBridge && typeof hfBridge.registerFrameSource === 'function') {
  hfBridge.registerFrameSource({
    id: '${slugId}-three',
    seek: async (tSeconds) => {
      window.__renderFrame(tSeconds);
    },
  });
}
`
    : '';

  const hfHudClassNote = isHf
    ? `if (window.__hyperframes || window.__hf || new URLSearchParams(location.search).get('capture') === '1') {\n  document.body.classList.add('capture-mode');\n}`
    : `if (new URLSearchParams(location.search).get('capture') === '1') {\n  document.body.classList.add('capture-mode');\n}`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>AvEsLuTion REA 3D Scene — ${project.fileName.replace(/</g, '&lt;')}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 100%; height: 100%; background: ${project.palette.bg}; color: ${project.palette.text}; font-family: system-ui, -apple-system, sans-serif; overflow: hidden; }
  #stage-root { position: relative; width: 100%; height: 100%; }
  #viewport { width: 100%; height: 100%; display: block; }
  /* Perf guard: no heavy backdrop-filter or large blur radii (keeps 1080p render <10s) */
  #caption {
    position: fixed; left: 8%; right: 8%; bottom: 16%;
    text-align: center; font: 800 clamp(22px, 3.8vw, 52px)/1.18 system-ui, sans-serif;
    color: ${project.palette.text};
    text-shadow: 0 3px 10px rgba(0, 0, 0, 0.85), 0 0 2px #000;
    pointer-events: none; z-index: 10;
  }
  #hud {
    position: fixed; left: 16px; right: 16px; bottom: 16px; z-index: 20;
    display: flex; align-items: center; gap: 12px; padding: 10px 14px;
    background: rgba(15, 23, 42, 0.92);
    border: 1px solid rgba(148, 163, 184, 0.25); border-radius: 10px; color: #f8fafc;
    font: 600 12px ui-monospace, monospace;
  }
  #hud button { background: ${project.palette.primary}; color: #fff; border: 0; border-radius: 6px; padding: 6px 12px; cursor: pointer; font-weight: 700; }
  #hud input[type="range"] { flex: 1; accent-color: ${project.palette.accent}; }
  body.capture-mode #hud { display: none; }
</style>
<script type="importmap">
{
  "imports": {
    "three": "${importMapTarget}"
  }
}
</script>
</head>
<body${bodyAttrs}>
<div id="stage-root"${bodyAttrs}>${hfAudioHook}
  <canvas id="viewport"></canvas>
  <div id="caption"></div>
</div>
<div id="hud">
  <button id="playBtn" type="button">Pause</button>
  <input id="scrubber" type="range" min="0" max="1000" value="0" />
  <span id="readout">0.00s / ${totalDur}s • S01</span>
</div>
<script type="module">
import * as THREE from 'three';

export const META = {
  source: ${escapeHtmlScript(JSON.stringify(project.fileName))},
  renderTarget: ${escapeHtmlScript(JSON.stringify(project.renderTarget))},
  hyperframesVersion: ${escapeHtmlScript(JSON.stringify(isHf ? HYPERFRAMES_VERSION : null))},
  style: ${escapeHtmlScript(JSON.stringify(preset.name))},
  width: ${project.width},
  height: ${project.height},
  fps: ${project.targetFps},
  duration: ${totalDur},
  contrastRatio: ${escapeHtmlScript(JSON.stringify(project.contrastRatio))}
};
export const PALETTE = ${paletteJson};
export const SHOTS = ${shotsJson};

// Deterministic Mulberry32 PRNG (never use unseeded Math.random() or Date.now() in renders)
export function seededRand(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const canvas = document.getElementById('viewport');
const captionEl = document.getElementById('caption');
const readoutEl = document.getElementById('readout');
const scrubberEl = document.getElementById('scrubber');
const playBtn = document.getElementById('playBtn');

${hfHudClassNote}

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;

const scene = new THREE.Scene();
scene.background = new THREE.Color(PALETTE.bg);
scene.fog = new THREE.FogExp2(PALETTE.bg, 0.045);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 100);

// Studio 3-point lighting calibrated to measured Key-to-Fill contrast (${project.contrastRatio})
const hemi = new THREE.HemisphereLight(PALETTE.accent, PALETTE.bg, ${fillIntensity});
scene.add(hemi);

const keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
keyLight.position.set(5, 8, 6);
keyLight.castShadow = true;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(PALETTE.accent, 1.8);
rimLight.position.set(-6, 4, -5);
scene.add(rimLight);

// Ground studio stage & perspective grid
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(40, 40),
  new THREE.MeshStandardMaterial({ color: PALETTE.bg, roughness: 0.78, metalness: 0.12 })
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -1.2;
floor.receiveShadow = true;
scene.add(floor);

const grid = new THREE.GridHelper(28, 28, PALETTE.accent, PALETTE.primary);
grid.position.y = -1.19;
grid.material.opacity = 0.25;
grid.material.transparent = true;
scene.add(grid);

// Hero 3D sculptural assembly (replace with your vendored GLB via window.__hyperframes.assetUrl)
const heroGroup = new THREE.Group();
const coreMesh = new THREE.Mesh(
  new THREE.BoxGeometry(1.5, 1.5, 1.5),
  new THREE.MeshStandardMaterial({ color: PALETTE.primary, roughness: 0.32, metalness: 0.45 })
);
coreMesh.castShadow = true;
heroGroup.add(coreMesh);

const haloRing = new THREE.Mesh(
  new THREE.TorusGeometry(1.55, 0.07, 18, 64),
  new THREE.MeshStandardMaterial({ color: PALETTE.accent, emissive: PALETTE.accent, emissiveIntensity: 0.45, roughness: 0.2 })
);
haloRing.rotation.x = Math.PI * 0.35;
heroGroup.add(haloRing);
scene.add(heroGroup);

// Continuous Centripetal CatmullRomCurve3 camera path across shots (C1 momentum carryover)
const waypoints = (SHOTS.length >= 2 ? SHOTS : [{ camera: 'Dolly-In' }, { camera: 'Orbit' }]).map((s, i) => {
  const angle = (i / Math.max(2, SHOTS.length)) * Math.PI * 1.4 - 0.6;
  const dist = s.camera.includes('Dolly-In') || s.camera.includes('Crash') ? 3.8 : s.camera.includes('Dolly-Out') ? 7.2 : 5.4;
  const height = s.camera.includes('Tilt') ? 2.4 : s.camera.includes('Pedestal') ? 0.5 : 1.4;
  return new THREE.Vector3(Math.sin(angle) * dist, height, Math.cos(angle) * dist);
});
const camCurve = new THREE.CatmullRomCurve3(waypoints, false, 'centripetal');
camCurve.arcLengthDivisions = 1000;

window.__ready = true;
window.__renderFrame = (t) => {
  const clamped = Math.max(0, Math.min(META.duration, t));
  const u = META.duration > 0 ? clamped / META.duration : 0;
  const shot = SHOTS.find((s) => clamped >= s.start && clamped < s.end) || SHOTS[SHOTS.length - 1] || { id: 'S01', script: '', camera: 'Static', start: 0, end: META.duration };
  const localP = Math.min(1, Math.max(0, (clamped - shot.start) / Math.max(0.01, shot.end - shot.start)));

  const pos = camCurve.getPointAt(Math.min(1, Math.max(0, u)));
  camera.position.copy(pos);
  const targetFov = shot.camera.includes('Dolly-In') || shot.camera.includes('Crash') ? 45 - localP * 9 : 45 + Math.sin(localP * Math.PI) * 3;
  camera.fov = targetFov;
  camera.updateProjectionMatrix();
  camera.lookAt(0, 0.15, 0);

  heroGroup.rotation.y = clamped * 0.75;
  heroGroup.position.y = Math.sin(clamped * 2.2) * 0.16;
  haloRing.rotation.z = -clamped * 1.1;

  renderer.render(scene, camera);
  captionEl.textContent = shot.script || '';
  readoutEl.textContent = \`\${clamped.toFixed(2)}s / \${META.duration}s • \${shot.id} • \${shot.camera.split('(')[0].trim()}\`;
  scrubberEl.value = String(Math.round(u * 1000));
};
${hfBridgeCode}
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  window.__renderFrame(curTime);
});

let playing = !document.body.classList.contains('capture-mode');
let curTime = 0;
let lastTs = 0;
playBtn.addEventListener('click', () => { playing = !playing; playBtn.textContent = playing ? 'Pause' : 'Play'; });
scrubberEl.addEventListener('input', (e) => { curTime = (Number(e.target.value) / 1000) * META.duration; window.__renderFrame(curTime); });

function tick(ts) {
  if (!lastTs) lastTs = ts;
  const dt = Math.min(0.1, (ts - lastTs) / 1000);
  lastTs = ts;
  if (playing) {
    curTime = (curTime + dt) % META.duration;
    window.__renderFrame(curTime);
  }
  requestAnimationFrame(tick);
}
window.__renderFrame(0);
if (!document.body.classList.contains('capture-mode')) {
  requestAnimationFrame(tick);
}
<\/script>
</body>
</html>`;
}

export function buildHyperFramesPackageJson(project: StudioProject): string {
  const pkgName =
    project.fileName
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .toLowerCase() || 'aveslution-rea-project';

  return JSON.stringify(
    {
      name: `rea-${pkgName}`,
      version: '1.0.0',
      private: true,
      type: 'module',
      engines: {
        node: `>=${HYPERFRAMES_MIN_NODE}`,
      },
      scripts: {
        'setup:offline': 'bash scripts/setup_offline.sh',
        preview: 'HYPERFRAMES_NO_TELEMETRY=1 DO_NOT_TRACK=1 hyperframes preview',
        play: 'HYPERFRAMES_NO_TELEMETRY=1 DO_NOT_TRACK=1 hyperframes play',
        tts: 'HYPERFRAMES_NO_TELEMETRY=1 hyperframes tts VO_SCRIPT_CLEAN_TEMPLATE.txt',
        transcribe: 'HYPERFRAMES_NO_TELEMETRY=1 hyperframes transcribe assets/audio/vo_master.wav',
        check: 'HYPERFRAMES_NO_TELEMETRY=1 PRODUCER_RESTRICT_PAGE_NETWORK=true hyperframes lint && HYPERFRAMES_NO_TELEMETRY=1 PRODUCER_RESTRICT_PAGE_NETWORK=true hyperframes check',
        snapshot: 'HYPERFRAMES_NO_TELEMETRY=1 PRODUCER_RESTRICT_PAGE_NETWORK=true hyperframes snapshot',
        render: 'bash scripts/render_and_mux.sh',
      },
      dependencies: {
        hyperframes: HYPERFRAMES_VERSION,
        '@hyperframes/shader-transitions': HYPERFRAMES_VERSION,
        three: '0.170.0',
      },
    },
    null,
    2
  );
}

export function buildOfflineSetupSh(project: StudioProject): string {
  return `#!/usr/bin/env bash
set -euo pipefail
# AvEsLuTion — REA Video x HyperFrames v${HYPERFRAMES_VERSION} One-Time Air-Gap Setup
# Requires: Node.js >= ${HYPERFRAMES_MIN_NODE} and FFmpeg >= 5.0

export HYPERFRAMES_NO_TELEMETRY=1
export DO_NOT_TRACK=1

echo "[1/5] Installing pinned local packages (hyperframes@${HYPERFRAMES_VERSION}, three)..."
npm install

echo "[2/5] Permanently disabling PostHog telemetry..."
npx --no-install hyperframes telemetry disable || true

echo "[3/5] Pre-caching chrome-headless-shell locally (~2.3x faster than system Chromium)..."
npx --no-install hyperframes browser ensure

echo "[4/5] Pre-caching local AI models (Kokoro-82M TTS, Parakeet/whisper.cpp, u2net_human_seg)..."
npx --no-install hyperframes models

echo "[5/5] Vendoring Three.js locally into assets/vendor/ for 100% air-gapped renders..."
mkdir -p assets/vendor assets/audio out
cp node_modules/three/build/three.module.min.js assets/vendor/three.module.min.js

echo "Air-gap setup complete! Disconnect from the internet and run: npm run render"
echo "Target format: ${project.width}x${project.height} @ ${project.targetFps}fps (${project.duration.toFixed(1)}s)"
`;
}

export function buildPipelineSh(project: StudioProject): string {
  if (project.renderTarget === 'hyperframes') {
    const netLock = project.airGapped ? 'true' : 'false';
    return `#!/usr/bin/env bash
set -euo pipefail
# AvEsLuTion — REA Video x HyperFrames v${HYPERFRAMES_VERSION} 4-Stage Offline Pipeline
# Skip HeyGen Cloud/Pro ($25/mo) — runs 100% locally via chrome-headless-shell + FFmpeg

export HYPERFRAMES_NO_TELEMETRY=1
export DO_NOT_TRACK=1
export PRODUCER_RESTRICT_PAGE_NETWORK=${netLock}

# STAGE 2 (Optional Gate 1 Audio): Local Kokoro-82M TTS + Parakeet/whisper.cpp word timestamps
if [ -f "VO_SCRIPT_CLEAN.txt" ]; then
  echo "[Stage 2] Synthesizing local Kokoro-82M voiceover + word timestamps..."
  npx --no-install hyperframes tts VO_SCRIPT_CLEAN.txt --output assets/audio/vo_master.wav
  npx --no-install hyperframes transcribe assets/audio/vo_master.wav --output assets/audio/transcript.json
fi

# STAGE 4A: Automated Offline QA Critique Gate (runtime errors, overlap, WCAG contrast, 9:16 safe zones, blank_span)
echo "[Stage 4A] Running HyperFrames lint, check & QA contact-sheet snapshot..."
npx --no-install hyperframes lint index.html
npx --no-install hyperframes check index.html
npx --no-install hyperframes snapshot index.html --output out/qa_contact_sheet.png

# STAGE 4B: GPU-Accelerated Local Render (NVENC / VideoToolbox / AMF / VAAPI / QSV)
# For Docker builds, pass --shm-size=512m and use: npx --no-install hyperframes render --docker
echo "[Stage 4B] Rendering ${project.width}x${project.height} @ ${project.targetFps}fps via GPU..."
mkdir -p out
npx --no-install hyperframes render index.html --gpu --output out/final_video.mp4

echo "Done! Preview or tweak locally anytime via: npm run preview (port 3002)"
`;
  }

  return `#!/usr/bin/env bash
set -euo pipefail
# AvEsLuTion — REA Video Standalone Playwright + FFmpeg mux script
FPS=${project.targetFps}
WIDTH=${project.width}
HEIGHT=${project.height}

mkdir -p out
ffmpeg -y -framerate "$FPS" -i out/frames/frame_%05d.png -i assets/audio/master_mix.wav \\
  -vf "scale=\${WIDTH}:\${HEIGHT}:flags=lanczos" \\
  -c:v libx264 -crf 18 -pix_fmt yuv420p -c:a aac -b:a 192k -shortest \\
  out/final_video.mp4
echo "Rendered out/final_video.mp4 (\${WIDTH}x\${HEIGHT} @ \${FPS}fps)"
`;
}

export function buildNewStoryPrompt(project: StudioProject, story: StoryConfig): string {
  const preset = getActivePreset(project.stylePreset, project.detectedStyleKey);
  const isHf = project.renderTarget === 'hyperframes';
  const metrics = computeStoryMetrics(project, story);
  const topic = story.topic.trim() || 'Untitled 3D Story';
  const hook = story.hook.trim();
  const notes = story.notes.trim();
  const cont = CONTINUITY_MODES[story.continuity] || CONTINUITY_MODES.spline_momentum;

  const camSet =
    [...new Set(project.shots.map((x) => x.camera))].slice(0, 6).join(', ') ||
    'Dolly-In, Truck, Orbit, Crash Zoom';
  const transSet =
    [...new Set(project.shots.map((x) => x.transition))].slice(0, 5).join(', ') ||
    'Match-on-Action, Whip-Pan Blur, Dolly-Through';
  const shaderSet = [
    ...new Set(project.shots.map((x) => getHyperFramesShader(x.transition).slug)),
  ].join(', ');

  const modeStep = isHf
    ? story.agent === 'demo_first'
      ? `Build a 12-second HyperFrames v${HYPERFRAMES_VERSION} QA clip first, run \`npx hyperframes check && npx hyperframes snapshot\`, verify against \`refs/sheets/storyboard_contact_sheet.png\`, then extend to full duration and run \`npx hyperframes render --gpu\`.`
      : `Build the offline HyperFrames v${HYPERFRAMES_VERSION} composition (\`index.html\` + Three.js \`registerFrameSource\` + \`@hyperframes/shader-transitions\`), run \`npx hyperframes lint && npx hyperframes check && npx hyperframes snapshot\` to verify zero overlaps/WCAG/safe-zone/blank_span issues, then render via \`npx hyperframes render --gpu\`.`
    : story.agent === 'demo_first'
    ? 'Build a 12-second QA demo first, verify frames against `refs/sheets/storyboard_contact_sheet.png`, then extend to full duration.'
    : story.agent === 'general'
    ? 'Deliver: (1) single-file deterministic Three.js HTML scene (`window.__renderFrame(t)`), and (2) FFmpeg render + VO mux commands.'
    : 'Use `threejs-skills` (`three@0.186`), `shot-director`, and `webapp-testing` to build the full deterministic Three.js scene, run a 2 fps Playwright QA contact-sheet critique against `refs/sheets/storyboard_contact_sheet.png`, fix defects, then render full frames and mux with the VO audio into MP4.';

  const gate1TtsHint = isHf
    ? ` (ready for offline Kokoro-82M TTS via \`npx hyperframes tts VO_SCRIPT_CLEAN.txt && npx hyperframes transcribe\`)`
    : ` (ready to paste directly into ElevenLabs / TTS)`;

  const voGateSection =
    story.voGate === 'vo_only'
      ? `## MANDATORY GATE 1 — CLEAN VOICEOVER SCRIPT FIRST (DO NOT WRITE 3D CODE YET)
1. Output **\`VO_SCRIPT_CLEAN.txt\`**: 100% pure spoken narration ONLY (~${metrics.targetWords || 130} words for ${story.duration}s, ${story.lang}). Strictly NO timestamps, NO shot numbers, NO [SFX] tags, NO stage directions${gate1TtsHint}.
2. Output **\`VO_TIMED_BEAT_SHEET.md\`**: Map each spoken line to exact estimated timestamps, \`seen\` 3D props, \`act\` motion, \`shot-director\` camera move, and connecting camera bridge.
3. **STOP HERE** and wait for my approval (and optional local audio timing) before generating any 3D code.`
      : story.voGate === 'video_from_vo'
      ? `## GATE 2 — BUILD 3D VIDEO LOCKED TO APPROVED VOICEOVER
Use the approved clean VO script (or attached \`vo_master.wav\` + \`transcript.json\` word timestamps) in the Notes below as the master clock. Sync every shot cut, caption pop, and camera bridge to exact spoken beat timestamps.`
      : `## MANDATORY 2-GATE WORKFLOW (CLEAN VO SCRIPT FIRST, THEN 3D VIDEO)
### GATE 1 — GENERATE CLEAN VO SCRIPT & STOP FOR APPROVAL
Before writing ANY 3D code:
1. Write **\`VO_SCRIPT_CLEAN.txt\`**: 100% clean spoken narration ONLY (~${metrics.targetWords || 130} words for ${story.duration}s in ${story.lang}). Zero timestamps, zero scene labels, zero bracketed [SFX] or camera cues${gate1TtsHint}.
2. Write **\`VO_TIMED_BEAT_SHEET.md\`**: Table linking each spoken sentence to its timestamp window, 3D scene (\`seen\`), motion (\`act\`), camera move, and connecting camera bridge.
3. **STOP AND ASK FOR MY APPROVAL** (so I can confirm the script or run offline Kokoro-82M TTS + Parakeet/whisper.cpp transcription).

### GATE 2 — BUILD 3D VIDEO (ONLY AFTER I APPROVE GATE 1)
Once I reply "Approved" (or attach the VO audio/transcript), lock all shot timings to the approved VO and execute the 3D-code build below.`;

  const hfExecutionBlock = isHf
    ? `- **Render Target:** HyperFrames v${HYPERFRAMES_VERSION} Offline Project (Apache-2.0, zero cloud credits)
- **Mandatory Authoring Contract:**
  1. Set \`data-composition-id\`, \`data-start="0"\`, \`data-width\`, \`data-height\`, \`data-duration\`, \`data-fps\`, AND \`data-no-timeline\` on the root composition (prevents the 45-second \`window.__timelines\` timeout trap).
  2. Register Three.js via \`window.__hyperframes.registerFrameSource\` + deterministic \`window.__renderFrame(t)\` with seeded PRNG (no unseeded \`Math.random()\` or \`Date.now()\`).
  3. Wire audio with unique \`id\` + \`data-media-start\` (never \`data-playback-start\`); mark audio-bearing video with \`data-has-audio="true"\`.
  4. Map shot transitions to \`@hyperframes/shader-transitions\` WebGL shaders: \`${shaderSet || 'cinematic-zoom, whip-pan, cross-warp-morph'}\`.
  5. Avoid heavy \`backdrop-filter\` or large \`filter: blur()\` radii; vendor Three.js & fonts via \`window.__hyperframes.assetUrl("assets/...")\`.
  6. Run offline QA & render with \`HYPERFRAMES_NO_TELEMETRY=1 PRODUCER_RESTRICT_PAGE_NETWORK=${project.airGapped ? 'true' : 'false'}\`: \`npx hyperframes lint && npx hyperframes check && npx hyperframes snapshot && npx hyperframes render --gpu\`.`
    : `- **Render Target:** Standalone Playwright + FFmpeg
- **Deterministic Contract:** Render purely from timestamp \`t\` via \`window.__renderFrame(t)\`.`;

  const packContentsDesc = isHf
    ? '`index.html` (HyperFrames v' + HYPERFRAMES_VERSION + ' composition), `package.json`, `scripts/setup_offline.sh`, `scripts/render_and_mux.sh`, `spec/STYLE_SPEC.md`, `VIDEO.md`, `refs/sheets/storyboard_contact_sheet.png`, and `refs/timeline.json`'
    : '`spec/STYLE_SPEC.md`, `VIDEO.md`, `refs/sheets/storyboard_contact_sheet.png`, `refs/timeline.json`, and `src/rea_3d_starter.html`';

  return `I have attached my AvEsLuTion REA Video style pack (\`rea_style_pack.zip\`, containing ${packContentsDesc}).

## OBJECTIVE: NEW STORY IN 1-OF-1 LOCKED REFERENCE STYLE
Create a **brand-new video** on the topic below while keeping the visual look, lighting, pacing, camera language, and smooth editing rhythm **1-of-1 identical** to \`${project.fileName}\`. Replace 100% of the reference story — keep 100% of the visual DNA.

${voGateSection}

## 1. NEW STORY BRIEF
- **Topic / Title:** ${topic}
- **Target Duration:** ${story.duration}s (${metrics.targetShots} shots @ ~${metrics.secPerShot}s/shot, matching ref ${metrics.refCpm} CPM)
- **Clean VO Budget:** ${metrics.targetWords ? `~${metrics.targetWords} spoken words (${metrics.audioPlan})` : metrics.audioPlan}
- **Format:** ${metrics.aspect} (${metrics.resolution}) @ ${project.targetFps} fps
- **Language & Captions:** ${story.lang}
- **Tone & Pacing:** ${story.tone}
- **0–3s Hook:** ${hook || "Design an immediate 0–3s visual + curiosity hook matching the reference's opening energy."}
${notes ? `- **Approved VO / Story Beats / Facts:** ${notes}\n` : ''}
## 2. LOCKED STYLE DNA (FROM ATTACHED PACK)
- **Archetype / Shader:** ${preset.name} — ${preset.shader}
- **Color Palette:** BG \`${project.palette.bg}\` | Primary \`${project.palette.primary}\` | Accent \`${project.palette.accent}\` | Text \`${project.palette.text}\`
- **Lighting & Contrast:** ${project.mood} | Key-to-Fill \`${project.contrastRatio}\`
- **Camera Vocabulary (\`shot-director\`):** ${camSet}
- **Connecting Bridges:** ${transSet}${isHf ? ` (HyperFrames WebGL shaders: \`${shaderSet || 'cinematic-zoom, whip-pan'}\`)` : ''}
- **2D Captions:** ${preset.captions}
- **Audio BPM:** ${project.bpm ? project.bpm + ' BPM' : 'Custom'}

## 3. SMOOTH SCENE TRANSITION & CAMERA CONTINUITY LAWS (NO RAGGED TELEPORT CUTS)
- **Active Continuity Mode:** ${cont.name}
- **Mandatory Connecting Camera Rule:** ${cont.rule}
- **Three.js Continuity Checklist:**
  1. Use \`THREE.CatmullRomCurve3(waypoints, false, 'centripetal')\` + \`getPointAt(u)\` for smooth multi-shot camera & \`lookAt\` splines.
  2. Enforce **C1 velocity handoff** across shot cuts (exit motion vector of Shot N continues into Shot N+1).
  3. Anchor \`lookAt\` eye-trace on the same screen-space zone across transitions and obey the 180-degree spatial axis rule.
  4. Apply smooth \`MathUtils.smootherstep\` FOV ramps + \`camera.updateProjectionMatrix()\` and 180°/360° sub-frame shutter blur on whip-pans/portals.

## 4. TECHNICAL EXECUTION RULES (GATE 2)
- **3D Engine & Assets:** ${story.engine}
${hfExecutionBlock}
- **Workflow:** ${modeStep}
`;
}

export function getExportFiles(
  project: StudioProject
): Record<ExportFileKey, { name: string; content: string; mime: string }> {
  const isHf = project.renderTarget === 'hyperframes';
  return {
    styleSpec: { name: 'STYLE_SPEC.md', content: buildStyleSpecMd(project), mime: 'text/markdown' },
    videoMd: { name: 'VIDEO.md', content: buildVideoMd(project), mime: 'text/markdown' },
    starterHtml: {
      name: isHf ? 'index.html' : 'rea_3d_starter.html',
      content: buildStarterHtml(project),
      mime: 'text/html',
    },
    pipelineSh: {
      name: 'render_and_mux.sh',
      content: buildPipelineSh(project),
      mime: 'text/x-shellscript',
    },
    hyperframesPkg: {
      name: 'package.json',
      content: buildHyperFramesPackageJson(project),
      mime: 'application/json',
    },
    offlineSetupSh: {
      name: 'setup_offline.sh',
      content: buildOfflineSetupSh(project),
      mime: 'text/x-shellscript',
    },
  };
}

// --- ZERO-DEPENDENCY STORE-MODE ZIP WRITER + STORE & DEFLATE ZIP READER ---

const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export interface ZipEntryInput {
  name: string;
  data: string | Uint8Array;
}

export function createZipBytes(entries: ZipEntryInput[]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const { name, data } of entries) {
    const nameBytes = enc.encode(name);
    const body = data instanceof Uint8Array ? data : enc.encode(data);
    const crc = crc32(body);

    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);
    lh.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lh.setUint16(8, 0, true); // Store
    lh.setUint32(14, crc, true);
    lh.setUint32(18, body.length, true);
    lh.setUint32(22, body.length, true);
    lh.setUint16(26, nameBytes.length, true);
    parts.push(new Uint8Array(lh.buffer), nameBytes, body);

    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true);
    ch.setUint16(4, 20, true);
    ch.setUint16(6, 20, true);
    ch.setUint16(8, 0x0800, true);
    ch.setUint16(10, 0, true);
    ch.setUint32(16, crc, true);
    ch.setUint32(20, body.length, true);
    ch.setUint32(24, body.length, true);
    ch.setUint16(28, nameBytes.length, true);
    ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), nameBytes);

    offset += 30 + nameBytes.length + body.length;
  }

  const cdSize = central.reduce((a, b) => a + b.length, 0);
  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0, 0x06054b50, true);
  eocd.setUint16(8, entries.length, true);
  eocd.setUint16(10, entries.length, true);
  eocd.setUint32(12, cdSize, true);
  eocd.setUint32(16, offset, true);

  const all = [...parts, ...central, new Uint8Array(eocd.buffer)];
  const totalLen = all.reduce((a, b) => a + b.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const chunk of all) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out;
}

export function createZipBlob(entries: ZipEntryInput[]): Blob {
  const bytes = createZipBytes(entries);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer], { type: 'application/zip' });
}

export function buildPackZipEntries(
  project: StudioProject,
  story: StoryConfig,
  contactSheetPngBytes: Uint8Array
): ZipEntryInput[] {
  const files = getExportFiles(project);
  const isHf = project.renderTarget === 'hyperframes';

  const baseEntries: ZipEntryInput[] = [
    { name: 'spec/STYLE_SPEC.md', data: files.styleSpec.content },
    { name: 'VIDEO.md', data: files.videoMd.content },
    { name: 'refs/sheets/storyboard_contact_sheet.png', data: contactSheetPngBytes },
    { name: 'refs/timeline.json', data: buildTimelineManifestJson(project, story) },
    {
      name: isHf ? 'index.html' : 'src/rea_3d_starter.html',
      data: files.starterHtml.content,
    },
    { name: 'scripts/render_and_mux.sh', data: files.pipelineSh.content },
    { name: 'NEW_STORY_PROMPT.md', data: buildNewStoryPrompt(project, story) },
    {
      name: 'VO_SCRIPT_CLEAN_TEMPLATE.txt',
      data: isHf
        ? 'Paste your approved Gate 1 clean spoken narration here (zero timestamps, zero [SFX] tags), then save as VO_SCRIPT_CLEAN.txt and run: npm run render\n'
        : 'Paste your approved Gate 1 clean spoken narration here (zero timestamps, zero [SFX] tags) before running TTS / Gate 2 3D render.\n',
    },
  ];

  if (isHf) {
    baseEntries.push(
      { name: 'package.json', data: files.hyperframesPkg.content },
      { name: 'scripts/setup_offline.sh', data: files.offlineSetupSh.content }
    );
  }

  return baseEntries;
}

async function inflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    const copy = new Uint8Array(compressed.byteLength);
    copy.set(compressed);
    writer.write(copy);
    writer.close();
    const reader = ds.readable.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.length;
    }
    const result = new Uint8Array(total);
    let pos = 0;
    for (const c of chunks) {
      result.set(c, pos);
      pos += c.length;
    }
    return result;
  }
  throw new Error('Deflate decompression is not supported in this runtime.');
}

export interface ParsedZipPack {
  fileName: string;
  width: number;
  height: number;
  duration: number;
  targetFps: number;
  bpm: number;
  mood: string;
  contrastRatio: string;
  edgeDensity: number;
  flatRatio: number;
  detectedStyleKey: StylePresetKey;
  renderTarget: RenderTarget;
  airGapped: boolean;
  palette: PaletteColors;
  shots: ShotItem[];
  story?: Partial<StoryConfig>;
}

/**
 * Parses a ZIP archive via its Central Directory (supporting BOTH Store=0 and Deflate=8,
 * as well as data-descriptor ZIPs created by macOS Finder, Windows Explorer, and Python).
 */
export async function parseZipArchive(bytes: Uint8Array): Promise<Record<string, Uint8Array>> {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dec = new TextDecoder();

  let eocdPos = -1;
  const searchStart = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= searchStart; i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos < 0) {
    throw new Error('Invalid ZIP file: End of Central Directory not found.');
  }

  const totalEntries = dv.getUint16(eocdPos + 10, true);
  const cdOffset = dv.getUint32(eocdPos + 16, true);

  const files: Record<string, Uint8Array> = {};
  let pos = cdOffset;

  for (let i = 0; i < totalEntries; i++) {
    if (pos + 46 > bytes.length || dv.getUint32(pos, true) !== 0x02014b50) break;
    const compMethod = dv.getUint16(pos + 10, true);
    const compSize = dv.getUint32(pos + 20, true);
    const nameLen = dv.getUint16(pos + 28, true);
    const extraLen = dv.getUint16(pos + 30, true);
    const commentLen = dv.getUint16(pos + 32, true);
    const localOffset = dv.getUint32(pos + 42, true);

    const name = dec.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith('/')) continue;
    if (localOffset + 30 > bytes.length || dv.getUint32(localOffset, true) !== 0x04034b50) {
      continue;
    }

    const lhNameLen = dv.getUint16(localOffset + 26, true);
    const lhExtraLen = dv.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + lhNameLen + lhExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compSize);

    if (compMethod === 0) {
      files[name] = rawSlice;
    } else if (compMethod === 8) {
      files[name] = await inflateRaw(rawSlice);
    }
  }

  return files;
}

export function buildTimelineManifestJson(project: StudioProject, story: StoryConfig): string {
  const preset = getActivePreset(project.stylePreset, project.detectedStyleKey);
  return JSON.stringify(
    {
      schemaVersion: 3,
      fileName: project.fileName,
      renderTarget: project.renderTarget,
      hyperframesVersion: project.renderTarget === 'hyperframes' ? HYPERFRAMES_VERSION : null,
      airGapped: project.airGapped,
      style: preset.name,
      detectedStyleKey: project.detectedStyleKey,
      width: project.width,
      height: project.height,
      duration: project.duration,
      targetFps: project.targetFps,
      bpm: project.bpm,
      mood: project.mood,
      contrastRatio: project.contrastRatio,
      edgeDensity: project.edgeDensity,
      flatRatio: project.flatRatio,
      palette: project.palette,
      shots: project.shots.map((s) => ({
        ...s,
        shaderTransition: getHyperFramesShader(s.transition).slug,
      })),
      story,
    },
    null,
    2
  );
}

export async function parseStylePackZip(
  bytes: Uint8Array,
  fallbackName = 'imported_pack.zip'
): Promise<ParsedZipPack> {
  const files = await parseZipArchive(bytes);
  const timelineKey = Object.keys(files).find((k) => k.endsWith('timeline.json'));
  if (!timelineKey) {
    throw new Error('Could not find refs/timeline.json inside ZIP archive.');
  }

  const dec = new TextDecoder();
  const parsed = JSON.parse(dec.decode(files[timelineKey]));

  const width = Number(parsed.width) || 1080;
  const height = Number(parsed.height) || 1920;
  const duration = Number(parsed.duration) || 12;
  const bpm = Number(parsed.bpm) || 0;
  const shots: ShotItem[] = Array.isArray(parsed.shots)
    ? parsed.shots.map((s: Partial<ShotItem>, i: number) => ({
        id: s.id || 'S' + String(i + 1).padStart(2, '0'),
        start: Number(s.start) || 0,
        end: Number(s.end) || Number(s.start || 0) + 2,
        script: s.script || `Beat ${i + 1}`,
        seen: s.seen || '3D hero subject + environment',
        act: s.act || 'Continuous motion',
        camera: s.camera || 'Static Lock (FOV 45)',
        label: s.label || 'cg_3d',
        transition: s.transition || 'Match-on-Action (C1 Velocity Carryover)',
        thumb: s.thumb || '',
      }))
    : [];

  const validStyleKeys: StylePresetKey[] = ['rick', 'vox', 'pixel', 'roblox', 'zack', 'fern'];
  const detectedStyleKey: StylePresetKey = validStyleKeys.includes(parsed.detectedStyleKey)
    ? parsed.detectedStyleKey
    : autoClassifyStyle(width, height, duration, shots.length, 95, bpm);

  const renderTarget: RenderTarget =
    parsed.renderTarget === 'standalone' ? 'standalone' : 'hyperframes';

  return {
    fileName: parsed.fileName || fallbackName,
    width,
    height,
    duration,
    targetFps: Number(parsed.targetFps) || 30,
    bpm,
    mood: parsed.mood || 'High-Contrast Studio',
    contrastRatio: parsed.contrastRatio || '4.2:1',
    edgeDensity: Number(parsed.edgeDensity) || 0.14,
    flatRatio: Number(parsed.flatRatio) || 0.4,
    detectedStyleKey,
    renderTarget,
    airGapped: typeof parsed.airGapped === 'boolean' ? parsed.airGapped : true,
    palette: {
      bg: parsed.palette?.bg || '#0f172a',
      primary: parsed.palette?.primary || '#2563eb',
      accent: parsed.palette?.accent || '#60a5fa',
      text: parsed.palette?.text || '#f8fafc',
    },
    shots,
    story: parsed.story,
  };
}
