export type ThemeMode = 'system' | 'light' | 'dark';
export type ColorScheme = 'light' | 'dark';

const shared = {
  strength: '#245F8D',
  endurance: '#67438E',
  mixed: '#805326',
  intervals: '#685080',
  white: '#FFFFFF',
};

/*
 * Colour roles. Screens use these names; the older keys below them stay as aliases for screens
 * not yet moved over. Every text role meets 4.5:1 on background and surface (tests/mobile/tokens.test.ts).
 *   background   the screen behind everything
 *   surface      cards and sheets
 *   textPrimary  titles and body text
 *   textSecondary supporting text
 *   accent       actions only: primary buttons, selected controls, links. Not decoration.
 *   onAccent     text and icons on an accent fill
 *   success / warning / danger  status, always paired with an icon or words, never colour alone
 */

export const palettes = {
  light: {
    ...shared,
    surface: '#FFFFFF',
    textPrimary: '#182126',
    accent: '#67438E',
    onAccent: '#FFFFFF',
    success: '#2E6B3F',
    warning: '#7A5200',
    danger: '#B4443C',
    background: '#EDF1F4',
    card: '#FFFFFF',
    elevated: '#FFFFFF',
    text: '#182126',
    textSecondary: '#374955',
    textTertiary: '#435661',
    tint: '#67438E',
    tintText: '#67438E',
    tintSoft: '#E9DFF5',
    fill: '#E3EAF0',
    fillStrong: '#CEDAE3',
    separator: '#B7C4CE',
    controlBorder: '#6D808D',
    strong: '#182126',
    strongText: '#FFFFFF',
    tab: '#FFFFFF',
    overlay: 'rgba(16,25,31,0.38)',
  },
  dark: {
    ...shared,
    strength: '#99CFF5',
    endurance: '#CFB6F5',
    mixed: '#EDBE82',
    intervals: '#CCB8E8',
    surface: '#19242C',
    textPrimary: '#F6F7F4',
    accent: '#CFB6F5',
    onAccent: '#182126',
    success: '#8FD3A0',
    warning: '#F2C46B',
    danger: '#F0A49D',
    background: '#0C1013',
    card: '#19242C',
    elevated: '#26353F',
    text: '#F6F7F4',
    textSecondary: '#D6E0E7',
    textTertiary: '#C0CDD6',
    tint: '#CFB6F5',
    tintText: '#CFB6F5',
    tintSoft: '#372948',
    fill: '#243440',
    fillStrong: '#344A59',
    separator: '#465D6E',
    controlBorder: '#7B8F9D',
    strong: '#F3F2ED',
    strongText: '#182126',
    tab: '#19242C',
    overlay: 'rgba(0,0,0,0.64)',
  },
} as const;

export type Palette = (typeof palettes)[ColorScheme];

/** 4/8 grid. Inside a group use sm–md; between groups use xl, so related things sit closer (Gestalt proximity). */
export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

/** Smallest tappable size (Apple HIG 44pt); buttons use control, which sits on the grid. */
export const touch = { min: 44, control: 48 } as const;

export const radius = {
  hairline: 4,
  segment: 8,
  card: 16,
  button: 14,
  panel: 16,
  capsule: 999,
} as const;

export const fonts = {
  regular: 'Rubik_400Regular',
  medium: 'Rubik_500Medium',
  semibold: 'Rubik_600SemiBold',
  bold: 'Rubik_700Bold',
} as const;

/** Two weights only: regular for reading, medium for emphasis. */
export const weights = { regular: fonts.regular, medium: fonts.medium } as const;

/**
 * Four sizes. The screen title is the largest thing on any screen; a card or section uses heading;
 * everything else is body or caption.
 */
export const typography = {
  title: { fontSize: 34, lineHeight: 40, letterSpacing: -1.2 },
  heading: { fontSize: 20, lineHeight: 26, letterSpacing: -0.4 },
  body: { fontSize: 15, lineHeight: 22, letterSpacing: -0.15 },
  caption: { fontSize: 12, lineHeight: 17, letterSpacing: 0 },
} as const;

/** Small uppercase label above a title. Caption-sized, spaced out. */
export const eyebrow = { ...typography.caption, letterSpacing: 1.1, textTransform: 'uppercase' } as const;

/** The one shadow: cards lift slightly off the background. */
export const shadow = {
  shadowColor: '#000',
  shadowOpacity: 0.04,
  shadowOffset: { width: 0, height: 2 },
  shadowRadius: 8,
  elevation: 1,
} as const;
