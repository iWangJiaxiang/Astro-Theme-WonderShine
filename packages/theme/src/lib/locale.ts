import { readFileSync, existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'smol-toml';
import { defaultFeedFilename, feedFilenames, siteFeedFilenames } from './feed-config';
import { themePath } from './theme-paths';
import type { Site, Document } from './types';
import { isPublic, taxonomySlug } from './queries';

type Dictionary = Record<string, any>;
const catalogs = new Map<string, {version:string;data:Dictionary}>();
function readToml(file: string): Dictionary {
  if (!existsSync(file)) return {};
  return parse(readFileSync(file, 'utf8'));
}
function readCatalog(file: string): Dictionary {
  const stat = statSync(file, { throwIfNoEntry: false });
  if (!stat) {
    catalogs.delete(file);
    return {};
  }
  const version = `${stat.ino}:${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}`;
  const cached = catalogs.get(file);
  if (cached?.version === version) return cached.data;
  const data = parse(readFileSync(file, 'utf8'));
  catalogs.set(file, { version, data });
  return data;
}
export function mergeLocale(base: Dictionary, overlay: Dictionary): Dictionary {
  const result = { ...base };
  for (const [key, value] of Object.entries(overlay)) {
    result[key] = value && typeof value === 'object' && !Array.isArray(value) &&
      base[key] && typeof base[key] === 'object' && !Array.isArray(base[key])
      ? mergeLocale(base[key], value) : value;
  }
  return result;
}
export function localizeConfig(site: Site, lang: string): Dictionary {
  const defaults = readToml(themePath('defaults/config.toml')).extra || {};
  const skeleton = {site:{logo:'/img/logo.webp',analytics:{},author:{}},style:{theme_light_skin:'#425AEF',theme_dark_skin:'#f2b94b',color_scheme:'system',translate:{}},nav:{right:{}},tool:{rightside:{},right_menu:{},nav_music:{},snackbar:{}},other:{loading_box:{},lazyload:{}},post:{abstract:{},copyrights:{}},sidebar:{},footer:{},about:{},about_reward:{},comments:{barrage:{}},activity:{},lib:{},code:{},top:{global_background:{}}};
  const config:Dictionary = {...site.config,extra:mergeLocale(mergeLocale(skeleton,defaults),site.config.extra || {})};
  const language = config.languages?.[lang] || {};
  return { ...config, ...language,
    extra: mergeLocale(config.extra || {}, config.extra?.locale?.[lang] || {}) };
}
export function localizeData(site: Site, lang: string): Dictionary {
  return site.localizedData?.[lang] || mergeLocale(site.data || {}, readToml(resolve(site.root || '.',`data.${lang}.toml`)));
}
export function t(key: string, lang: string, site?: Site, kind = 'theme'): string {
  const config = site?.config || {};
  const translations = lang === (site?.defaultLanguage || 'zh-CN') ? config.translations : config.languages?.[lang]?.translations;
  const override = translations?.[`${kind}_${key}`];
  if (override) return String(override);
  // Framework attribution follows the actual renderer after migration.
  if (key === 'built_with') return lang.startsWith('zh') ? '本站及主题基于 Astro 构建' : 'Built with Astro';
  const bundled = readCatalog(themePath('locales', kind + '.toml'));
  const overridePath = kind === 'theme' ? config.extra?.i18n?.catalog_path : config.extra?.i18n?.activity_catalog_path;
  const custom = overridePath ? readCatalog(resolve(site?.root || '.', overridePath)) : undefined;
  // Try the most specific language first, then its parents, then English.
  let code = lang;
  while (code) {
    const value = custom?.[code]?.[key] ?? bundled[code]?.[key];
    if (value != null) return String(value);
    const separator = code.lastIndexOf('-');
    if (separator < 0) break;
    code = code.slice(0, separator);
  }
  return String(custom?.en?.[key] ?? bundled.en?.[key] ?? key);
}
export function languageName(code: string, site?: Site): string {
  return site?.config.extra?.i18n?.language_names?.[code] ||
    (code.startsWith('zh') ? '中文' : code.startsWith('en') ? 'English' : code);
}
export function localeHome(lang: string, site: Site): string {
  return lang === site.defaultLanguage ? '/' : `/${lang}/`;
}
const routeKey = (path: string) => path.replace(/\/+$/, '') || '/';
export function localizeUrl(path: string, lang: string, site: Site): string {
  if (!path || !path.startsWith('/') || path.startsWith('//') || lang === site.defaultLanguage) return path;
  const [route] = path.split(/[?#]/);
  const suffix = path.slice(route.length);
  if (route === '/') return localeHome(lang, site) + suffix;
  const all = [...site.documents, ...site.sections];
  const source = all.find(doc => routeKey(doc.url) === routeKey(route));
  const translated = source?.lang === lang && isPublic(source, site) ? source : source?.translations?.find(doc => doc.lang === lang && isPublic(doc, site));
  if (translated) return translated.url + suffix;
  const [, taxonomy, term, ...tail] = routeKey(route).split('/');
  const definition = site.config.languages?.[lang]?.taxonomies?.find((item: { name: string }) => item.name === taxonomy);
  if (!definition) return path;
  const documents = site.documents.filter(doc => doc.lang === lang && doc.taxonomies[taxonomy]?.length && isPublic(doc, site));
  if (!term) return documents.length ? `/${lang}${route}` + suffix : path;
  let decoded = term;
  try { decoded = decodeURIComponent(term); } catch { /* A safe slug may contain a literal percent sign. */ }
  const count = documents.filter(doc => doc.taxonomies[taxonomy].some(value => {
    const slug = taxonomySlug(site, value);
    return slug === term || slug === decoded;
  })).length;
  if (!count) return path;
  if (!tail.length || (tail.length === 1 && definition.feed && feedFilenames(site.config, lang).includes(tail[0]))) {
    return `/${lang}${route}` + suffix;
  }
  if (tail.length === 2 && /^[1-9]\d*$/.test(tail[1]) && definition.paginate_by > 0 &&
      Number(tail[1]) <= Math.ceil(count / definition.paginate_by)) {
    const targetSegment = definition.paginate_path || 'page';
    const original = site.config.taxonomies?.find((item: { name: string }) => item.name === taxonomy);
    if (tail[0] === targetSegment) return `/${lang}${route}` + suffix;
    if (original && tail[0] === (original.paginate_path || 'page')) {
      return `/${lang}/${taxonomy}/${term}/${targetSegment}/${tail[1]}/` + suffix;
    }
  }
  return path;
}
export function subscriptionUrl(site: Site, lang: string): string | undefined {
  const home = localeHome(lang, site);
  const localized = localizeUrl('/subscribe/', lang, site);
  const page = [...site.documents, ...site.sections].find(doc =>
    doc.lang === lang && (doc.url === home + 'subscribe/' || doc.url === localized || doc.aliases.includes(home + 'subscribe/')) && isPublic(doc, site));
  if (page) return page.url;
  const filename = defaultFeedFilename(siteFeedFilenames(site.config, lang));
  return filename && home + filename;
}

export function languageDestinations(site: Site, lang: string, doc?: Document) {
  return site.languages.map(code => {
    const version = code === doc?.lang && isPublic(doc, site) ? doc : doc?.translations?.find(item => item.lang === code && isPublic(item, site));
    return { code, name: languageName(code, site), current: code === lang,
      url: version?.url || localeHome(code, site), translated: Boolean(version) };
  });
}
