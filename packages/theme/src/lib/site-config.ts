import type { DataRecord, Site } from './types';

function isTable(value: unknown): value is DataRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date);
}

// Only tables inherit fields. An empty array, false, zero or an empty string is an explicit override.
export function mergeData(base: DataRecord, override: DataRecord): DataRecord {
  const result: DataRecord = {};
  const keys = new Set([...Object.keys(base), ...Object.keys(override)]);
  for (const key of keys) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    const inherited = Object.hasOwn(base, key) ? base[key] : undefined;
    const value = Object.hasOwn(override, key) ? override[key] : undefined;
    if (isTable(value)) {
      result[key] = mergeData(isTable(inherited) ? inherited : {}, value);
    } else {
      result[key] = value === undefined ? inherited : value;
    }
  }
  return result;
}

export function localizedSettings(config: DataRecord, lang: string) {
  const localized = mergeData(config, config.languages?.[lang] ?? {});
  // The origin and time zone belong to the whole site, including translated pages.
  localized.base_url = config.base_url;
  localized.timezone = config.timezone;
  // Resetting extra.locale must still expose legacy languages.<lang>.extra.
  // Top-level title and description reset directly to the site values.
  const inherited = { ...config, extra: localized.extra ?? {} };
  localized.extra = mergeData(inherited.extra, config.extra?.locale?.[lang] ?? {});
  return { data: localized, inherited };
}

export function imagePath(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function wechatDefaults(language: string) {
  const chinese = language.toLowerCase().startsWith('zh');
  return {
    tips: chinese ? '扫描二维码关注公众号' : 'Scan to follow on WeChat',
    help_text: chinese ? '不会扫码？' : 'Need help scanning?',
    help_url: 'https://kf.qq.com/touch/wxappfaq/1208117b2mai141113jaqAnU.html?platform=14',
  };
}

export function localeConfig(site: Pick<Site, 'config'>, lang: string): DataRecord {
  const config = localizedSettings(site.config, lang).data;
  // Apply image defaults only when rendering. Studio must retain explicit empty overrides.
  const settings = config.extra.site ?? {};
  const logo = imagePath(settings.logo) || '/img/logo.svg';
  config.extra.site = {
    ...settings,
    logo,
    favicon: imagePath(settings.favicon) || logo,
    author: { ...settings.author, avatar: imagePath(settings.author?.avatar) || logo },
  };
  return config;
}

export function publicProfileUrl(value: unknown): URL | undefined {
  if (typeof value !== 'string' || !/^https?:\/\/\S+$/i.test(value.trim())) return;
  try {
    const url = new URL(value);
    if (!url.username && !url.password) return url;
  } catch {
    // Older sites can contain invalid profile links. Skip them during rendering.
  }
}

export function paginationSize(value: unknown, source: string): number {
  if (value == null) return 0;
  const size = typeof value === 'string' && value.trim() ? Number(value) : value;
  if (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 0) {
    throw new Error(`Invalid paginate_by in ${source}: expected a nonnegative integer`);
  }
  return size;
}

export function normalizeLayout(value: unknown): string | undefined {
  return typeof value === 'string' ? value.replace(/^page\//, '').replace(/\.html$/, '') : undefined;
}

// Public files take precedence over the legacy static directory, even for translations.
export function friendFiles(language: string) {
  return ['public', 'static'].map(directory => ({
    shared: directory + '/data/friends.json',
    localized: directory + '/data/friends.' + language + '.json',
  }));
}
