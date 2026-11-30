import { zhCN } from './locales/zh-CN';
import { en } from './locales/en';

export const defaultLocale = 'zh-CN';
const catalog = { 'zh-CN': zhCN, en };
export type Locale = keyof typeof catalog;
// Only locales with public home content belong in the production registry.
const published: Locale[] = [defaultLocale];
export const locales: Locale[] = process.env.SITE_I18N_FIXTURE === '1' ? [...published, 'en'] : published;
export function messages(locale: Locale) { return catalog[locale]; }
export function localizedPath(locale: Locale, slug = '') {
  return [locale === defaultLocale ? '' : locale, slug.replace(/^\/+|\/+$/g, '')].filter(Boolean).join('/');
}
export function siteHref(locale: Locale, slug = '') {
  const path = localizedPath(locale, slug);
  return `${import.meta.env.BASE_URL.replace(/\/$/, '')}/${path ? `${path}/` : ''}`;
}
