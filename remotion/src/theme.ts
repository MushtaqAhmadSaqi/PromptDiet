import { Easing } from 'remotion';

export const THEME = {
  colors: {
    bg: '#101210',
    surface: '#1C201A',
    elevated: '#242923',
    border: '#30382D',
    text: '#F1F4ED',
    secondary: '#A3ADA0',
    muted: '#969D92',
    hero: '#C6F36B',
    accent: '#83C995',
    warning: '#EBCB82',
    info: '#9CB7D8',
  },
  fonts: {
    display: 'Geist, Inter, -apple-system, BlinkMacSystemFont, sans-serif',
    mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
  },
  springs: {
    snappy: { damping: 14, stiffness: 180, mass: 0.8 },
    smooth: { damping: 18, stiffness: 120, mass: 1.0 },
  },
  easings: {
    outCubic: Easing.out(Easing.cubic),
    inOutCubic: Easing.inOut(Easing.cubic),
  },
} as const;
