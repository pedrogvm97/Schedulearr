export interface SubtitleAppearance {
  fontSize: 'small' | 'medium' | 'large' | 'xlarge' | 'massive';
  fontWeight: 'normal' | 'bold' | 'heavy';
  backdrop: 'translucent' | 'solid' | 'shadow';
  highlightColor: 'amber' | 'emerald' | 'white' | 'sky';
  position: 'bottom' | 'top';
}

export const DEFAULT_SUBTITLE_APPEARANCE: SubtitleAppearance = {
  fontSize: 'large',
  fontWeight: 'bold',
  backdrop: 'translucent',
  highlightColor: 'white',
  position: 'bottom',
};

const STORAGE_KEY = 'schedulearr_subtitle_appearance';

export function getStoredSubtitleAppearance(): SubtitleAppearance {
  if (typeof window === 'undefined') return DEFAULT_SUBTITLE_APPEARANCE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SUBTITLE_APPEARANCE;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SUBTITLE_APPEARANCE, ...parsed };
  } catch {
    return DEFAULT_SUBTITLE_APPEARANCE;
  }
}

export function applySubtitleCssVariables(cfg: SubtitleAppearance): void {
  if (typeof document === 'undefined') return;
  const sizeMap: Record<SubtitleAppearance['fontSize'], string> = {
    small: '1rem',
    medium: '1.25rem',
    large: '1.5rem',
    xlarge: '1.85rem',
    massive: '2.25rem',
  };
  const weightMap: Record<SubtitleAppearance['fontWeight'], string> = {
    normal: '500',
    bold: '700',
    heavy: '800',
  };
  const bgMap: Record<SubtitleAppearance['backdrop'], string> = {
    translucent: 'rgba(11, 13, 16, 0.78)',
    solid: 'rgba(11, 13, 16, 0.96)',
    shadow: 'transparent',
  };
  const colorMap: Record<SubtitleAppearance['highlightColor'], string> = {
    amber: '#fcd34d',
    emerald: '#34d399',
    white: '#ffffff',
    sky: '#7dd3fc',
  };

  const root = document.documentElement;
  root.style.setProperty('--sub-font-size', sizeMap[cfg.fontSize] || '1.5rem');
  root.style.setProperty('--sub-font-weight', weightMap[cfg.fontWeight] || '700');
  root.style.setProperty('--sub-bg-color', bgMap[cfg.backdrop] || 'rgba(11, 13, 16, 0.78)');
  root.style.setProperty('--sub-text-color', colorMap[cfg.highlightColor] || '#ffffff');

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
    window.dispatchEvent(new Event('schedulearr-subtitles-changed'));
  } catch {
    // ignore storage quota errors
  }
}

export function subtitleAppearanceClasses(cfg: SubtitleAppearance): {
  textSize: string;
  weight: string;
  bg: string;
  color: string;
} {
  const textSize = {
    small: 'text-base',
    medium: 'text-lg',
    large: 'text-xl sm:text-2xl',
    xlarge: 'text-2xl sm:text-3xl',
    massive: 'text-3xl sm:text-4xl',
  }[cfg.fontSize];

  const weight = {
    normal: 'font-medium',
    bold: 'font-bold',
    heavy: 'font-extrabold',
  }[cfg.fontWeight];

  const bg = {
    translucent: 'bg-[#0b0d10]/80 backdrop-blur-md border border-white/10',
    solid: 'bg-[#0b0d10] border border-white/15',
    shadow: 'bg-transparent [text-shadow:0_2px_10px_rgba(0,0,0,0.95),0_0_4px_rgba(0,0,0,0.95)]',
  }[cfg.backdrop];

  const color = {
    amber: 'text-amber-300',
    emerald: 'text-emerald-300',
    white: 'text-white',
    sky: 'text-sky-300',
  }[cfg.highlightColor];

  return { textSize, weight, bg, color };
}
