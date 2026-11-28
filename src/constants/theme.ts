/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://reactnativeunistyles.vercel.app), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#0F172A',
    background: '#F8FAFC',
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#F1F5F9',
    textSecondary: '#64748B',
    accent: '#4F46E5',
    accentForeground: '#FFFFFF',
    success: '#059669',
    warning: '#D97706',
    error: '#DC2626',
    border: '#E2E8F0',
    muted: '#F1F5F9',
    mutedForeground: '#64748B',
    cardGlow: 'rgba(79, 70, 229, 0.08)',
    /** Text and icons placed on accent, success or error fills. */
    onAccent: '#FFFFFF',
    /** Modal backdrop. */
    overlay: 'rgba(15, 23, 42, 0.5)',
    /** Subtle fill for chips and neutral controls; visible on both background and cards. */
    surfaceMuted: '#E8EDF3',
  },
  dark: {
    text: '#F8FAFC',
    background: '#090D16',
    backgroundElement: '#121827',
    backgroundSelected: '#1E293B',
    textSecondary: '#94A3B8',
    accent: '#6366F1',
    accentForeground: '#FFFFFF',
    success: '#10B981',
    warning: '#F59E0B',
    error: '#EF4444',
    border: 'rgba(255, 255, 255, 0.08)',
    muted: '#1E293B',
    mutedForeground: '#94A3B8',
    cardGlow: 'rgba(99, 102, 241, 0.15)',
    onAccent: '#FFFFFF',
    overlay: 'rgba(0, 0, 0, 0.6)',
    surfaceMuted: '#1E293B',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const Radius = {
  xs: 4,
  sm: 6,
  md: 8,
  lg: 10,
  xl: 12,
  xxl: 16,
  sheet: 20,
  pill: 999,
} as const;

export const FontSize = {
  micro: 10,
  caption: 11,
  footnote: 12,
  small: 13,
  body: 14,
  callout: 15,
  bodyLarge: 16,
  headline: 18,
  title3: 20,
  title2: 22,
  title1: 24,
} as const;

export const FontWeight = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
} as const;

/** Minimum touch target (Apple HIG 44pt; Material recommends 48dp). */
export const MinTouchTarget = 44;

/**
 * Hit slop that grows a control with the given visual size to at least
 * MinTouchTarget in both directions.
 */
export function touchHitSlop(visualHeight: number, visualWidth: number = MinTouchTarget) {
  const vertical = Math.max(0, Math.ceil((MinTouchTarget - visualHeight) / 2));
  const horizontal = Math.max(0, Math.ceil((MinTouchTarget - visualWidth) / 2));
  return { top: vertical, bottom: vertical, left: horizontal, right: horizontal };
}

/** Tab bar height above the bottom safe-area inset (includes its top padding). */
export const TabBarContentHeight = 64;
/** Minimum bottom padding of the tab bar on devices without a bottom inset. */
export const TabBarMinBottomPadding = 12;
/**
 * Extra space at the end of scrollable tab screens. The tab bar is not
 * absolutely positioned, so content never sits under it.
 */
export const ScreenBottomPadding = Spacing.five;
export const MaxContentWidth = 800;
