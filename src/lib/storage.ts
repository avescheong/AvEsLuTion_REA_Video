import { StoryConfig, StudioProject } from '../types/studio';

const PROJECT_KEY = 'aveslution_rea_project_v2';
const STORY_KEY = 'aveslution_rea_story_v2';
const THEME_KEY = 'aveslution_rea_theme_v2';

export function loadSavedTheme(): 'light' | 'dark' {
  try {
    const val = localStorage.getItem(THEME_KEY);
    if (val === 'dark' || val === 'light') return val;
  } catch {
    // ignore storage errors
  }
  return 'light';
}

export function saveTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}

export function loadSavedProject(): StudioProject | null {
  try {
    const raw = localStorage.getItem(PROJECT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StudioProject>;
    if (parsed && typeof parsed.fileName === 'string' && Array.isArray(parsed.shots)) {
      return {
        ...(parsed as StudioProject),
        detectedProductionMode:
          parsed.detectedProductionMode === 'parallax_25d' ||
          parsed.detectedProductionMode === 'hybrid_3d_2d'
            ? parsed.detectedProductionMode
            : 'pure_3d',
        productionMode:
          parsed.productionMode === 'parallax_25d' ||
          parsed.productionMode === 'hybrid_3d_2d' ||
          parsed.productionMode === 'pure_3d'
            ? parsed.productionMode
            : 'auto',
        detectedSoundGrammar:
          parsed.detectedSoundGrammar === 'zero_music_sfx' ||
          parsed.detectedSoundGrammar === 'ambient_doc'
            ? parsed.detectedSoundGrammar
            : 'beat_synced_bgm',
        soundGrammar:
          parsed.soundGrammar === 'zero_music_sfx' ||
          parsed.soundGrammar === 'beat_synced_bgm' ||
          parsed.soundGrammar === 'ambient_doc'
            ? parsed.soundGrammar
            : 'auto',
        renderTarget: parsed.renderTarget === 'standalone' ? 'standalone' : 'hyperframes',
        airGapped: typeof parsed.airGapped === 'boolean' ? parsed.airGapped : true,
      };
    }
  } catch {
    // ignore corrupted storage
  }
  return null;
}

export function saveProject(project: StudioProject): void {
  try {
    // Keep storage footprint clean by omitting oversized inline thumbs if quota exceeded
    localStorage.setItem(PROJECT_KEY, JSON.stringify(project));
  } catch {
    try {
      const compact: StudioProject = {
        ...project,
        shots: project.shots.map((s) => ({ ...s, thumb: s.thumb.slice(0, 65000) })),
      };
      localStorage.setItem(PROJECT_KEY, JSON.stringify(compact));
    } catch {
      // ignore quota errors gracefully
    }
  }
}

export function loadSavedStory(): StoryConfig | null {
  try {
    const raw = localStorage.getItem(STORY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoryConfig;
    if (parsed && typeof parsed.topic === 'string') {
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveStory(story: StoryConfig): void {
  try {
    localStorage.setItem(STORY_KEY, JSON.stringify(story));
  } catch {
    // ignore
  }
}

export function clearSavedStudioState(): void {
  try {
    localStorage.removeItem(PROJECT_KEY);
    localStorage.removeItem(STORY_KEY);
  } catch {
    // ignore
  }
}
