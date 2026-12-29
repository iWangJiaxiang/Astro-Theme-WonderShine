import { publicProfileUrl } from './site-config.js';
import type { DataRecord, Site } from './types.js';

export const socialPositions = ['sidebar', 'footer_left', 'footer_right', 'geo'] as const;
export type SocialPosition = typeof socialPositions[number];
export type WebPosition = Exclude<SocialPosition, 'geo'>;

export type SocialLink = {
  id: string;
  name: string;
  url: string;
  icon?: string;
  author_profile?: boolean;
  option_social_data?: string;
  // Preserve distinct legacy names and custom icons when the same URL appeared twice.
  appearance?: Partial<Record<WebPosition, { name?: string; icon?: string; option_social_data?: string }>>;
};

export type SocialDirectory = {
  links: SocialLink[];
  labels?: Record<string, string>;
  legacy_profile_languages?: string[];
  imported_geo?: string[];
} & Record<SocialPosition, string[]>;

export function socialDirectory(config: DataRecord): SocialDirectory | undefined {
  const directory = config.extra?.social;
  if (Array.isArray(directory?.links)) return directory;
}

export function hasLocalProfiles(config: DataRecord, language: string) {
  const directory = socialDirectory(config);
  // Older migrations left retired profiles on disk. Only opt in at the first migration.
  if (directory && !directory.legacy_profile_languages?.includes(language)) return false;
  const profiles = config.extra?.locale?.[language]?.site?.author?.same_as
    ?? config.languages?.[language]?.extra?.site?.author?.same_as;
  return Array.isArray(profiles);
}

export function geoSelection(config: DataRecord, language: string) {
  const directory = socialDirectory(config);
  if (!directory) return { directory, includeProfiles: true };
  const anonymous = typeof config.author !== 'string' || !config.author.trim();
  if ((!anonymous && !hasLocalProfiles(config, language)) || !Array.isArray(directory.imported_geo)) {
    return { directory, includeProfiles: false };
  }
  // Only links preselected from the global byline are replaced by the translated byline.
  // Links explicitly added to GEO are independent of author identity.
  const imported = new Set(directory.imported_geo);
  const selected = Array.isArray(directory.geo) ? directory.geo : [];
  const geo = selected.filter(id => !imported.has(id));
  const includeProfiles = selected.length > geo.length || (!imported.size && !selected.length);
  return { directory: { ...directory, geo }, includeProfiles };
}

export function legacyPosition(extra: DataRecord | undefined, position: WebPosition) {
  if (position === 'sidebar') return extra?.sidebar?.profile?.socialMedia;
  return extra?.footer?.social_media?.[position === 'footer_left' ? 'left' : 'right'];
}

export function orderedSocialLinks(directory: SocialDirectory, position: SocialPosition): SocialLink[] {
  const order = directory[position];
  if (!Array.isArray(order)) return [];
  const byId = new Map(directory.links.filter(link => link?.id).map(link => [link.id, link]));
  const result: SocialLink[] = [];
  for (const id of new Set(order)) {
    const link = byId.get(id);
    if (typeof link?.url !== 'string' || typeof link.name !== 'string') continue;
    const appearance = position === 'geo' ? undefined : link.appearance?.[position];
    const label = directory.labels?.[id];
    const name = typeof label === 'string' && label.trim() || appearance?.name || link.name;
    result.push({ ...link, ...appearance, name });
  }
  return result;
}

export function webSocialLinks(site: Site, lang: string, config: DataRecord, position: WebPosition) {
  const directory = socialDirectory(config);
  // A language may have its own accounts. Keep that position local until explicitly migrated.
  const localized = legacyPosition(site.config.extra?.locale?.[lang], position)
    ?? legacyPosition(site.config.languages?.[lang]?.extra, position);
  if (directory && localized === undefined) {
    return orderedSocialLinks(directory, position).filter(link => socialWebUrl(link.url));
  }
  const legacy = legacyPosition(config.extra, position);
  return Array.isArray(legacy) ? legacy : [];
}

export function socialWebUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return;
  const address = value.trim();
  if (/^mailto:[^@\s?<>]+@[^@\s?<>]+(?:\?.*)?$/i.test(address)) return address;
  if (/^\/(?!\/)[^\s\\]*$/.test(address)) return address;
  const url = publicProfileUrl(address);
  if (url && !hasCredentials(url)) return url.href;
}

function hasCredentials(url: URL) {
  return [...url.searchParams.keys()].some(key => /^(?:token|access_token|api_key|key|password|secret|signature|auth)$/i.test(key));
}

export function socialProfileUrl(value: unknown): URL | undefined {
  const url = publicProfileUrl(value);
  if (!url || hasCredentials(url)) return;
  const host = url.hostname.replace(/\.$/, '');
  if (/(^|\.)(localhost|local|internal)$/.test(host)
    || /^(?:0|10|127)\.|^192\.168\.|^169\.254\.|^172\.(?:1[6-9]|2\d|3[01])\./.test(host)
    || /^\[(?:::1?\]|::ffff:|f[cd]|fe[89ab])/i.test(host)) return;
  return url;
}
