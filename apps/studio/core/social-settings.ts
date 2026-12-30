import {
  geoSelection, hasLocalProfiles, legacyPosition, socialDirectory, socialPositions, socialProfileUrl, socialWebUrl,
  type SocialDirectory, type SocialLink,
} from '../../../packages/theme/src/lib/social.js';
import type { DataRecord } from '../../../packages/theme/src/lib/types.js';
import type { Field, Json, Settings } from '../shared/types.js';
import { getValue } from './content.js';
import { StudioError } from './errors.js';
import { threadLanguages } from './threads.js';
import { isDeepStrictEqual } from './portable.js';
import { localizedSettings } from '../../../packages/theme/src/lib/site-config.js';
import { readThemePackage } from './theme-package.js';
import type { Repository } from '../shared/repository.js';

// This was the last canary before the shared directory. A workspace may instead
// use a local theme or an unresolved channel, so an unknown version is not an error.
export async function oldSocialTheme(repository: Repository, config: DataRecord) {
  const installed = await readThemePackage(repository).catch(() => null);
  const version = installed?.currentVersion ?? (config.extra?.theme?.pinned && config.extra.theme.version);
  if (typeof version !== 'string') return;
  const canary = version.match(/^1\.0\.1-canary\.(\d+)$/);
  if (/^(?:0\.|1\.0\.0(?:-|$))/.test(version) || (canary && Number(canary[1]) <= 52007297020)) return version;
}

export function socialLabelFields(config: DataRecord): Field[] {
  const { languages, defaultLanguage } = threadLanguages(config);
  return languages.filter(language => language !== defaultLanguage && /^[a-zA-Z0-9][a-zA-Z0-9-]*$/.test(language))
    .map(language => ({
      path: `extra.locale.${language}.social.labels`, label: language, kind: 'structured', default: {},
    }));
}

// Read the site's own configuration only. Never import example profiles from theme defaults.
export function legacySocialDirectory(config: DataRecord): SocialDirectory {
  const directory: SocialDirectory = { links: [], sidebar: [], footer_left: [], footer_right: [], geo: [] };
  const byAddress = new Map<string, SocialLink>();

  function add(original: DataRecord) {
    const address = socialWebUrl(original.url) ?? original.url;
    let link = byAddress.get(address);
    if (!link) {
      link = { ...original, id: 'link-' + (directory.links.length + 1), url: original.url, name: original.name || original.url };
      delete link.author_profile;
      byAddress.set(address, link);
      directory.links.push(link);
    }
    return link;
  }

  for (const position of socialPositions) {
    if (position === 'geo') continue;
    const entries = legacyPosition(config.extra, position);
    if (!Array.isArray(entries)) continue;
    for (const original of entries) {
      if (typeof original?.url !== 'string') continue;
      const link = add(original);
      if (directory[position].includes(link.id)) continue;
      directory[position].push(link.id);
      const custom = original.option_social_data === 'custom';
      if (original.icon !== link.icon || original.name !== link.name || custom !== (link.option_social_data === 'custom')) {
        link.appearance ??= {};
        link.appearance[position] = {
          ...(original.name && original.name !== link.name ? { name: original.name } : {}),
          ...(original.icon !== link.icon ? { icon: original.icon ?? '' } : {}),
          option_social_data: custom ? 'custom' : 'icon',
        };
      }
    }
  }
  const profiles = config.extra?.site?.author?.same_as;
  // The old byline only published profile URLs when the site had a named author.
  const hadByline = typeof config.author === 'string' && config.author.trim() !== '';
  for (const address of Array.isArray(profiles) ? profiles : []) {
    const url = socialProfileUrl(address);
    if (!url) continue;
    const link = add({ name: url.hostname, url: url.href, icon: 'icon-link' });
    link.author_profile = true;
    if (hadByline && !directory.geo.includes(link.id)) directory.geo.push(link.id);
  }
  return directory;
}

function hadPublicProfiles(config: DataRecord, directory: SocialDirectory) {
  if (directory.geo.length) return true;
  return threadLanguages(config).languages.some(language => {
    if (!hasLocalProfiles(config, language)) return false;
    const localized = localizedSettings(config, language).data;
    return localized.author?.trim() && localized.extra.geo?.show_social_links !== false
      && localized.extra.site.author.same_as.some((url: unknown) => socialProfileUrl(url));
  });
}

export function socialSettings(config: DataRecord, values: Record<string, Json>): Settings['social'] {
  const current = socialDirectory(config);
  const directory = current ?? legacySocialDirectory(config);
  values['extra.social'] = Object.assign({ sidebar: [], footer_left: [], footer_right: [], geo: [] }, directory);
  if (!current && config.extra?.geo?.show_social_links === undefined && hadPublicProfiles(config, directory)) {
    values['extra.geo.show_social_links'] = true;
  }
  const overrides = threadLanguages(config).languages.filter(language => hasLocalProfiles(config, language) ||
    socialPositions.some(position => position !== 'geo' && (
      legacyPosition(config.extra?.locale?.[language], position) !== undefined ||
      legacyPosition(config.languages?.[language]?.extra, position) !== undefined
    )));
  return {
    legacy: !current && directory.links.length > 0,
    overrides,
    geoEnabled: config.extra?.geo?.enable !== false && config.extra?.robots?.allow !== false,
  };
}

// Only configuration facts go to the Studio review. Deployment and rendering stay with the theme.
export function geoSettings(config: DataRecord, language?: string): Settings['geo'] {
  const lang = language || threadLanguages(config).defaultLanguage;
  const localized = localizedSettings(config, lang).data;
  const { directory, includeProfiles } = geoSelection(localized, lang);
  const order = Array.isArray(directory?.geo) ? directory.geo : [];
  const selected = new Set(order);
  const urls = directory?.links.filter(link => selected.has(link?.id)).map(link => link.url) ?? [];
  const profiles = localized.extra?.site?.author?.same_as;
  const byline = includeProfiles && localized.author?.trim() && Array.isArray(profiles) ? profiles : [];
  const valid = new Set([...urls, ...byline].map(url => socialProfileUrl(url)?.href).filter(Boolean));
  const show = localized.extra?.geo?.show_social_links;
  return {
    siteUrl: String(config.base_url || ''),
    allow: config.extra?.robots?.allow !== false,
    enabled: config.extra?.geo?.enable !== false,
    blockTraining: config.extra?.robots?.block_ai_training !== false,
    hasAuthor: !!String(localized.author || '').trim(),
    hasBio: !!String(localized.extra?.site?.author?.bio || '').trim(),
    showSocial: show === true || (includeProfiles && show === undefined && valid.size > 0),
    validLinks: valid.size,
    selectedLinks: order.length + byline.length,
  };
}

export function prepareSocialChanges(config: DataRecord, changes: Record<string, Json>) {
  const current = socialDirectory(config);
  const labelsChanged = Object.keys(changes).some(path => path.endsWith('.social.labels'));
  for (const [path, labels] of Object.entries(changes)) {
    if (path.endsWith('.social.labels') && Object.values(labels as Record<string, Json>).some(value => typeof value !== 'string')) {
      throw new StudioError(400, '字段“{path}”的格式不正确', { path });
    }
  }
  if (!Object.hasOwn(changes, 'extra.social') && (current || !labelsChanged)) return;
  const previous = current ?? legacySocialDirectory(config);
  const next = (changes['extra.social'] ?? previous) as SocialDirectory;
  const invalid = () => new StudioError(400, '请检查社交链接的名称、地址、图标和展示位置。');
  if (!Array.isArray(next.links)) throw invalid();
  const ids = new Set<string>();
  const addresses = new Set<string>();
  const previousLinks = new Map(previous.links.map(link => [link.id, link]));
  for (const link of next.links) {
    if (typeof link?.id !== 'string' || !/^[\w-]+$/.test(link.id) || Object.hasOwn(Object.prototype, link.id)
      || ids.has(link.id) || typeof link.name !== 'string' || !link.name.trim()) throw invalid();
    const address = socialWebUrl(link.url);
    if (!address || addresses.has(address)) throw invalid();
    const old = previousLinks.get(link.id);
    // The legacy footer can contain trusted HTML. Never accept new HTML from this editor.
    if (!isDeepStrictEqual(link.appearance, old?.appearance)
      || (link.option_social_data === 'custom' && (old?.option_social_data !== 'custom' || link.icon !== old.icon))
      || (link.icon !== old?.icon && (typeof link.icon !== 'string' || !/^[\w -]*$/.test(link.icon)))) throw invalid();
    if (link.author_profile && !socialProfileUrl(link.url)) throw invalid();
    ids.add(link.id);
    addresses.add(address);
  }
  for (const position of socialPositions) {
    const order = next[position];
    if (!Array.isArray(order) || order.some(id => !ids.has(id)) || new Set(order).size !== order.length) throw invalid();
  }
  if (next.links.some(link => next.geo.includes(link.id) && !socialProfileUrl(link.url))) throw invalid();

  // Patch only these keys. Keep comments, other languages, and unrecognized settings intact.
  delete changes['extra.social'];
  if (!current) {
    const languages = threadLanguages(config).languages.filter(language => hasLocalProfiles(config, language));
    if (languages.length) changes['extra.social.legacy_profile_languages'] = languages;
    if (languages.length || previous.geo.length) changes['extra.social.imported_geo'] = previous.geo;
  }
  for (const key of ['links', ...socialPositions] as const) {
    if (!isDeepStrictEqual(current?.[key], next[key])) changes['extra.social.' + key] = next[key];
  }
  const show = 'extra.geo.show_social_links';
  if (!current && !Object.hasOwn(changes, show) && getValue(config, show) === undefined) {
    changes[show] = hadPublicProfiles(config, previous);
  }
}
