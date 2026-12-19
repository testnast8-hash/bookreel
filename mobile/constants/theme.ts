export const Colors = {
  background: '#FAF6F0',
  surface: '#FFFFFF',
  surfaceWarm: '#F4EDE3',
  border: '#E6DDD0',
  text: '#1C1917',
  textSecondary: '#6B5E52',
  textMuted: '#9A8C7E',
  accent: '#B45309',
  accentLight: '#FEF3C7',
  goodreads: '#382110',
  goodreadsSoft: '#F3ECE4',
  success: '#15803D',
  successLight: '#DCFCE7',
  ukBlue: '#1D4ED8',
  ukBg: '#EFF6FF',
  fallbackBg: '#FFF7ED',
  fallbackText: '#C2410C',
  danger: '#B91C1C',
  dangerLight: '#FEE2E2',
};

export const PlatformMeta = {
  tiktok: {
    label: 'TikTok',
    color: '#111111',
    bg: '#EFEFEF',
  },
  youtube: {
    label: 'YouTube Shorts',
    color: '#DC2626',
    bg: '#FEE2E2',
  },
  instagram: {
    label: 'Instagram Reels',
    color: '#C026D3',
    bg: '#FAE8FF',
  },
  unknown: {
    label: 'Відео',
    color: '#6B5E52',
    bg: '#F4EDE3',
  },
} as const;

export function getLanguageFlag(langCode: string): string {
  const code = (langCode || '').toLowerCase().slice(0, 2);
  switch (code) {
    case 'uk':
      return '🇺🇦';
    case 'en':
      return '🇬🇧';
    case 'pl':
      return '🇵🇱';
    case 'de':
      return '🇩🇪';
    case 'fr':
      return '🇫🇷';
    case 'es':
      return '🇪🇸';
    case 'it':
      return '🇮🇹';
    case 'cs':
      return '🇨🇿';
    default:
      return '🌐';
  }
}

export function getLanguageLabel(langCode: string): string {
  const code = (langCode || '').toLowerCase().slice(0, 2);
  switch (code) {
    case 'uk':
      return 'Українське видання';
    case 'en':
      return 'Англійське видання';
    case 'pl':
      return 'Польське видання';
    case 'de':
      return 'Німецьке видання';
    case 'fr':
      return 'Французьке видання';
    case 'es':
      return 'Іспанське видання';
    default:
      return `Видання (${code.toUpperCase()})`;
  }
}
