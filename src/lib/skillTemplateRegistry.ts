/**
 * Offline Vite ?raw Engine Vault for the 14 generalized v4.3 Python engines.
 * Bundled directly into the client build (~48 KB raw / ~14 KB gzipped) with zero network calls.
 */
import styleLoaderPy from '../templates/engine_v43/style_loader.py?raw';
import referenceScoutPy from '../templates/engine_v43/reference_scout.py?raw';
import alphaCleanPy from '../templates/engine_v43/alpha_clean.py?raw';
import cinemaFxPy from '../templates/engine_v43/cinema_fx.py?raw';
import audioEnginePy from '../templates/engine_v43/audio_engine.py?raw';
import enginePy from '../templates/engine_v43/engine.py?raw';
import storyboardCompilerPy from '../templates/engine_v43/storyboard_compiler.py?raw';
import assetPlannerPy from '../templates/engine_v43/asset_planner.py?raw';
import captionEnginePy from '../templates/engine_v43/caption_engine.py?raw';
import ttsBridgePy from '../templates/engine_v43/tts_bridge.py?raw';
import transitionFxPy from '../templates/engine_v43/transition_fx.py?raw';
import qaAuditorPy from '../templates/engine_v43/qa_auditor.py?raw';
import contactSheetPy from '../templates/engine_v43/contact_sheet.py?raw';
import batchRunnerPy from '../templates/engine_v43/batch_runner.py?raw';

export const ENGINE_V43_TEMPLATES: Record<string, string> = {
  'style_loader.py': styleLoaderPy,
  'reference_scout.py': referenceScoutPy,
  'alpha_clean.py': alphaCleanPy,
  'cinema_fx.py': cinemaFxPy,
  'audio_engine.py': audioEnginePy,
  'engine.py': enginePy,
  'storyboard_compiler.py': storyboardCompilerPy,
  'asset_planner.py': assetPlannerPy,
  'caption_engine.py': captionEnginePy,
  'tts_bridge.py': ttsBridgePy,
  'transition_fx.py': transitionFxPy,
  'qa_auditor.py': qaAuditorPy,
  'contact_sheet.py': contactSheetPy,
  'batch_runner.py': batchRunnerPy,
};

export const ENGINE_V43_FILE_NAMES = Object.keys(ENGINE_V43_TEMPLATES);
