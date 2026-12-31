export type ThemeMode = 'system' | 'light' | 'dark';
export type ColorScheme = 'light' | 'dark';

const shared = {
  strength: '#245F8D',
  endurance: '#67438E',
  mixed: '#805326',
  intervals: '#685080',
  success: '#67438E',
  danger: '#B4443C',
  white: '#FFFFFF',
};

export const palettes = {
  light: {
    ...shared,
    background: '#F5F6F8',
    card: '#FFFFFF',
    elevated: '#FFFFFF',
    text: '#161C24',
    textSecondary: '#485565',
    textTertiary: '#5F6B79',
    tint: '#69459B',
    tintText: '#654093',
    tintSoft: '#EDE6F8',
    fill: '#EAEFF3',
    fillStrong: '#D4DDE5',
    separator: '#DDE3E9',
    controlBorder: '#6D808D',
    strong: '#19212B',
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
    success: '#CFB6F5',
    danger: '#F0A49D',
    background: '#0D1015',
    card: '#181E26',
    elevated: '#232C37',
    text: '#F6F7FA',
    textSecondary: '#C2CCD7',
    textTertiary: '#9DAAB9',
    tint: '#CFB6F5',
    tintText: '#CFB6F5',
    tintSoft: '#362A49',
    fill: '#222C37',
    fillStrong: '#364250',
    separator: '#303B47',
    controlBorder: '#7B8F9D',
    strong: '#F3F5F8',
    strongText: '#161C24',
    tab: '#1C232D',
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
