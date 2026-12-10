import '@/global.css';

import { Platform } from 'react-native';

/** Farben wie in der Web-Version des Desks (hell/dunkel). */
export const Colors = {
  light: {
    text: '#15171a',
    textSecondary: '#62666d',
    background: '#ffffff',
    backgroundElement: '#f5f5f2',
    backgroundSelected: '#e2e2dc',
    line: '#e2e2dc',
    up: '#139a6a',
    down: '#d4553f',
  },
  dark: {
    text: '#ececee',
    textSecondary: '#9a9ea6',
    background: '#0f1012',
    backgroundElement: '#17181b',
    backgroundSelected: '#2b2c31',
    line: '#2b2c31',
    up: '#2fbf86',
    down: '#e36c57',
  },
} as const;

/** Urteilsfarben, in beiden Modi gleich. */
export const DecisionColor = { kaufen: '#13a37f', warten: '#b08a10', lassen: '#d4553f' } as const;
export const HoldColor = { halten: '#13a37f', 'teilweise verkaufen': '#b08a10', verkaufen: '#d4553f' } as const;

export type ThemeColor = keyof typeof Colors.light;

export const Fonts = Platform.select({
  ios: { sans: 'system-ui', mono: 'ui-monospace' },
  default: { sans: 'normal', mono: 'monospace' },
  web: { sans: 'var(--font-display)', mono: 'var(--font-mono)' },
});

export const Spacing = { half: 2, one: 4, two: 8, three: 16, four: 24, five: 32, six: 64 } as const;
export const MaxContentWidth = 800;
