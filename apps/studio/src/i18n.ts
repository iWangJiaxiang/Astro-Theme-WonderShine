import { useSyncExternalStore } from 'react';
import { Notifications } from './notifications';
import {
  initialLocale,
  localeStorageKey,
  translate,
  type Locale,
  type Message,
  type MessageParams,
} from '../shared/i18n';
export type { Message } from '../shared/i18n';
function detect(): Locale {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(localeStorageKey);
  } catch {
    /* Storage is optional. */
  }
  return initialLocale(saved, navigator.languages?.length ? navigator.languages : [navigator.language]);
}
const changes = new Notifications();
let language = detect();
export const subscribeLocale = changes.subscribe;
export const locale = {
  get value() {
    return language;
  },
  set value(next: Locale) {
    if (next === language) return;
    language = next;
    applyLanguage(next);
    changes.publish();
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
  if (value === 'en' || value === 'zh-CN') locale.value = value;
}
function applyLanguage(value: Locale) {
  document.documentElement.lang = value;
  document.title = `${t('创作中心')} - Wonder Shine`;
  try {
    localStorage.setItem(localeStorageKey, value);
  } catch {
    /* The current session can still switch language. */
  }
}
applyLanguage(language);

const chineseLanguageNames = new Intl.DisplayNames(['zh-CN'], { type: 'language', fallback: 'none' });

export function languageName(code?: string): string {
  if (!code) return '';
  try {
    const language = new Intl.Locale(code);
    if (language.baseName === 'zh-CN' || language.baseName === 'zh-Hans') return '简体中文';
    if (language.baseName === 'zh-TW' || language.baseName === 'zh-Hant') return '繁体中文';
    return chineseLanguageNames.of(language.baseName) || '未知语言';
  } catch {
    return '未知语言';
  }
}
