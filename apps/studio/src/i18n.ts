import { useSyncExternalStore } from 'react';
import { Notifications } from './notifications';
import {
  initialLocale,
  isLocale,
  localeStorageKey,
  translate,
  type Locale,
  type Message,
  type MessageParams,
} from '../shared/i18n';
export type { Message } from '../shared/i18n';

declare global {
  interface Window {
    __STUDIO_APP_LANGUAGE__?: string;
  }
}

function readPreference(): Locale | 'system' {
  try {
    const saved = localStorage.getItem(localeStorageKey);
    if (isLocale(saved)) return saved;
  } catch {
    /* Storage is optional. */
  }
  return 'system';
}

function deviceLanguages() {
  const appLanguage = globalThis.window?.__STUDIO_APP_LANGUAGE__;
  if (appLanguage) return [appLanguage];
  return navigator.languages?.length ? navigator.languages : [navigator.language];
}

// Choosing the current language explicitly changes the preference without
// invalidating requests or refreshing the editor.
const preferenceChanges = new Notifications();
const changes = new Notifications();
let preference = readPreference();
let language = initialLocale(preference, deviceLanguages());
export const subscribeLocale = changes.subscribe;
export function useLocalePreference() {
  return useSyncExternalStore(preferenceChanges.subscribe, () => preference);
}

export const locale = {
  get value() {
    return language;
  },
  set value(next: Locale) {
    setLocale(next);
  },
};
export const t = (message: Message | undefined, params?: MessageParams) =>
  translate(message, locale.value, params);
export function useTranslation() {
  const language = useSyncExternalStore(subscribeLocale, () => locale.value);
  return (message: Message | undefined, params?: MessageParams) => translate(message, language, params);
}

export const translateOptions = <T extends { label: string }>(options: T[]) =>
  options.map((option) => ({ ...option, label: t(option.label) }));
export function setLocale(value: string) {
  if (value !== 'system' && !isLocale(value)) return;
  if (value === preference) return;
  preference = value;
  try {
    if (value === 'system') localStorage.removeItem(localeStorageKey);
    else localStorage.setItem(localeStorageKey, value);
  } catch {
    /* The current session can still switch language. */
  }
  refreshLanguage();
  preferenceChanges.publish();
}

function refreshLanguage() {
  const next = initialLocale(preference, deviceLanguages());
  if (next === language) return;
  language = next;
  applyLanguage();
  changes.publish();
}

function applyLanguage() {
  document.documentElement.lang = language;
  document.title = `${t('创作中心')} - Wonder Shine`;
}
applyLanguage();
globalThis.addEventListener?.('languagechange', refreshLanguage);
import.meta.hot?.dispose(() => window.removeEventListener('languagechange', refreshLanguage));

const languageNames = {
  'zh-CN': new Intl.DisplayNames(['zh-CN'], { type: 'language', fallback: 'none' }),
  en: new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' }),
};

export function languageName(code?: string): string {
  if (!code) return '';
  try {
    const { baseName } = new Intl.Locale(code);
    const names = languageNames[locale.value];
    if (baseName === 'zh-CN') return names.of('zh-Hans') || code;
    if (baseName === 'zh-TW') return names.of('zh-Hant') || code;
    return names.of(baseName) || code;
  } catch {
    return code;
  }
}
