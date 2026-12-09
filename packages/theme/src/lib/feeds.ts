import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';
import type { Document, Site } from './types';
import { activeMilliseconds, articleReferences, byDate, isPublic, groupTaxonomyDocuments, taxonomyDocuments, taxonomyName, taxonomySlug } from './queries';
import { defaultFeedFilenames, feedFilenames, siteFeedFilenames } from './feed-config';
import { localeHome, t } from './locale';
import { localeConfig } from './content';

export const xml = (value: unknown) => String(value ?? '')
  .replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '\uFFFD')
  .replace(/[<>&"']/g, char => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[char]!));
interface FeedLink { lang: string; href: string }
export interface Feed {
  path: string;
  lang: string;
  kind: string;
  items: Document[];
  alternates: FeedLink[];
  titleSuffix?: string;
  sectionPath?: string;
}

export function sectionFeedFilenames(site: Site, section: Document): string[] {
  if (section.kind !== 'section') return [];
  const enabled = section.frontmatter.generate_feeds;
  if (enabled === true) {
    // Explicit section feeds may exist without an HTML index.
    if (isPublic({ ...section, render: true }, site)) return feedFilenames(site.config, section.lang);
  } else if (enabled !== false && section.layout === 'collection-detail' && isPublic(section, site)
    && siteFeedFilenames(site.config, section.lang).includes('rss.xml')) {
    return ['rss.xml'];
  }
  return [];
}

export function feeds(site: Site): Feed[] {
  const result = new Map<string, Feed>();
  const translations = new Map<string, Feed[]>();
  const addScope = (scope: string[], prefix: string, lang: string, names: string[], items: Document[], metadata: Pick<Feed, 'titleSuffix' | 'sectionPath'> = {}, includeSectionPages = false) => {
    const eligible = items.filter(doc => doc.lang === lang && doc.date && doc.extra.in_feed !== false && isPublic(doc, site)).sort(byDate);
    const timeline = eligible.filter(doc => doc.kind === 'article' || doc.kind === 'thread' ||
      (doc.kind === 'page' && doc.relativePath.startsWith('collections/')));
    for (const filename of names) {
      if (!defaultFeedFilenames.includes(filename)) throw new Error(`Unsupported feed layout: ${filename}`);
      const kind = filename.slice(0, -4);
      const pathname = `${prefix}${kind}`;
      if (result.has(pathname)) throw new Error(`Duplicate feed route: ${pathname}.xml`);
      const entries = kind === 'atom' ? eligible.filter(doc => doc.kind !== 'thread' && doc.kind !== 'topic')
        : kind === 'threads' ? eligible.filter(doc => doc.kind === 'thread')
        : kind === 'articles' ? timeline.filter(doc => doc.kind !== 'thread')
        : includeSectionPages ? eligible.filter(doc => doc.kind !== 'topic') : timeline;
      const feed: Feed = { path: pathname, lang, kind, items: entries, alternates: [], ...metadata };
      result.set(pathname, feed);
      const key = JSON.stringify([...scope, kind]);
      const group = translations.get(key);
      if (group) group.push(feed);
      else translations.set(key, [feed]);
    }
  };
  for (const lang of site.languages) {
    const language = site.config.languages?.[lang] || {};
    const prefix = localeHome(lang, site).slice(1);
    const names = siteFeedFilenames(site.config, lang);
    if (names.length) addScope(['site'], prefix, lang, names, site.documents);
    const taxonomies = lang === site.defaultLanguage ? site.config.taxonomies : language.taxonomies;
    for (const taxonomy of taxonomies || []) {
      if (!taxonomy.feed) continue;
      const docs = taxonomyDocuments(site, lang, taxonomy.name);
      const groups = groupTaxonomyDocuments(docs, taxonomy.name);
      for (const term of [...groups.keys()].sort()) {
        const termPath = `${prefix}${taxonomy.name}/${taxonomySlug(site, term)}/`;
        addScope(['taxonomy', taxonomy.name, term], termPath, lang, feedFilenames(site.config, lang), groups.get(term)!, {
          titleSuffix: taxonomyName(site, taxonomy.name, term, lang),
          sectionPath: `/${termPath}`,
        });
      }
    }
  }
  const sectionsBySource = new Map(site.sections.map(section => [section.relativePath, section]));
  const sectionFeeds = new Map<Document, { names: string[]; docs: Document[] }>();
  for (const section of site.sections) {
    const names = sectionFeedFilenames(site, section);
    if (!names.length) continue;
    if (section.url === localeHome(section.lang, site) && siteFeedFilenames(site.config, section.lang).length) continue;
    sectionFeeds.set(section, { names, docs: [] });
  }
  if (sectionFeeds.size) {
    for (const doc of site.documents) {
      let visibleThroughChildren = true;
      for (let index = doc.ancestors.length - 1; index >= 0; index--) {
        const section = sectionsBySource.get(doc.ancestors[index]);
        if (section) {
          const feed = sectionFeeds.get(section);
          if (feed && (visibleThroughChildren || section.layout === 'collection-detail')) feed.docs.push(doc);
        }
        if (!section?.transparent) visibleThroughChildren = false;
      }
    }
  }
  for (const [section, { names, docs }] of sectionFeeds) {
    const localeRoot = localeHome(section.lang, site);
    const source = [section, ...section.translations].map(doc => doc.relativePath).sort()[0];
    const scope = section.url === localeRoot ? ['site'] : ['section', source];
    addScope(scope, section.url.slice(1), section.lang, names, docs, {
      titleSuffix: section.title,
      sectionPath: section.render ? section.url : localeRoot,
    }, true);
  }
  for (const group of translations.values()) {
    if (group.length < 2) continue;
    const links = group.map(feed => ({
      lang: feed.lang,
      href: new URL(`/${feed.path}.xml`, site.config.languages?.[feed.lang]?.base_url ?? site.config.base_url).href,
    }));
    for (const feed of group) feed.alternates = links.filter(link => link.lang !== feed.lang);
  }
  return [...result.values()];
}

function isoDate(date?: string): string {
  const milliseconds = date ? Date.parse(date) : NaN;
  return Number.isFinite(milliseconds) ? new Date(milliseconds).toISOString() : '1970-01-01T00:00:00.000Z';
}
function author(doc: Document, config: Site['config']): string[] {
  return Array.isArray(doc.frontmatter.authors) && doc.frontmatter.authors.length ? doc.frontmatter.authors.map(String) : [String(config.author || 'Unknown')];
}

function readerText(node: DefaultTreeAdapterMap['node']): string {
  if ('value' in node) return node.value;
  if ('tagName' in node) {
    if (['script', 'style', 'template'].includes(node.tagName) || node.attrs.some(attr => attr.name === 'hidden' || (attr.name === 'aria-hidden' && attr.value === 'true'))) return '';
    if (node.tagName === 'img') return node.attrs.find(attr => attr.name === 'alt')?.value || '';
    if (node.tagName === 'br') return ' ';
  }
  if (!('childNodes' in node)) return '';
  const text = node.childNodes.map(readerText).join('');
  return 'tagName' in node && /^(?:p|div|h[1-6]|li|blockquote|pre|td|th|tr)$/.test(node.tagName) ? ` ${text} ` : text;
}

function shortText(html: string, limit: number): string {
  const text = readerText(parseFragment(html)).replace(/\s+/g, ' ').trim();
  return Array.from(text).slice(0, limit).join('');
}

export function renderFeed(site: Site, feed: Feed): string {
  const config = localeConfig(site, feed.lang);
  const absolute = (pathname: string) => new URL(pathname, config.base_url).href;
  const limit = Number.isInteger(config.feed_limit) && config.feed_limit >= 0 ? config.feed_limit : feed.items.length;
  const items = feed.items.slice(0, limit);
  const custom = feed.kind === 'threads' || feed.kind === 'timeline';
  const kindTitle = custom || feed.kind === 'articles' ? t(feed.kind, feed.lang, site, 'activity') : '';
  const title = [config.title, feed.titleSuffix, kindTitle].filter(Boolean).join(' - ');
  const link = absolute(feed.sectionPath || localeHome(feed.lang, site));
  const self = absolute(`/${feed.path}.xml`);
  const atom = feed.kind === 'atom';
  const linkTag = atom ? 'link' : 'atom:link';
  const feedType = atom ? 'application/atom+xml' : 'application/rss+xml';
  const alternates = feed.alternates.map(({ lang, href }) =>
    `<${linkTag} rel="alternate" type="${feedType}" hreflang="${xml(lang)}" href="${xml(href)}"/>`
  ).join('');
  if (atom) {
    const follow = config.extra?.feed?.follow;
    const fullContent = config.extra?.feed?.full_content_in_feed;
    const entries = items.map(doc => {
      const intro = doc.excerpt;
      const summary = intro ?? (doc.description || (fullContent ? '' : shortText(doc.html, 160)));
      return `<entry xml:base="${xml(absolute(doc.url))}"><title>${xml(doc.title || shortText(intro ?? doc.html, 70) || doc.url)}</title><link href="${xml(absolute(doc.url))}" rel="alternate" type="text/html"/><id>${xml(absolute(doc.url))}</id><published>${xml(isoDate(doc.date))}</published><updated>${xml(new Date(activeMilliseconds(doc)).toISOString())}</updated>${author(doc, config).map(name => `<author><name>${xml(name)}</name></author>`).join('')}${summary ? `<summary type="${intro ? 'html' : 'text'}">${xml(summary)}</summary>` : ''}${fullContent ? `<content type="html">${xml(doc.html)}</content>` : ''}</entry>`;
    }).join('');
    return `<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${xml(feed.lang)}"><title>${xml(title)}</title>${config.description ? `<subtitle>${xml(config.description)}</subtitle>` : ''}${config.extra?.site?.logo ? `<icon>${xml(absolute(config.extra.site.logo))}</icon>` : ''}<link href="${xml(self)}" rel="self" type="application/atom+xml"/>${alternates}<link href="${xml(link)}" rel="alternate" type="text/html"/><id>${xml(self)}</id><generator uri="https://astro.build/">Astro</generator><updated>${new Date().toISOString()}</updated>${config.author ? `<author><name>${xml(config.author)}</name></author>` : ''}${follow?.feed_id ? `<follow_challenge><feedId>${xml(follow.feed_id)}</feedId><userId>${xml(follow.user_id)}</userId></follow_challenge>` : ''}${entries}</feed>`;
  }
  const entries = items.map(doc => {
    const references = doc.kind === 'thread' ? articleReferences(site, doc, feed.lang).filter(ref => ref.chosen?.extra.in_feed !== false) : [];
    const links = references.map(ref => `<p><a href="${xml(absolute(ref.url))}">${xml(ref.title)}</a></p>`).join('');
    const itemTitle = doc.title || shortText(doc.excerpt ?? doc.html, 70) || references[0]?.title || doc.url;
    const description = custom ? doc.html : doc.excerpt ?? (xml(doc.description) || doc.html);
    return `<item><title>${xml(itemTitle)}</title><link>${xml(absolute(doc.url))}</link><guid isPermaLink="true">${xml(absolute(doc.url))}</guid><pubDate>${new Date(isoDate(doc.date)).toUTCString()}</pubDate>${!custom ? `<dc:creator>${xml(author(doc, config)[0])}</dc:creator>` : ''}<description xml:base="${xml(absolute(doc.url))}">${xml(description + links)}</description></item>`;
  });
  return `<?xml version="1.0" encoding="utf-8"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>${xml(title)}</title><link>${xml(link)}</link><description>${xml(config.description || title)}</description><language>${xml(feed.lang)}</language><generator>Astro</generator><atom:link href="${xml(self)}" rel="self" type="application/rss+xml"/>${alternates}${entries.join('')}</channel></rss>`;
}
