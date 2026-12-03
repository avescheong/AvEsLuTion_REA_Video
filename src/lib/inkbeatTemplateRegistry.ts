/**
 * Offline Vite ?raw Engine Vault for the Inkbeat 3D Toon Dual Backend
 * (Offline Python 3D Toon Engine + QA scripts + Remotion 4 / React Three Fiber Core).
 * Zero network requests at runtime.
 */
import inkbeatRenderPy from '../templates/engine_inkbeat_py/inkbeat_render.py?raw';
import buildAudioPy from '../templates/engine_inkbeat_py/build_audio.py?raw';
import planSrcReferencePy from '../templates/engine_inkbeat_py/plan_src.py?raw';
import planReferenceJson from '../templates/engine_inkbeat_py/plan.json?raw';
import flickerPy from '../templates/engine_inkbeat_py/scripts/flicker.py?raw';
import analyzePacingPy from '../templates/engine_inkbeat_py/scripts/analyze_pacing.py?raw';
import gpuLockPy from '../templates/engine_inkbeat_py/scripts/gpu_lock.py?raw';
import voScriptRefTxt from '../templates/engine_inkbeat_py/vo/script.txt?raw';
import voTimingsRefJson from '../templates/engine_inkbeat_py/vo/timings.json?raw';

import r3fPackageJson from '../templates/engine_inkbeat_r3f/package.json?raw';
import r3fTsconfigJson from '../templates/engine_inkbeat_r3f/tsconfig.json?raw';
import character3dTsx from '../templates/engine_inkbeat_r3f/inkbeat/character/Character3D.tsx?raw';
import handPropsTsx from '../templates/engine_inkbeat_r3f/inkbeat/character/handProps.tsx?raw';
import inkedTsx from '../templates/engine_inkbeat_r3f/inkbeat/character/Inked.tsx?raw';
import captionsTsx from '../templates/engine_inkbeat_r3f/inkbeat/core/captions.tsx?raw';
import castLightTsx from '../templates/engine_inkbeat_r3f/inkbeat/core/castLight.tsx?raw';
import frameTsx from '../templates/engine_inkbeat_r3f/inkbeat/core/frame.tsx?raw';
import kitTsx from '../templates/engine_inkbeat_r3f/inkbeat/core/kit.tsx?raw';
import liquidTsx from '../templates/engine_inkbeat_r3f/inkbeat/core/liquid.tsx?raw';
import viewTsx from '../templates/engine_inkbeat_r3f/inkbeat/core/View.tsx?raw';
import lookRigTsx from '../templates/engine_inkbeat_r3f/inkbeat/lookdev/LookRig.tsx?raw';
import matComponentsTsx from '../templates/engine_inkbeat_r3f/inkbeat/mat/components.tsx?raw';
import matGlowTsx from '../templates/engine_inkbeat_r3f/inkbeat/mat/glow.tsx?raw';
import matSkyTsx from '../templates/engine_inkbeat_r3f/inkbeat/mat/sky.tsx?raw';
import postFxTsx from '../templates/engine_inkbeat_r3f/inkbeat/post/PostFX.tsx?raw';

export const INKBEAT_PYTHON_TEMPLATES: Record<string, string> = {
  'inkbeat_render.py': inkbeatRenderPy,
  'build_audio.py': buildAudioPy,
  'scripts/flicker.py': flickerPy,
  'scripts/analyze_pacing.py': analyzePacingPy,
  'scripts/gpu_lock.py': gpuLockPy,
};

export const INKBEAT_REFERENCE_SAMPLE: Record<string, string> = {
  'plan/plan_src.reference.py': planSrcReferencePy,
  'plan/plan.reference.json': planReferenceJson,
  'vo/script.reference.txt': voScriptRefTxt,
  'vo/timings.reference.json': voTimingsRefJson,
};

export const INKBEAT_R3F_TEMPLATES: Record<string, string> = {
  'package.json': r3fPackageJson,
  'tsconfig.json': r3fTsconfigJson,
  'src/inkbeat/character/Character3D.tsx': character3dTsx,
  'src/inkbeat/character/handProps.tsx': handPropsTsx,
  'src/inkbeat/character/Inked.tsx': inkedTsx,
  'src/inkbeat/core/captions.tsx': captionsTsx,
  'src/inkbeat/core/castLight.tsx': castLightTsx,
  'src/inkbeat/core/frame.tsx': frameTsx,
  'src/inkbeat/core/kit.tsx': kitTsx,
  'src/inkbeat/core/liquid.tsx': liquidTsx,
  'src/inkbeat/core/View.tsx': viewTsx,
  'src/inkbeat/lookdev/LookRig.tsx': lookRigTsx,
  'src/inkbeat/mat/components.tsx': matComponentsTsx,
  'src/inkbeat/mat/glow.tsx': matGlowTsx,
  'src/inkbeat/mat/sky.tsx': matSkyTsx,
  'src/inkbeat/post/PostFX.tsx': postFxTsx,
};

export const INKBEAT_DUAL_TEMPLATES: Record<string, string> = {
  ...INKBEAT_PYTHON_TEMPLATES,
  ...INKBEAT_R3F_TEMPLATES,
};

export const INKBEAT_CORE_REQUIRED_FILES = [
  'inkbeat_render.py',
  'build_audio.py',
  'scripts/flicker.py',
  'scripts/analyze_pacing.py',
  'scripts/gpu_lock.py',
  'src/inkbeat/core/View.tsx',
  'src/inkbeat/post/PostFX.tsx',
  'src/inkbeat/character/Character3D.tsx',
] as const;
