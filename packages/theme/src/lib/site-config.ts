import type { DataRecord, Site } from './types';

export function mergeData(base: DataRecord, override: DataRecord): DataRecord {
  const result = { ...base };
  for (const [key, value] of Object.entries(override)) {
    result[key] = value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date) &&
      result[key] && typeof result[key] === 'object' && !Array.isArray(result[key]) ? mergeData(result[key], value) : value;
  }
  return result;
}

export function localeConfig(site: Pick<Site, 'config'>, lang: string): DataRecord {
  const overrides = site.config.languages?.[lang] || {};
  return mergeData(mergeData(site.config, overrides), { base_url: site.config.base_url, timezone: site.config.timezone, extra: site.config.extra?.locale?.[lang] || {} });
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
