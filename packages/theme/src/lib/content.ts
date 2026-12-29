import { createHash } from 'node:crypto';
import { articleBundle, filenameInfo, localizedArticlePath } from './article-paths';
import { lstatSync } from 'node:fs';
import { lstat, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { trackingScript } from './tracking-script';
import { sitePageUrl } from './locale';
import { siteTimeZone } from './date-display';
import { buildReferenceIndex, isPublic } from './queries';
import { themePath } from './theme-paths';
import { parse } from 'smol-toml';
import { parseTOML, ParseError } from 'toml-eslint-parser';
import { dateParts, normalizedDate } from './date-parts';
import { readDocumentHeader } from './document-header';
import { renderMarkdown, type MarkdownContext } from './markdown';
import { slugify } from './slugify';
import { canonicalPath, safePathSegment, stripDatePrefix } from './content-paths';
import { localeConfig, mergeData, normalizeLayout, paginationSize } from './site-config';
export { mergeData, localeConfig, normalizeLayout, paginationSize } from './site-config';
import { collectionDirectorySegments, type CollectionSections } from './collection-paths';
import type { ContentAsset, DataRecord, Document, Site } from './types';

export interface LoadSiteOptions { root?: string; includeDrafts?: boolean; }

// smol-toml can roll an impossible bare date into the following month. Use the
// strict TOML grammar for suspicious input so dates in comments and prose remain ordinary text.
function checkLiteralDates(header: string): void {
  for (const [day] of header.matchAll(/\d{4}-\d{2}-\d{2}/g)) {
    if (dateParts(day)) continue;
    try {
      parseTOML(header, {tomlVersion: '1.1'});
    } catch (error) {
      if (!(error instanceof ParseError)) throw error;
      const line = header.split('\n')[error.lineNumber - 1];
      throw new Error(error.message + ': ' + line.trim());
    }
    break;
  }
}

export function parseFrontmatter(source: string, filename = 'document'): { data: DataRecord; body: string } {
  const document = readDocumentHeader(source.replace(/\r\n/g, '\n'));
  if (document.issue === 'opening') throw new Error(`Expected TOML frontmatter in ${filename}`);
  if (document.issue === 'closing') throw new Error(`Expected closing TOML frontmatter delimiter in ${filename}`);
  try {
    if (document.issue === 'invalid') throw document.error;
    checkLiteralDates(document.header);
    return { data: document.metadata, body: document.body };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid TOML frontmatter in ${filename}: ${detail}`);
  }
}

async function readToml(filename: string, optional = false): Promise<DataRecord> {
  try { return parse(await readFile(filename, 'utf8')); }
  catch (error) { if (optional && (error as NodeJS.ErrnoException).code === 'ENOENT') return {}; throw error; }
}

export async function walk(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(entries.filter(entry => !entry.name.startsWith('.')).map(async entry => {
    const filename = path.join(directory, entry.name);
    // Do not read content or assets outside the source tree via symlinks.
    return entry.isDirectory() ? walk(filename) : entry.isFile() ? [filename] : [];
  }));
  return files.flat().sort();
}

// Astro gives files copied from the site's public directories precedence over endpoints.
export function hasStaticFile(root: string, url: string): boolean {
  for (const directory of ['public', 'static']) {
    const source = path.join(root, directory);
    const file = path.join(source, url);
    if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) continue;
    // Match the asset copy filter for overrides such as .well-known/ard.json.
    let parent = path.dirname(file);
    while (parent.startsWith(source + path.sep)) {
      if (!lstatSync(parent, { throwIfNoEntry: false })?.isDirectory()) break;
      parent = path.dirname(parent);
    }
    if (parent === source && lstatSync(source, { throwIfNoEntry: false })?.isDirectory()) return true;
  }
  return false;
}

function dateValue(value: unknown, field: string, relativePath: string): string | undefined {
  if (value === undefined || value === '') return;
  const source = value instanceof Date ? value.toISOString() : value;
  const date = typeof source === 'string' ? normalizedDate(source) : undefined;
  if (!date) throw new Error(`Invalid ${field} in content/${relativePath}: ${String(source)}`);
  return date;
}

function collectAssets(contentRoot: string, assetFiles: string[], documents: Document[], visible: (owner: Document) => boolean): ContentAsset[] {
  const ownersByDirectory = new Map<string, Document[]>();
  for (const doc of documents) {
    if (!/(?:^|\/)_?index(?:\.[^/.]+)?\.md$/.test(doc.relativePath)) continue;
    const directory = path.posix.dirname(doc.relativePath);
    const owners = ownersByDirectory.get(directory);
    if (owners) owners.push(doc);
    else ownersByDirectory.set(directory, [doc]);
  }
  const allAssets = new Map<string, ContentAsset>();
  for (const filename of assetFiles) {
    const relative = path.relative(contentRoot, filename).split(path.sep).join('/');
    let directory = path.posix.dirname(relative);
    let owners = ownersByDirectory.get(directory);
    while (!owners && directory !== '.') {
      directory = path.posix.dirname(directory);
      owners = ownersByDirectory.get(directory);
    }
    for (const owner of owners ?? []) {
      if (!visible(owner)) continue;
      const suffix = path.posix.relative(directory, relative);
      const asset = { source: filename, path: `${owner.path}${suffix}` };
      // Older albums use the source directory's absolute URL for their own cover.
      if (owner.kind === 'section' && relative.startsWith('collections/') && owner.extra.cover === '/' + relative) {
        owner.extra = { ...owner.extra, cover: asset.path };
      }
      owner.assets.push(asset);
      const existing = allAssets.get(asset.path);
      if (existing && existing.source !== asset.source) throw new Error(`Content asset collision at ${asset.path}`);
      allAssets.set(asset.path, asset);
    }
  }
  return [...allAssets.values()];
}

export async function siteSettings(root: string) {
  const userConfig = await readToml(path.join(root, 'config.toml'));
  const theme = await readToml(themePath('defaults/config.toml'));
  const config = mergeData({ extra: theme.extra || {} }, userConfig);
  config.timezone = siteTimeZone(userConfig.timezone);
  const custom = config.extra.site.analytics?.custom;
  if (custom?.enable === true) custom.script = trackingScript(custom.script);
  // Theme demo SEO text is not a site's authored description.
  config.extra.site = { ...config.extra.site, seo: userConfig.extra?.site?.seo ?? '' };
  if (process.env.ASTRO_SITE_URL) config.base_url = new URL(process.env.ASTRO_SITE_URL).href.replace(/\/$/, '');
  const defaultLanguage = String(config.default_language || 'en');
  const languages = [defaultLanguage, ...Object.keys(config.languages || {}).filter(lang => lang !== defaultLanguage)];
  const aliasesFile = path.join(root, 'compatibility/heading-aliases.json');
  try { config.headingAliases = JSON.parse(await readFile(aliasesFile, 'utf8')); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  const data = await readToml(path.join(root, 'data.toml'), true);
  const localizedData: Record<string, DataRecord> = {};
  for (const lang of languages) localizedData[lang] = lang === defaultLanguage ? data : mergeData(data, await readToml(path.join(root, `data.${lang}.toml`), true));
  // Published readers have no source directory. Capture available artwork with the settings.
  const personalityImages: Record<string, string> = {};
  for (const language of languages) {
    const author = localeConfig({ config }, language).extra?.site?.author;
    const mbti = String(author?.mbti ?? '').toLowerCase();
    if (!/^[ie][ns][tf][jp]$/.test(mbti)) continue;
    const image = `/img/mbti/${mbti}.svg`;
    if (hasStaticFile(root, image)) personalityImages[language] = image;
  }
  return { root, config, data, localizedData, languages, defaultLanguage, personalityImages };
}

/** One read of the source tree provides both asset ownership and the inputs to Markdown. */
export async function readSiteIndex(options: LoadSiteOptions = {}) {
  const root = path.resolve(options.root || process.env.ASTRO_SITE_ROOT || process.cwd());
  const settings = await siteSettings(root);
  const { config, localizedData, languages, defaultLanguage } = settings;
  const termIds = new Map<string, Record<string, Set<string>>>();
  for (const lang of languages) {
    const dictionary: Record<string, Set<string>> = {};
    for (const kind of ['tags', 'categories']) {
      const rows = localizedData[lang].post?.[kind] ?? [];
      if (!Array.isArray(rows)) throw new Error(`Expected an array for post.${kind} (${lang})`);
      const ids = new Set<string>();
      for (const row of rows) {
        const id = typeof row === 'string' ? row : row?.id;
        if (typeof id !== 'string' || !id.trim() || ids.has(id)) {
          throw new Error(`Expected a unique, nonempty ID in post.${kind} (${lang}): ${JSON.stringify(id)}`);
        }
        ids.add(id);
      }
      dictionary[kind] = ids;
    }
    termIds.set(lang, dictionary);
  }
  const contentRoot = path.join(root, 'content');
  if (!(await lstat(contentRoot)).isDirectory()) throw new Error(`Expected a content directory at ${contentRoot}`);
  const files = await walk(contentRoot);
  const markdownFiles = files.filter(filename => filename.endsWith('.md'));
  const collectionSections: CollectionSections = new Map();
  const sources = await Promise.all(markdownFiles.map(async filename => {
    const relativePath = path.relative(contentRoot, filename).split(path.sep).join('/');
    const source = await readFile(filename, 'utf8');
    const { data: frontmatter, body } = parseFrontmatter(source, relativePath);
    const publicationDigest = relativePath.startsWith('threads/')
      ? createHash('sha256').update(source.replace(/\r\n/g, '\n')).digest('hex')
      : undefined;
    const info = filenameInfo(relativePath, languages, defaultLanguage);
    if (info.stem.startsWith('collections/') && info.stem.endsWith('/_index')) {
      collectionSections.set(relativePath, frontmatter);
    }
    return { relativePath, frontmatter, body, info, publicationDigest };
  }));
  const strategy = config.slugify?.paths;
  const pathSegment = strategy === 'safe' || strategy === 'off' ? safePathSegment : slugify;
  const all: Document[] = sources.map(({ relativePath, frontmatter, body, info, publicationDigest }) => {
    const basename = path.posix.basename(info.stem);
    const isSection = basename === '_index';
    const isBundle = basename === 'index';
    const directory = path.posix.dirname(info.stem);
    let slug = typeof frontmatter.slug === 'string' ? frontmatter.slug : isSection || isBundle ? path.posix.basename(directory) : basename;
    if (slug === '.') slug = '';
    if (config.slugify?.paths_keep_dates !== true && !frontmatter.slug) slug = stripDatePrefix(slug);
    slug = pathSegment(slug);
    let publicPath: string;
    if (typeof frontmatter.path === 'string') publicPath = canonicalPath(frontmatter.path);
    else {
      const parentDirectory = isBundle ? path.posix.dirname(directory) : directory;
      const directories = parentDirectory === '.' ? [] : parentDirectory.split('/');
      const segments = directories[0] === 'collections'
        ? collectionDirectorySegments(directories, collectionSections, info.lang, defaultLanguage)
        : directories;
      const normalizedSegments = segments.map(pathSegment);
      if (!isSection) normalizedSegments.push(slug);
      if (info.lang !== defaultLanguage) normalizedSegments.unshift(info.lang);
      publicPath = canonicalPath(normalizedSegments.join('/'));
    }
    const kind = isSection ? 'section' : relativePath.startsWith('articles/') ? 'article' : frontmatter.extra?.kind === 'thread' || relativePath.startsWith('threads/') ? 'thread' : relativePath.startsWith('topics/') ? 'topic' : 'page';
    const date = dateValue(frontmatter.date, 'date', relativePath);
    if (kind === 'article' && !date) {
      throw new Error(`Missing or invalid article date in content/${relativePath}: set date in the TOML frontmatter`);
    }
    const taxonomies: Record<string, string[]> = {};
    for (const [name, values] of Object.entries(frontmatter.taxonomies || {})) {
      if (name === 'tags' || name === 'categories') {
        if (!Array.isArray(values)) throw new Error(`Expected an array for taxonomies.${name} in content/${relativePath}`);
        for (const id of values) {
          if (typeof id !== 'string' || !id.trim() || !termIds.get(info.lang)![name].has(id)) {
            throw new Error(`Unknown taxonomies.${name} ID ${JSON.stringify(id)} in content/${relativePath} (${info.lang}). Register it in post.${name} in the site's data.toml or language override.`);
          }
        }
      }
      taxonomies[name] = Array.isArray(values) ? values.map(String) : [];
    }
    return {
      id: String(frontmatter.extra?.id || info.group), relativePath, publicationDigest, path: publicPath, url: publicPath,
      lang: info.lang, title: String(frontmatter.title || ''), description: String(frontmatter.description || '').trim(),
      date, updated: dateValue(frontmatter.updated, 'updated', relativePath), draft: Boolean(frontmatter.draft),
      extra: frontmatter.extra || {}, taxonomies, body, html: '', toc: [], aliases: (frontmatter.aliases || []).map((alias: string) => {
        // Aliases containing a file extension (e.g. legacy .html URLs) remain file routes.
        const normalized = canonicalPath(String(alias));
        return /\.[a-z0-9]+\/$/i.test(normalized) ? normalized.slice(0, -1) : normalized;
      }), translations: [], kind, layout: normalizeLayout(frontmatter.layout || frontmatter.template), slug, weight: Number(frontmatter.weight) || 0,
      render: frontmatter.render !== false, transparent: Boolean(frontmatter.transparent), paginateBy: paginationSize(frontmatter.paginate_by, relativePath),
      childLayout: normalizeLayout(frontmatter.child_layout || frontmatter.page_template), parent: undefined, ancestors: [], frontmatter, assets: [], wordCount: 0, readingTime: 0,
    } satisfies Document;
  });
  const sections = all.filter(doc => doc.kind === 'section');
  const bySource = new Map(all.map(doc => [doc.relativePath, doc]));
  const byGroup = new Map<string, Document[]>();
  for (const doc of all) {
    const group = filenameInfo(doc.relativePath, languages, defaultLanguage).group;
    // Resolve the shared slug before rendering links or assigning bundle assets.
    const bundle = articleBundle(group);
    const original = bundle && bySource.get(group);
    const originalSlug = original?.frontmatter.slug;
    if (bundle && typeof originalSlug === 'string' && originalSlug &&
        original?.path === canonicalPath(localizedArticlePath(bundle.year, originalSlug, defaultLanguage, defaultLanguage))) {
      doc.slug = originalSlug;
      doc.path = canonicalPath(localizedArticlePath(bundle.year, originalSlug, doc.lang, defaultLanguage));
      doc.url = doc.path;
    }
    byGroup.set(group, [...(byGroup.get(group) || []), doc]);
    let directory = path.posix.dirname(doc.relativePath);
    if (doc.kind === 'section') directory = path.posix.dirname(directory);
    while (true) {
      const prefix = directory === '.' ? '' : `${directory}/`;
      const section = bySource.get(`${prefix}_index${doc.lang === defaultLanguage ? '' : `.${doc.lang}`}.md`) ||
        bySource.get(`${prefix}_index.md`);
      if (section && section !== doc) {
        if (!doc.parent) doc.parent = section.relativePath;
        doc.ancestors.unshift(section.relativePath);
        if (!doc.layout && section.childLayout) doc.layout = section.childLayout;
        if (section.draft) doc.draft = true;
      }
      if (directory === '.') break;
      directory = path.posix.dirname(directory);
    }
  }
  for (const group of byGroup.values()) for (const doc of group) doc.translations = group.filter(other => other !== doc && (options.includeDrafts || !other.draft));
  const now = Date.now();
  const visibility = { config, sections, bySource };
  const publicSources = new Set(all.filter(doc => isPublic(doc, visibility, now)).map(doc => doc.relativePath));
  const assets = collectAssets(contentRoot, files.filter(filename => !filename.endsWith('.md')), all,
    owner => options.includeDrafts === true || publicSources.has(owner.relativePath));
  const visible = all.filter(doc => options.includeDrafts || !doc.draft);
  const paths = new Map<string, string>();
  for (const doc of visible) {
    if (doc.render) {
      for (const pathname of [doc.path, ...doc.aliases]) {
        const existing = paths.get(pathname);
        if (existing && existing !== doc.relativePath) throw new Error(`Content route collision at ${pathname}: ${existing} and ${doc.relativePath}`);
        paths.set(pathname, doc.relativePath);
      }
    }
  }
  const site: Site = {
    ...settings, sections, assets,
    documents: visible.filter(doc => doc.kind !== 'section'),
  };
  return { site, bySource, publicSources, visible };
}

type SiteIndex = Awaited<ReturnType<typeof readSiteIndex>>;
type RenderBody = (body: string, context: MarkdownContext) => ReturnType<typeof renderMarkdown>;

/** Keep unpublished targets available for strict link checks, never for public routes. */
export function renderSite(index: SiteIndex, renderBody: RenderBody = renderMarkdown): Site {
  const { site, bySource, publicSources, visible } = index;
  const { root, config } = site;
  const linkWarnings: string[] = [];
  for (const doc of visible) {
    const anchorLinks = doc.frontmatter.insert_anchor_links || [...doc.ancestors].reverse().map(source => bySource.get(source)?.frontmatter.insert_anchor_links).find(Boolean) || 'none';
    const referencedSources = publicSources.has(doc.relativePath) ? new Set<string>() : undefined;
    const rendered = renderBody(doc.body, {
      root, document: doc, config, documentsBySource: bySource, insertAnchorLinks: anchorLinks, referencedSources,
      wechatPage: doc.body.includes('subscribe_list') ? sitePageUrl(site, doc.lang, 'wechat') : undefined,
    });
    Object.assign(doc, rendered);
    for (const target of referencedSources || []) {
      if (!publicSources.has(target)) {
        linkWarnings.push(`Unpublished content reference: content/${doc.relativePath} -> content/${target}`);
      }
    }
  }
  if (linkWarnings.length) {
    const message = linkWarnings.join('\n');
    if (config.markdown?.strict_content_links === true) throw new Error(message);
    console.warn(message);
  }
  if (config.extra.activity?.enable) {
    site.referenceIndex = buildReferenceIndex(site, bySource, publicSources);
  }
  return site;
}

export async function loadSite(options: LoadSiteOptions = {}): Promise<Site> {
  return renderSite(await readSiteIndex(options));
}

export async function loadSiteAssets(root: string): Promise<Pick<Site, 'config' | 'assets'>> {
  const { site } = await readSiteIndex({ root });
  return { config: site.config, assets: site.assets };
}
