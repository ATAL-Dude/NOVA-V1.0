import type { ThemeMode } from '../types/navigation';
import type { AccentPresetId } from '../types/platform';

export interface AccentPalette {
  id: AccentPresetId;
  label: string;
  swatch: string;
  light: {
    accent: string;
    hover: string;
    soft: string;
    border: string;
    ink: string;
    node: string;
    glare: string;
    heroGlow: string;
  };
  dark: {
    accent: string;
    hover: string;
    soft: string;
    border: string;
    ink: string;
    node: string;
    glare: string;
    heroGlow: string;
  };
}

export const ACCENT_PRESETS: AccentPalette[] = [
  {
    id: 'teal',
    label: 'Signal Teal',
    swatch: '#14B8A6',
    light: {
      accent: '#0F766E',
      hover: '#115E59',
      soft: '#f0fdfa',
      border: '#99f6e4',
      ink: '#ffffff',
      node: 'rgba(15, 118, 110, 0.34)',
      glare: 'rgba(20, 184, 166, 0.11)',
      heroGlow: 'rgba(20, 184, 166, 0.085)',
    },
    dark: {
      accent: '#14B8A6',
      hover: '#0D9488',
      soft: 'rgba(20, 184, 166, 0.13)',
      border: 'rgba(20, 184, 166, 0.36)',
      ink: '#0A0D0F',
      node: 'rgba(45, 212, 191, 0.36)',
      glare: 'rgba(20, 184, 166, 0.14)',
      heroGlow: 'rgba(20, 184, 166, 0.10)',
    },
  },
  {
    id: 'emerald',
    label: 'Emerald',
    swatch: '#22C55E',
    light: {
      accent: '#059669',
      hover: '#047857',
      soft: '#ecfdf5',
      border: '#a7f3d0',
      ink: '#ffffff',
      node: 'rgba(5, 150, 105, 0.34)',
      glare: 'rgba(5, 150, 105, 0.10)',
      heroGlow: 'rgba(5, 150, 105, 0.085)',
    },
    dark: {
      accent: '#22C55E',
      hover: '#16A34A',
      soft: 'rgba(34, 197, 94, 0.14)',
      border: 'rgba(34, 197, 94, 0.36)',
      ink: '#0A0D0F',
      node: 'rgba(45, 212, 191, 0.36)',
      glare: 'rgba(34, 197, 94, 0.14)',
      heroGlow: 'rgba(34, 197, 94, 0.10)',
    },
  },
  {
    id: 'cyan',
    label: 'Cyan',
    swatch: '#06b6d4',
    light: {
      accent: '#0284c7',
      hover: '#0369a1',
      soft: '#f0f9ff',
      border: '#bae6fd',
      ink: '#ffffff',
      node: 'rgba(2, 132, 199, 0.36)',
      glare: 'rgba(2, 132, 199, 0.11)',
      heroGlow: 'rgba(2, 132, 199, 0.09)',
    },
    dark: {
      accent: '#38BDF8',
      hover: '#0EA5E9',
      soft: 'rgba(56, 189, 248, 0.14)',
      border: 'rgba(56, 189, 248, 0.36)',
      ink: '#0A0D0F',
      node: 'rgba(56, 189, 248, 0.42)',
      glare: 'rgba(56, 189, 248, 0.14)',
      heroGlow: 'rgba(56, 189, 248, 0.09)',
    },
  },
  {
    id: 'cobalt',
    label: 'Cobalt',
    swatch: '#3b82f6',
    light: {
      accent: '#2563eb',
      hover: '#1d4ed8',
      soft: '#eff6ff',
      border: '#bfdbfe',
      ink: '#ffffff',
      node: 'rgba(37, 99, 235, 0.34)',
      glare: 'rgba(37, 99, 235, 0.11)',
      heroGlow: 'rgba(37, 99, 235, 0.09)',
    },
    dark: {
      accent: '#60a5fa',
      hover: '#3b82f6',
      soft: 'rgba(96, 165, 250, 0.13)',
      border: 'rgba(96, 165, 250, 0.34)',
      ink: '#081224',
      node: 'rgba(96, 165, 250, 0.42)',
      glare: 'rgba(96, 165, 250, 0.14)',
      heroGlow: 'rgba(96, 165, 250, 0.09)',
    },
  },
  {
    id: 'amber',
    label: 'Amber',
    swatch: '#f59e0b',
    light: {
      accent: '#b45309',
      hover: '#92400e',
      soft: '#fffbeb',
      border: '#fde68a',
      ink: '#ffffff',
      node: 'rgba(180, 83, 9, 0.34)',
      glare: 'rgba(180, 83, 9, 0.10)',
      heroGlow: 'rgba(217, 119, 6, 0.085)',
    },
    dark: {
      accent: '#fbbf24',
      hover: '#f59e0b',
      soft: 'rgba(251, 191, 36, 0.12)',
      border: 'rgba(251, 191, 36, 0.32)',
      ink: '#1f1302',
      node: 'rgba(251, 191, 36, 0.42)',
      glare: 'rgba(251, 191, 36, 0.13)',
      heroGlow: 'rgba(251, 191, 36, 0.085)',
    },
  },
  {
    id: 'rose',
    label: 'Rose',
    swatch: '#f43f5e',
    light: {
      accent: '#e11d48',
      hover: '#be123c',
      soft: '#fff1f2',
      border: '#fecdd3',
      ink: '#ffffff',
      node: 'rgba(225, 29, 72, 0.32)',
      glare: 'rgba(225, 29, 72, 0.10)',
      heroGlow: 'rgba(225, 29, 72, 0.08)',
    },
    dark: {
      accent: '#fb7185',
      hover: '#f43f5e',
      soft: 'rgba(251, 113, 133, 0.12)',
      border: 'rgba(251, 113, 133, 0.34)',
      ink: '#24050c',
      node: 'rgba(251, 113, 133, 0.42)',
      glare: 'rgba(251, 113, 133, 0.13)',
      heroGlow: 'rgba(251, 113, 133, 0.085)',
    },
  },
  {
    id: 'violet',
    label: 'Violet',
    swatch: '#8b5cf6',
    light: {
      accent: '#7c3aed',
      hover: '#6d28d9',
      soft: '#f5f3ff',
      border: '#ddd6fe',
      ink: '#ffffff',
      node: 'rgba(124, 58, 237, 0.34)',
      glare: 'rgba(124, 58, 237, 0.10)',
      heroGlow: 'rgba(124, 58, 237, 0.085)',
    },
    dark: {
      accent: '#a78bfa',
      hover: '#8b5cf6',
      soft: 'rgba(167, 139, 250, 0.13)',
      border: 'rgba(167, 139, 250, 0.34)',
      ink: '#130829',
      node: 'rgba(167, 139, 250, 0.44)',
      glare: 'rgba(167, 139, 250, 0.14)',
      heroGlow: 'rgba(167, 139, 250, 0.09)',
    },
  },
];

export function isValidAccentPreset(val: unknown): val is AccentPresetId {
  return typeof val === 'string' && ACCENT_PRESETS.some((p) => p.id === val);
}

export function applyAccentPreset(presetId: AccentPresetId | undefined, theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const palette = ACCENT_PRESETS.find((p) => p.id === presetId) ?? ACCENT_PRESETS[0];
  const tokens = theme === 'dark' ? palette.dark : palette.light;
  const style = document.documentElement.style;
  style.setProperty('--accent', tokens.accent);
  style.setProperty('--accent-hover', tokens.hover);
  style.setProperty('--accent-soft', tokens.soft);
  style.setProperty('--accent-border', tokens.border);
  style.setProperty('--accent-ink', tokens.ink);
  style.setProperty('--node-color', tokens.node);
  style.setProperty('--glare-color', tokens.glare);
  style.setProperty('--hero-glow', tokens.heroGlow);
}
