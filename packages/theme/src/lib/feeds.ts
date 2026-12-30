import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';
import type { Document, Site } from './types';
import { activeMilliseconds, articleReferences, byDate, documentAuthors, isPublic, groupTaxonomyDocuments, taxonomyDocuments, taxonomyName, taxonomySlug } from './queries';
import {
  automaticThreadTitle, defaultFeedFilenames, defaultThreadTitleLength, feedFilenames,
  limitFeedText, limitThreadText, siteFeedFilenames, threadSummaryLength, usesEnglishWords,
} from './feed-config';
import { localeHome, t } from './locale';
import { localeConfig } from './site-config';
import { dateTitle } from './date-display';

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
    const combined = includeSectionPages ? eligible.filter(doc => doc.kind !== 'topic') : timeline;
    for (const filename of names) {
      if (!defaultFeedFilenames.includes(filename)) throw new Error(`Unsupported feed layout: ${filename}`);
      const kind = filename.slice(0, -4);
      const pathname = `${prefix}${kind}`;
      if (result.has(pathname)) throw new Error(`Duplicate feed route: ${pathname}.xml`);
      let entries = combined;
      if (kind === 'threads') entries = timeline.filter(doc => doc.kind === 'thread');
      if (kind === 'articles') entries = timeline.filter(doc => doc.kind !== 'thread');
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
      href: new URL(`/${feed.path}.xml`, site.config.base_url).href,
    }));
    for (const feed of group) feed.alternates = links.filter(link => link.lang !== feed.lang);
  }
  return [...result.values()];
}

function isoDate(date?: string): string {
  const milliseconds = date ? Date.parse(date) : NaN;
  return Number.isFinite(milliseconds) ? new Date(milliseconds).toISOString() : '1970-01-01T00:00:00.000Z';
}
export function hiddenFromReader(element: DefaultTreeAdapterMap['element']): boolean {
  return ['script', 'style', 'template'].includes(element.tagName) ||
    element.attrs.some(attr => attr.name === 'hidden' || (attr.name === 'aria-hidden' && attr.value === 'true'));
}

// Studio uses the file name as a placeholder in Markdown. Keep genuine image
// descriptions in text previews, but don't present a storage name as prose.
export function imageDescription(image: DefaultTreeAdapterMap['element']): string {
  const alt = image.attrs.find(attr => attr.name === 'alt')?.value ?? '';
  const source = image.attrs.find(attr => attr.name === 'data-original')?.value
    || image.attrs.find(attr => attr.name === 'src')?.value;
  if (!alt || !source) return alt;
  const filename = source.split(/[?#]/, 1)[0].split('/').pop();
  if (!filename || !filename.includes('.')) return alt;
  try {
    return alt.trim() === decodeURIComponent(filename) ? '' : alt;
  } catch {
    return alt;
  }
}

export function previewImageLabel(image: DefaultTreeAdapterMap['element']): string {
  const description = imageDescription(image).trim();
  return description ? `[${description}]` : '';
}

export function omitFromPreview(node: DefaultTreeAdapterMap['element']): boolean {
  return node.tagName === 'pre' || node.attrs.some(attr =>
    attr.name === 'class' && /(?:^|\s)(?:footnotes|footnote-ref|footnote-backref|highlight-tools)(?:\s|$)/.test(attr.value)
  );
}

export function readerText(node: DefaultTreeAdapterMap['node'], compact = false): string {
  if ('value' in node) return node.value;
  if ('tagName' in node) {
    if (hiddenFromReader(node)) return '';
    if (compact && omitFromPreview(node)) return ' ';
    if (node.tagName === 'img') return compact ? previewImageLabel(node) : imageDescription(node);
    if (node.tagName === 'br') return ' ';
  }
  if (!('childNodes' in node)) return '';
  const text = node.childNodes.map(child => readerText(child, compact)).join('');
  return 'tagName' in node && /^(?:p|div|h[1-6]|li|blockquote|pre|td|th|tr)$/.test(node.tagName) ? ` ${text} ` : text;
}

export function visibleText(html: string): string {
  return readerText(parseFragment(html)).replace(/\s+/g, ' ').trim();
}

// Keep code and notes in feeds, but omit them from compact navigation cards.
export function previewText(html: string): string {
  return readerText(parseFragment(html), true).replace(/\s+/g, ' ').trim();
}

// The same text can appear in SEO metadata and several kinds of feeds.
// Preserve explicit empty excerpts and refresh if a preview edits the document.
type ParsedText = { source: string; text: string };
const excerptTexts = new WeakMap<Document, ParsedText>();
const fullTexts = new WeakMap<Document, ParsedText>();
export function excerptText(doc: Document, full = false): string {
  const source = full ? doc.html : doc.excerpt ?? doc.html;
  const cache = source === doc.html ? fullTexts : excerptTexts;
  const cached = cache.get(doc);
  if (cached?.source === source) return cached.text;
  const text = visibleText(source);
  cache.set(doc, { source, text });
  return text;
}

export function referenceExcerpt(document: Document) {
  const limit = usesEnglishWords(document.lang) ? threadSummaryLength : 160;
  return limitThreadText(excerptText(document), limit, document.lang);
}

function threadEntry(site: Site, doc: Document, config: Site['config'], fullText: boolean) {
  const references = articleReferences(site, doc, doc.lang).filter(ref => ref.chosen?.extra.in_feed !== false);
  const links = references.map(ref => {
    const href = new URL(ref.url, config.base_url).href;
    return `<p><a href="${xml(href)}">${xml(ref.title)}</a></p>`;
  }).join('');

  const content = fullText ? doc.html : doc.excerpt ?? doc.html;
  const body = excerptText(doc, fullText);
  let title = doc.title.trim();
  if (!title) {
    const intro = excerptText(doc);
    let text = intro || references[0]?.title;
    if (!text) {
      const label = t('thread', doc.lang, site, 'activity');
      text = [label, dateTitle(doc.date, config.timezone)].filter(Boolean).join(' ');
    }
    const settings = config.extra?.feed;
    const prefix = typeof settings?.thread_title_prefix === 'string' ? settings.thread_title_prefix : '';
    const length = settings?.thread_title_length;
    const titleLimit = Number.isSafeInteger(length) && length > 0 ? length : defaultThreadTitleLength;
    title = automaticThreadTitle(text, prefix, titleLimit, doc.lang);
  }

  // Keep rich content and reference links out of the reader's plain-text preview.
  return {
    title,
    summary: limitThreadText(body, threadSummaryLength, doc.lang),
    htmlSummary: false,
    content: content + links,
  };
}

function articleEntry(doc: Document, kind: string, fullContent: boolean) {
  const title = doc.title || limitFeedText(excerptText(doc), 70) || doc.url;
  const hasSummary = doc.excerpt !== undefined || Boolean(doc.description);
  if (kind === 'timeline' || (kind === 'articles' && !hasSummary)) {
    return { title, summary: doc.html, htmlSummary: true, content: '' };
  }

  // An explicit excerpt, including an empty one, takes precedence over the description.
  const automaticSummary = !hasSummary && !fullContent;
  return {
    title,
    summary: automaticSummary ? limitFeedText(excerptText(doc), 160) : doc.excerpt ?? doc.description,
    htmlSummary: doc.excerpt !== undefined,
    content: fullContent || automaticSummary ? doc.html : '',
  };
}

export function renderFeed(site: Site, feed: Feed, generatedAt = new Date()): string {
  const config = localeConfig(site, feed.lang);
  const absolute = (pathname: string) => new URL(pathname, config.base_url).href;
  const limit = Number.isInteger(config.feed_limit) && config.feed_limit >= 0 ? config.feed_limit : feed.items.length;
  const items = feed.items.slice(0, limit);
  const fullText = feed.kind === 'threads' || feed.kind === 'timeline';
  const kindTitle = fullText || feed.kind === 'articles' ? t(feed.kind, feed.lang, site, 'activity') : '';
  const title = [config.title, feed.titleSuffix, kindTitle].filter(Boolean).join(' - ');
  const link = absolute(feed.sectionPath || localeHome(feed.lang, site));
  const self = absolute(`/${feed.path}.xml`);
  const atom = feed.kind === 'atom';
  const linkTag = atom ? 'link' : 'atom:link';
  const feedType = atom ? 'application/atom+xml' : 'application/rss+xml';
  const alternates = feed.alternates.map(({ lang, href }) =>
    `<${linkTag} rel="alternate" type="${feedType}" hreflang="${xml(lang)}" href="${xml(href)}"/>`
  ).join('');
  const includeFullContent = config.extra?.feed?.full_content_in_feed === true;
  const entries = items.map(doc => {
    const itemUrl = xml(absolute(doc.url));
    const authors = documentAuthors(doc, config.author || 'Unknown');
    const entry = doc.kind === 'thread'
      ? threadEntry(site, doc, config, fullText || includeFullContent)
      : articleEntry(doc, feed.kind, includeFullContent && feed.kind !== 'articles');
    const { summary, htmlSummary, content } = entry;

    if (atom) {
      return [
        `<entry xml:base="${itemUrl}">`,
        `<title>${xml(entry.title)}</title>`,
        `<link href="${itemUrl}" rel="alternate" type="text/html"/>`,
        `<id>${itemUrl}</id>`,
        `<published>${xml(isoDate(doc.date))}</published>`,
        `<updated>${xml(new Date(activeMilliseconds(doc)).toISOString())}</updated>`,
        authors.map(name => `<author><name>${xml(name)}</name></author>`).join(''),
        summary ? `<summary type="${htmlSummary ? 'html' : 'text'}">${xml(summary)}</summary>` : '',
        content ? `<content type="html">${xml(content)}</content>` : '',
        '</entry>',
      ].join('');
    }

    // RSS 2.0 has no native summary. Keep thread previews in the Atom namespace.
    let preview = '';
    if (doc.kind === 'thread') {
      if (summary) preview = `<atom:summary type="text">${xml(summary)}</atom:summary>`;
    } else {
      const description = htmlSummary ? summary : xml(summary);
      preview = `<description xml:base="${itemUrl}">${xml(description)}</description>`;
    }
    return [
      '<item>',
      `<title>${xml(entry.title)}</title>`,
      `<link>${itemUrl}</link>`,
      `<guid isPermaLink="true">${itemUrl}</guid>`,
      `<pubDate>${new Date(isoDate(doc.date)).toUTCString()}</pubDate>`,
      authors.map(name => `<dc:creator>${xml(name)}</dc:creator>`).join(''),
      preview,
      content ? `<content:encoded xml:base="${itemUrl}">${xml(content)}</content:encoded>` : '',
      '</item>',
    ].join('');
  }).join('');

  if (atom) {
    const follow = config.extra?.feed?.follow;
    return [
      '<?xml version="1.0" encoding="utf-8"?>',
      `<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${xml(feed.lang)}">`,
      `<title>${xml(title)}</title>`,
      config.description ? `<subtitle>${xml(config.description)}</subtitle>` : '',
      config.extra?.site?.logo ? `<icon>${xml(absolute(config.extra.site.logo))}</icon>` : '',
      `<link href="${xml(self)}" rel="self" type="application/atom+xml"/>`,
      alternates,
      `<link href="${xml(link)}" rel="alternate" type="text/html"/>`,
      `<id>${xml(self)}</id>`,
      '<generator uri="https://astro.build/">Astro</generator>',
      `<updated>${generatedAt.toISOString()}</updated>`,
      config.author ? `<author><name>${xml(config.author)}</name></author>` : '',
      follow?.feed_id ? `<follow_challenge><feedId>${xml(follow.feed_id)}</feedId><userId>${xml(follow.user_id)}</userId></follow_challenge>` : '',
      entries,
      '</feed>',
    ].join('');
  }
  const logo = config.extra?.site?.logo;
  const imageSource = feed.kind === 'threads' ? config.extra?.site?.author?.avatar || logo : logo;
  const image = imageSource ? URL.parse(imageSource, config.base_url) : null;
  const channelImage = image && ['http:', 'https:'].includes(image.protocol)
    ? `<image><url>${xml(image.href)}</url><title>${xml(title)}</title><link>${xml(link)}</link></image>`
    : '';
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:content="http://purl.org/rss/1.0/modules/content/">',
    '<channel>',
    `<title>${xml(title)}</title>`,
    `<link>${xml(link)}</link>`,
    `<description>${xml(config.description || title)}</description>`,
    config.author ? `<dc:creator>${xml(config.author)}</dc:creator>` : '',
    channelImage,
    `<language>${xml(feed.lang)}</language>`,
    '<generator>Astro</generator>',
    `<atom:link href="${xml(self)}" rel="self" type="application/rss+xml"/>`,
    alternates,
    entries,
    '</channel></rss>',
  ].join('');
}
