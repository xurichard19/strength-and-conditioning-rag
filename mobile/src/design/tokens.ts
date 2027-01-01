export type ThemeMode = 'system' | 'light' | 'dark';
export type ColorScheme = 'light' | 'dark';

const shared = {
  strength: '#005E98',
  endurance: '#642BB3',
  mixed: '#834309',
  intervals: '#783281',
  success: '#006448',
  danger: '#AD302B',
  white: '#FFFFFF',
};

export const palettes = {
  light: {
    ...shared,
    background: '#EFF1F6',
    card: '#FFFFFF',
    elevated: '#FFFFFF',
    text: '#0A0D14',
    textSecondary: '#344054',
    textTertiary: '#505C70',
    tint: '#6030BF',
    tintText: '#50209F',
    tintSoft: '#E5D9FF',
    fill: '#E4E8F0',
    fillStrong: '#C3CBDB',
    separator: '#C9D0DD',
    controlBorder: '#59677E',
    strong: '#0E1019',
    strongText: '#FFFFFF',
    tab: '#FFFFFF',
    overlay: 'rgba(16,25,31,0.38)',
  },
  dark: {
    ...shared,
    strength: '#6DD2FF',
    endurance: '#CAA6FF',
    mixed: '#FFC078',
    intervals: '#E4AAFF',
    success: '#63E5B6',
    danger: '#FF948C',
    background: '#040508',
    card: '#171B24',
    elevated: '#1D212D',
    text: '#FCFCFF',
    textSecondary: '#D1D7E4',
    textTertiary: '#A8B3C8',
    tint: '#BE9AFF',
    tintText: '#D2B6FF',
    tintSoft: '#39255A',
    fill: '#202532',
    fillStrong: '#414B61',
    separator: '#3A4356',
    controlBorder: '#8C99B1',
    strong: '#FAF8FF',
    strongText: '#090A10',
    tab: '#141722',
    overlay: 'rgba(0,0,0,0.64)',
  },
} as const;

export type Palette = (typeof palettes)[ColorScheme];

export const spacing = {
  2: 2,
  4: 4,
  6: 6,
  8: 8,
  10: 10,
  12: 12,
  16: 16,
  20: 20,
  24: 24,
  32: 32,
  40: 40,
} as const;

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

export const shadow = {
  shadowColor: '#000',
  shadowOpacity: 0.04,
  shadowOffset: { width: 0, height: 2 },
  shadowRadius: 8,
  elevation: 1,
} as const;
