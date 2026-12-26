import type { DataRecord, Site } from './types';

function isTable(value: unknown): value is DataRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date);
}

// Only tables inherit fields. An empty array, false, zero or an empty string is an explicit override.
export function mergeData(base: DataRecord, override: DataRecord): DataRecord;
export function mergeData(base: unknown, override: unknown): unknown;
export function mergeData(base: unknown, override: unknown): unknown {
  if (override === undefined) return base;
  if (!isTable(override)) return override;

  const inherited = isTable(base) ? base : {};
  const result: DataRecord = {};
  const keys = new Set([...Object.keys(inherited), ...Object.keys(override)]);
  for (const key of keys) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    const value = Object.hasOwn(inherited, key) ? inherited[key] : undefined;
    result[key] = Object.hasOwn(override, key) ? mergeData(value, override[key]) : value;
  }
  return result;
}

export function localeConfig(site: Pick<Site, 'config'>, lang: string): DataRecord {
  const { config } = site;
  const localized = mergeData(config, config.languages?.[lang] ?? {});
  // The origin and time zone belong to the whole site, including translated pages.
  localized.base_url = config.base_url;
  localized.timezone = config.timezone;
  localized.extra = mergeData(localized.extra, config.extra?.locale?.[lang] ?? {});
  return localized;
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
