import type { FontPresetKey } from './types';

export interface ColorThemePreset {
  id: string;
  name: string;
  primary: string;
  accent: string;
}

export const COLOR_THEME_PRESETS: ColorThemePreset[] = [
  { id: 'forest', name: 'Forest Green', primary: '#1B4332', accent: '#B45309' },
  { id: 'indigo', name: 'Royal Indigo', primary: '#312E81', accent: '#C026D3' },
  { id: 'terracotta', name: 'Warm Terracotta', primary: '#7C2D12', accent: '#D97706' },
  { id: 'ocean', name: 'Ocean Blue', primary: '#0C4A6E', accent: '#0284C7' },
  { id: 'plum', name: 'Deep Plum', primary: '#581C87', accent: '#E11D48' },
  { id: 'slate', name: 'Modern Slate', primary: '#1E293B', accent: '#0EA5E9' },
];

export interface FontPresetConfig {
  key: FontPresetKey;
  label: string;
  description: string;
  headingFamily: string;
  bodyFamily: string;
  googleFontsUrl: string;
}

export const FONT_PRESETS: Record<FontPresetKey, FontPresetConfig> = {
  modern: {
    key: 'modern',
    label: 'Modern Clean',
    description: 'Outfit + Inter',
    headingFamily: "'Outfit', ui-sans-serif, system-ui, sans-serif",
    bodyFamily: "'Inter', ui-sans-serif, system-ui, sans-serif",
    googleFontsUrl:
      'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Outfit:wght@600;700&display=swap',
  },
  editorial: {
    key: 'editorial',
    label: 'Classic Editorial',
    description: 'Playfair Display + Plus Jakarta Sans',
    headingFamily: "'Playfair Display', Georgia, Cambria, serif",
    bodyFamily: "'Plus Jakarta Sans', ui-sans-serif, system-ui, sans-serif",
    googleFontsUrl:
      'https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap',
  },
  technical: {
    key: 'technical',
    label: 'Crisp Technical',
    description: 'Space Grotesk + IBM Plex Sans',
    headingFamily: "'Space Grotesk', ui-sans-serif, system-ui, sans-serif",
    bodyFamily: "'IBM Plex Sans', ui-sans-serif, system-ui, sans-serif",
    googleFontsUrl:
      'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@600;700&display=swap',
  },
  rounded: {
    key: 'rounded',
    label: 'Friendly Rounded',
    description: 'Nunito + DM Sans',
    headingFamily: "'Nunito', ui-sans-serif, system-ui, sans-serif",
    bodyFamily: "'DM Sans', ui-sans-serif, system-ui, sans-serif",
    googleFontsUrl:
      'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Nunito:wght@700;800&display=swap',
  },
};

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(27, 67, 50, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((v) => Number.isNaN(v))) return `rgba(27, 67, 50, ${alpha})`;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
