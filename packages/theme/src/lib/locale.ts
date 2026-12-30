import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'smol-toml';
import { defaultFeedFilename, siteFeedFilenames } from './feed-config';
import { themePath } from './theme-paths';
import { localeConfig, mergeData } from './site-config';
import type { Site, Document } from './types';
import { pageAt, pageRoutes } from './route-index';
import { archiveRoot, pagePath } from './routes';
import { archiveMonth } from './date-display';
import { isPublic, taxonomySlug } from './queries';

type Dictionary = Record<string, any>;
const tomlFiles = new Map<string, { version: string; data: Dictionary }>();
function readToml(file: string): Dictionary {
  const buildId = process.env.WONDERSHINE_BUILD_ID;
  const cached = tomlFiles.get(file);
  if (buildId && cached?.version === buildId) return cached.data;

  const stat = statSync(file, { throwIfNoEntry: false });
  if (!stat) {
    if (buildId) tomlFiles.set(file, {version: buildId, data: {}});
    else tomlFiles.delete(file);
    return {};
  }
  const version = buildId || `${stat.ino}:${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}`;
  if (cached?.version === version) return cached.data;
  const data = parse(readFileSync(file, 'utf8'));
  tomlFiles.set(file, { version, data });
  return data;
}
const localizedConfigs = new WeakMap<Site, Map<string, Dictionary>>();
export function localizeConfig(site: Site, lang: string): Dictionary {
  const languages = localizedConfigs.get(site) ?? new Map<string, Dictionary>();
  const cached = languages.get(lang);
  if (cached) return cached;
  const defaults = site.publication ? {} : readToml(themePath('defaults/config.toml')).extra || {};
  const skeleton = {site:{logo:'/img/logo.svg',analytics:{},author:{}},style:{theme_light_skin:'#425AEF',theme_dark_skin:'#f2b94b',color_scheme:'system',translate:{}},nav:{right:{}},tool:{rightside:{},right_menu:{},nav_music:{},snackbar:{}},other:{loading_box:{},lazyload:{}},post:{abstract:{},copyrights:{}},sidebar:{},footer:{},about:{},about_reward:{},comments:{barrage:{}},activity:{},lib:{},code:{},top:{global_background:{}}};
  const extra = mergeData(mergeData(skeleton, defaults), site.config.extra || {});
  const config = localeConfig({ config: { ...site.config, extra } }, lang);
  // The page player and all playback controls require a playlist.
  const music = config.extra.tool.nav_music;
  if (music?.enable && !String(music.id ?? '').trim()) {
    config.extra.tool.nav_music = { ...music, enable: false };
  }
  if (site.publication || process.env.WONDERSHINE_BUILD_ID) {
    languages.set(lang, config);
    localizedConfigs.set(site, languages);
  }
  return config;
}
export function localizeData(site: Site, lang: string): Dictionary {
  return site.localizedData?.[lang] || mergeData(site.data || {}, readToml(resolve(site.root || '.',`data.${lang}.toml`)));
}

// Older on-demand revisions keep their own copy of the translation catalog.
const legacyThemeLabels = new Map([
  ['jump_page_number', 'jump_page'],
  ['jump_page_tool', 'jump_page'],
  ['search_keywords', 'search_input'],
  ['search_tool', 'ui_search_this_site'],
  ['navigation_shortcuts', 'navigation'],
]);

export function t(key: string, lang: string, site?: Site, kind = 'theme', count?: number): string {
  const config = site?.config || {};
  const form = count === 1 ? key + '_one' : key;
  const translations = lang === (site?.defaultLanguage || 'zh-CN') ? config.translations : config.languages?.[lang]?.translations;
  const override = translations?.[`${kind}_${form}`] || translations?.[`${kind}_${key}`];
  if (override) return String(override);
  // Framework attribution follows the actual renderer after migration.
  if (key === 'built_with') return lang.startsWith('zh') ? '本站及主题基于 Astro 构建' : 'Built with Astro';
  const overridePath = kind === 'theme' ? config.extra?.i18n?.catalog_path : config.extra?.i18n?.activity_catalog_path;
  // A custom generic label takes precedence even over a bundled singular form.
  const custom = site?.publication
    ? site.publication.customCatalogs?.[kind] ?? {}
    : overridePath ? readToml(resolve(site?.root || '.', overridePath)) : {};
  const bundled = site?.publication ? site.publication.catalogs[kind] ?? {} : readToml(themePath('locales', kind + '.toml'));
  for (const code of [lang, lang.startsWith('zh') ? 'zh' : 'en', 'en']) {
    const label = custom[code]?.[form] ?? custom[code]?.[key] ?? bundled[code]?.[form] ?? bundled[code]?.[key];
    if (label != null) return String(label);
  }
  if (site?.publication && kind === 'theme') {
    if (key === 'music_empty') return lang.startsWith('zh') ? '暂无公开歌单' : 'No public playlist yet';
    if (key === 'equipment_empty') return lang.startsWith('zh') ? '暂无装备' : 'No equipment listed yet';
    const previousLabel = legacyThemeLabels.get(key);
    if (previousLabel) return t(previousLabel, lang, site);
  }
  return key;
}
export function aiTranslationLabel(document: Document, lang: string, site: Site) {
  const unreviewed = document.extra.ai_translation === true && document.extra.translation_reviewed === false;
  const label = t('ai_translation', lang, site, 'activity');
  const text = unreviewed
    ? t('ai_translation_unreviewed', lang, site, 'activity').replace('{label}', () => label)
    : label;
  return { text, unreviewed };
}

export function languageName(code: string, site?: Site): string {
  return site?.config.extra?.i18n?.language_names?.[code] ||
    (code.startsWith('zh') ? '中文' : code.startsWith('en') ? 'English' : code);
}
export function localeHome(lang: string, site: Site): string {
  return lang === site.defaultLanguage ? '/' : `/${lang}/`;
}
const routeKey = (path: string) => path.replace(/\/+$/, '') || '/';
const documentsByUrl = new WeakMap<Site, Map<string, Document>>();

function documentAt(site: Site, key: string) {
  if (!site.publication && !process.env.WONDERSHINE_BUILD_ID) {
    return site.documents.find(doc => routeKey(doc.url) === key) ?? site.sections.find(doc => routeKey(doc.url) === key);
  }
  let documents = documentsByUrl.get(site);
  if (!documents) {
    documents = new Map();
    for (const document of [...site.documents, ...site.sections]) {
      const url = routeKey(document.url);
      if (!documents.has(url)) documents.set(url, document);
    }
    documentsByUrl.set(site, documents);
  }
  return documents.get(key);
}

export function localizeUrl(path: string, lang: string, site: Site): string {
  if (!path || !path.startsWith('/') || path.startsWith('//') || lang === site.defaultLanguage) return path;
  const [route] = path.split(/[?#]/);
  const suffix = path.slice(route.length);
  if (route === '/') return localeHome(lang, site) + suffix;
  const key = routeKey(route);
  const source = documentAt(site, key);
  const translated = source?.lang === lang && isPublic(source, site) ? source : source?.translations?.find(doc => doc.lang === lang && isPublic(doc, site));
  if (translated) return translated.url + suffix;
  const [, taxonomy, ...rest] = key.split('/');
  const term = rest.join('/');
  const configuredTaxonomies = site.config.languages?.[lang]?.taxonomies;
  const definition = configuredTaxonomies?.find((item: Dictionary) => item.name === taxonomy);
  if (definition) {
    let decodedTerm = term;
    try { if (term) decodedTerm = decodeURIComponent(term); } catch { /* A literal percent is valid in a taxonomy name. */ }
    const matches = site.documents.some(doc =>
      doc.lang === lang && isPublic(doc, site) && doc.taxonomies[taxonomy]?.some(value => {
        const slug = taxonomySlug(site, value);
        return !term || slug === term || slug === decodedTerm;
      })
    );
    const destination = `/${lang}${route}`;
    if (matches) return destination + suffix;
    if (rest.length > 1 && definition.paginate_by > 0) {
      const paginated = pageRoutes(site).some(page => page.lang === lang && page.taxonomy === taxonomy
        && (routeKey(page.path) === routeKey(destination) || routeKey(page.path) === `/${lang}/${taxonomy}/${decodedTerm}`));
      if (paginated) return destination + suffix;
    }
  }
  // Static list pages have no separate content document for the menu to translate.
  if (!source && /(?:\/filter\/(?:article|thread)|\/[1-9]\d*)$/.test(key)) {
    const listing = pageAt(site, route);
    if (listing?.document && listing.page && !listing.redirect) {
      const destinations = languageDestinations(site, listing.lang, listing.document, listing.path);
      const target = destinations.find(item => item.code === lang && item.alternate);
      if (target) return target.url + suffix;
    }
  }
  return path;
}
const taxonomyPaths = new WeakMap<Site, Set<string>>();

// Resolve only routes that were generated for this site, preferring the current language.
export function taxonomyUrl(site: Site, lang: string, kind: string, term?: string): string | undefined {
  let paths = taxonomyPaths.get(site);
  if (!paths) {
    paths = new Set(pageRoutes(site)
      .filter(route => (route.type === 'taxonomy' || route.type === 'taxonomy-list') && !route.redirect && (route.page ?? 1) === 1)
      .map(route => route.path));
    taxonomyPaths.set(site, paths);
  }
  const suffix = term === undefined ? kind + '/' : kind + '/' + taxonomySlug(site, term) + '/';
  const path = localeHome(lang, site) + suffix;
  if (paths.has(path)) return path;
  if (lang !== site.defaultLanguage && paths.has('/' + suffix)) return '/' + suffix;
}

interface ArchiveNavigation {
  url?: string;
  years: Map<string, string>;
  months: Map<string, string>;
}
const archiveLinks = new WeakMap<Site, Map<string, ArchiveNavigation>>();

export function archiveNavigation(site: Site, lang: string): ArchiveNavigation {
  let byLanguage = archiveLinks.get(site);
  if (!byLanguage) {
    byLanguage = new Map();
    archiveLinks.set(site, byLanguage);
  }
  const cached = byLanguage.get(lang);
  if (cached) return cached;

  const translated = localizeUrl('/archives/', lang, site);
  const preferred = translated === '/archives/' ? localeHome(lang, site) + 'archives/' : translated;
  const routes = pageRoutes(site);
  const root = archiveRoot(routes, lang, preferred);
  const years = new Map<string, string>();
  const months = new Map<string, string>();
  if (root) {
    for (const page of routes) {
      if (page.document !== root.document || page.redirect) continue;
      for (const post of page.items ?? []) {
        if (!post.date) continue;
        const month = archiveMonth(post.date, site.config.timezone);
        const year = month.split('-')[0];
        if (!years.has(year)) years.set(year, page.path + '#' + year);
        if (!months.has(month)) months.set(month, page.path + '#' + month);
      }
    }
  }
  const navigation = {url: root?.path, years, months};
  byLanguage.set(lang, navigation);
  return navigation;
}

export function archiveUrl(site: Site, lang: string) {
  return archiveNavigation(site, lang).url;
}

// Public page URLs, aliases and layout names can all differ on a translated site.
const specialPages = new WeakMap<Site, Map<string, Document>>();
export function sitePageUrl(site: Site, lang: string, name: string): string | undefined {
  const standard = '/' + name + '/';
  const localized = localizeUrl(standard, lang, site);
  const path = localeHome(lang, site) + name + '/';
  const direct = documentAt(site, routeKey(localized === standard ? path : localized));
  if (direct?.lang === lang && isPublic(direct, site)) return direct.url;

  let pages = specialPages.get(site);
  if (!pages) {
    pages = new Map();
    for (const page of [...site.documents, ...site.sections]) {
      if (!isPublic(page, site)) continue;
      for (const alias of page.aliases) pages.set(alias, page);
      const layout = localeHome(page.lang, site) + page.layout + '/';
      if (page.layout && !pages.has(layout)) pages.set(layout, page);
    }
    specialPages.set(site, pages);
  }
  const page = pages.get(path);
  if (page?.lang === lang && isPublic(page, site)) return page.url;
}

export function copyrightUrl(site: Site, lang: string, document: Document) {
  const url = document.extra.reprint_url || document.extra.copyright_url;
  return url ? localizeUrl(url, lang, site) : sitePageUrl(site, lang, 'copyright');
}

export function subscriptionUrl(site: Site, lang: string): string | undefined {
  const page = sitePageUrl(site, lang, 'subscribe');
  if (page) return page;
  const home = localeHome(lang, site);
  const filename = defaultFeedFilename(siteFeedFilenames(site.config, lang));
  return filename && home + filename;
}

export function languageDestinations(site: Site, lang: string, doc?: Document, path = doc?.url) {
  const current = path && path !== doc?.url ? pageAt(site, path) : undefined;
  const view = current?.activityViews?.find(item => item.base === current.base);
  return site.languages.map(code => {
    const destination = {code, name: languageName(code, site), current: code === lang};
    // Taxonomies share a term ID, but each language has its own pagination.
    if (current?.taxonomy) {
      const base = taxonomyUrl(site, code, current.taxonomy, current.term);
      const listing = base && pageAt(site, base);
      if (!listing || listing.lang !== code || listing.term !== current.term) {
        return {...destination, url: localeHome(code, site), translated: false, alternate: false};
      }
      const page = current.page ?? 1;
      const alternate = page <= (listing.pages ?? 1);
      const url = alternate ? pagePath(listing.path, page, listing.paginatePath ?? 'page') : listing.path;
      return {...destination, url, translated: true, alternate};
    }
    const version = code === doc?.lang && isPublic(doc, site) ? doc : doc?.translations?.find(item => item.lang === code && isPublic(item, site));
    let url = version?.url || localeHome(code, site);
    let alternate = Boolean(version);
    if (version && current?.page) {
      const listing = pageAt(site, version.url);
      const targetView = listing?.activityViews?.find(item => item.kind === view?.kind);
      const base = view ? targetView?.base : listing?.base;
      const pages = targetView?.pages ?? listing?.pages ?? 0;
      alternate = Boolean(base && current.page <= pages);
      if (alternate && base) url = pagePath(base, current.page, listing?.paginatePath ?? 'page');
      else if (targetView) url = targetView.base;
    }
    return {...destination, url, translated: Boolean(version), alternate};
  });
}
