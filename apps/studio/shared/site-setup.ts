import type { Locale } from './i18n.js';

export interface SiteSetup {
  title: string;
  author: string;
  description: string;
  address: string;
  language: Locale;
  bilingual?: boolean;
  timezone: string;
  navigation: 'basic' | 'activity' | 'all';
}

export const pendingSiteAddress = 'https://blog.invalid';

// Embedded by Vite for the desktop app and esbuild for standalone Node.
declare global {
  const __STUDIO_STARTER__: Record<string, string>;
}
