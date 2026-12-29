export { formatDate, formatDateTime } from './date-display';
import {archiveMonth, publicationDue} from './date-display';
import { filenameInfo } from './article-paths';
import type { ArticleReference, Document, ReferenceIndex, Site } from './types';
import { safePathSegment } from './content-paths';
import { slugify } from './slugify';
import { imagePath } from './site-config';

export function hasMathMarkup(document: Document) {
  return document.hasMath ?? /(?:\$[^$]+\$|\\\(|\\\[|class=["'][^"']*\b(?:math|katex)\b)/.test(document.body);
}

export const plain = (html: string) => html.replace(/<[^>]+>/g, '').trim();
const milliseconds = (date?: string) => date ? Date.parse(date) || 0 : 0;
export const timestamp = (date?: string) => Math.floor(milliseconds(date) / 1000);
export const byDate = (a: Document, b: Document) => milliseconds(b.date) - milliseconds(a.date) || a.url.localeCompare(b.url);

const draftSections = new WeakMap<Document[], Set<string>>();
type VisibilityContext = Pick<Site, 'config' | 'sections' | 'publication'> & {
  bySource?: ReadonlyMap<string, Document>;
};

/** One public-content boundary for lists, feeds, references, and generated routes. */
export function isPublic(doc: Document, site: VisibilityContext, now = Date.now()): boolean {
  if (doc.draft || doc.render === false) return false;
  if (['thread', 'topic'].includes(doc.kind) && !site.config.extra?.activity?.enable) return false;
  if (doc.date && !publicationDue(doc.date, now, site.config.timezone)) return false;
  if (!doc.ancestors.length) return true;
  // During the content scan the source index already contains every section.
  const { bySource } = site;
  if (bySource) return !doc.ancestors.some(source => bySource.get(source)?.draft);
  if (!site.publication && !process.env.WONDERSHINE_BUILD_ID) {
    return !doc.ancestors.some(source => site.sections.find(section => section.relativePath === source)?.draft);
  }
  let drafts = draftSections.get(site.sections);
  if (!drafts) {
    drafts = new Set(site.sections.filter(section => section.draft).map(section => section.relativePath));
    draftSections.set(site.sections, drafts);
  }
  return drafts.size === 0 || !doc.ancestors.some(source => drafts.has(source));
}

type NavigationCounts = {tags: Map<string, number>; months: Map<string, number>};
const navigationCountsBySite = new WeakMap<Site, Map<string, NavigationCounts>>();

export function navigationCounts(site: Site, lang: string): NavigationCounts {
  let languages = navigationCountsBySite.get(site);
  if (!languages) {
    languages = new Map();
    navigationCountsBySite.set(site, languages);
  }
  const cached = languages.get(lang);
  if (cached) return cached;

  const tags = new Map<string, number>();
  const months = new Map<string, number>();
  for (const doc of site.documents) {
    if (doc.lang !== lang || !isPublic(doc, site)) continue;
    for (const tag of new Set(doc.taxonomies.tags)) tags.set(tag, (tags.get(tag) ?? 0) + 1);
    if (doc.kind === 'article' && doc.date) {
      const month = archiveMonth(doc.date, site.config.timezone);
      months.set(month, (months.get(month) ?? 0) + 1);
    }
  }
  const counts = {tags, months};
  languages.set(lang, counts);
  return counts;
}

export function activeMilliseconds(doc: Document, now = Date.now()): number {
  const published = milliseconds(doc.date);
  const updated = Date.parse(doc.updated ?? '');
  return updated > published && updated <= now ? updated : published;
}

export const activeTimestamp = (doc: Document, now = Date.now()) => Math.floor(activeMilliseconds(doc, now) / 1000);

const listsBySite = new WeakMap<Site, Map<string, Document[]>>();

function sortedList(site: Site, lang: string, taxonomy?: string) {
  const key = JSON.stringify([lang, taxonomy]);
  const lists = listsBySite.get(site) ?? new Map<string, Document[]>();
  const cached = lists.get(key);
  if (cached) return cached;
  const documents = site.documents.filter(document =>
    document.lang === lang &&
    (taxonomy ? document.taxonomies[taxonomy]?.length : document.kind === 'article') &&
    isPublic(document, site)
  ).sort(byDate);
  if (site.publication || process.env.WONDERSHINE_BUILD_ID) {
    lists.set(key, documents);
    listsBySite.set(site, lists);
  }
  return documents;
}

export function articles(site: Site, lang: string) {
  return sortedList(site, lang);
}

export function articleListPath(lang: string) {
  return '/_wondershine/articles/' + encodeURIComponent(lang) + '.json';
}

export function articleList(site: Site, lang: string) {
  return JSON.stringify(articles(site, lang).map(article => article.url));
}

const neighborsByList = new WeakMap<Document[], Map<string, number>>();

export function articleNeighbors(site: Site, document: Document) {
  const posts = articles(site, document.lang);
  let positions = neighborsByList.get(posts);
  if (!positions) {
    positions = new Map(posts.map((post, position) => [post.url, position]));
    neighborsByList.set(posts, positions);
  }
  const position = positions.get(document.url);
  return {
    older: position === undefined ? undefined : posts[position + 1],
    newer: position === undefined ? undefined : posts[position - 1],
  };
}

const byActivity = (a: Document, b: Document) => activeMilliseconds(b) - activeMilliseconds(a) || byDate(a, b);
export const threads = (site: Site, lang: string) => site.documents.filter(d => d.lang === lang && d.kind === 'thread' && isPublic(d, site)).sort(byActivity);
export const topics = (site: Site, lang: string) => site.documents.filter(d => d.lang === lang && d.kind === 'topic' && isPublic(d, site));
export function events(site: Site, lang: string): Document[] {
  return site.documents.filter(doc =>
    doc.lang === lang && (doc.kind === 'article' || doc.kind === 'thread') && isPublic(doc, site)
  ).sort(byDate);
}

export function documentAuthors(doc: Document, fallback?: string): string[] {
  const authors = doc.frontmatter.authors;
  if (Array.isArray(authors)) {
    const names = authors.map(name => String(name).trim()).filter(Boolean);
    if (names.length) return names;
  }
  return fallback ? [fallback] : [];
}

export function readingMinutes(doc: Document): number {
  return doc.kind === 'article' && doc.lang === 'zh' ? Math.round(doc.readingTime / 1.88) : doc.readingTime;
}

export function cover(doc: Document, site: Site, fallback = true): string {
  const extra = site.config.extra;
  const defaultCover = extra?.locale?.[doc.lang]?.site?.default_cover
    ?? site.config.languages?.[doc.lang]?.extra?.site?.default_cover
    ?? extra?.site?.default_cover;
  const value = imagePath(doc.extra.cover) || imagePath(doc.extra.global_cover)
    || (fallback ? imagePath(defaultCover) || '/img/default-cover.svg' : '');
  return /^(https?:|\/)/.test(value) ? value : value ? doc.url + value : '';
}
export function topicStatistics(items: Document[]) {
  const stats = new Map<string, { count: number; active: number }>();
  for (const item of items) {
    if (!Array.isArray(item.extra.topics) || !item.extra.topics.length) continue;
    const active = activeTimestamp(item);
    for (const id of new Set<string>(item.extra.topics)) {
      const previous = stats.get(id);
      if (previous) {
        previous.count++;
        previous.active = Math.max(previous.active, active);
      } else {
        stats.set(id, { count: 1, active });
      }
    }
  }
  return stats;
}

function buildActivityIndex(site: Site, lang: string) {
  const timeline = events(site, lang);
  const members = new Map<string, Document[]>();
  for (const item of timeline) {
    if (!Array.isArray(item.extra.topics)) continue;
    for (const id of new Set<string>(item.extra.topics)) {
      const group = members.get(id);
      if (group) group.push(item);
      else members.set(id, [item]);
    }
  }

  const stats = topicStatistics(timeline);
  const publicTopics = topics(site, lang);
  const rankedTopics = [...publicTopics].sort((left, right) => {
    const activity = (stats.get(right.extra.id)?.active ?? 0) - (stats.get(left.extra.id)?.active ?? 0);
    return activity || milliseconds(right.date) - milliseconds(left.date)
      || String(left.extra.id || left.url).localeCompare(String(right.extra.id || right.url));
  });
  const publicThreads = timeline.filter(item => item.kind === 'thread').sort(byActivity);
  const summary = {
    articleCount: timeline.length - publicThreads.length,
    threadCount: publicThreads.length,
    recent: publicThreads.slice(0, 4),
    topics: publicTopics.map(topic => ({ topic, count: stats.get(topic.extra.id)?.count ?? 0 })),
  };
  return {timeline, members, stats, publicTopics, rankedTopics, publicThreads, summary};
}

// A rendered site snapshot is shared by all of its static routes.
const activityBySite = new WeakMap<Site, Map<string, ReturnType<typeof buildActivityIndex>>>();
export function activityIndex(site: Site, lang: string) {
  let languages = activityBySite.get(site);
  if (!languages) {
    languages = new Map();
    activityBySite.set(site, languages);
  }
  let index = languages.get(lang);
  if (!index) {
    index = buildActivityIndex(site, lang);
    languages.set(lang, index);
  }
  return index;
}

const namesByDictionary = new WeakMap<unknown[], Map<string, string>>();

export function taxonomyName(site: Site, kind: string, term: string, lang: string) {
  const data = site.localizedData?.[lang] || site.data;
  const dictionary = data.post?.[kind];
  if (!Array.isArray(dictionary)) return term;
  if (!site.publication && !process.env.WONDERSHINE_BUILD_ID) {
    return dictionary.find(item => item?.id === term)?.name || term;
  }
  let names = namesByDictionary.get(dictionary);
  if (!names) {
    names = new Map<string, string>();
    for (const item of dictionary) {
      if (item?.id && !names.has(item.id)) names.set(item.id, item.name);
    }
    namesByDictionary.set(dictionary, names);
  }
  return names.get(term) || term;
}

export function taxonomySlug(site: Site, term: string): string {
  const strategy = site.config.slugify?.taxonomies || 'on';
  return strategy === 'on' ? slugify(term) : safePathSegment(term);
}
export function taxonomyDocuments(site: Site, lang: string, name: string): Document[] {
  return sortedList(site, lang, name);
}
const categoriesByList = new WeakMap<Document[], Map<string, Document[]>>();

export function relatedArticles(site: Site, document: Document, count: number) {
  const category = document.taxonomies.categories?.[0];
  if (!category || count === 0) return [];
  const posts = taxonomyDocuments(site, document.lang, 'categories');
  let categories = categoriesByList.get(posts);
  if (!categories) {
    categories = groupTaxonomyDocuments(posts.filter(post => post.kind !== 'thread'), 'categories');
    categoriesByList.set(posts, categories);
  }
  const candidates = categories.get(category) ?? [];
  return candidates.slice(0, count + 1).filter(post => post.url !== document.url).slice(0, count);
}

// Route generation and the sidebar receive the same sorted list during a build.
const groupsByList = new WeakMap<Document[], { name: string; groups: Map<string, Document[]> }>();

export function groupTaxonomyDocuments(documents: Document[], name: string): Map<string, Document[]> {
  const cached = groupsByList.get(documents);
  if (cached?.name === name) return cached.groups;
  const groups = new Map<string, Document[]>();
  for (const document of documents) {
    for (const term of new Set(document.taxonomies[name])) {
      const members = groups.get(term);
      if (members) members.push(document);
      else groups.set(term, [document]);
    }
  }
  groupsByList.set(documents, { name, groups });
  return groups;
}

type SourceLookup = (path: string) => Document | undefined;
const maxThreadReferences = 12;

export function internalReference(
  site: Site,
  source: string,
  lang: string,
  lookup: SourceLookup = path => site.documents.find(doc => doc.relativePath === path && isPublic(doc, site)),
): Document | undefined {
  if (!source || !/^(articles\/|collections\/(?!album\/))/.test(source) || !source.endsWith('.md')) return;
  if (source.includes('\\') || source.split('/').some(part => !part || part.startsWith('.'))) return;
  const { group, stem } = filenameInfo(source, site.languages, site.defaultLanguage);
  if (stem.endsWith('/_index')) return;
  const languages = [...new Set([lang, site.defaultLanguage, ...site.languages])];
  for (const code of languages) {
    const original = code === site.defaultLanguage ? lookup(group) : undefined;
    const candidate = original ?? lookup(`${stem}.${code}.md`);
    if (candidate?.lang === code) return candidate;
  }
}

function resolveReferences(site: Site, doc: Document, lang: string, lookup?: SourceLookup) {
  if (!Array.isArray(doc.extra.references)) return [];

  // Preserve source positions: the homepage only considers the first authored slot.
  const seen = new Set<string>();
  return doc.extra.references.slice(0, maxThreadReferences).map((ref): ArticleReference | undefined => {
    if (ref?.kind === 'internal' && typeof ref.path === 'string') {
      const chosen = internalReference(site, ref.path, lang, lookup);
      if (!chosen || seen.has(chosen.relativePath)) return;
      seen.add(chosen.relativePath);
      return { url: chosen.url, title: chosen.title || chosen.url, chosen };
    }
    if (ref?.kind === 'external' && typeof ref.url === 'string') {
      const url = URL.parse(ref.url);
      if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) return;
      if (seen.has(url.href)) return;
      seen.add(url.href);
      const title = typeof ref.title === 'string' ? ref.title.trim() : '';
      return { url: url.href, title: title || url.href };
    }
  });
}

export function buildReferenceIndex(
  site: Site,
  bySource: ReadonlyMap<string, Document>,
  publicSources: ReadonlySet<string>,
): ReferenceIndex {
  const referencesByThread: ReferenceIndex['referencesByThread'] = new Map();
  const citations = new Map<string, Map<string, Document>>();
  const lookup = (path: string) => publicSources.has(path) ? bySource.get(path) : undefined;

  for (const thread of site.documents) {
    if (thread.kind !== 'thread' || !publicSources.has(thread.relativePath) || !thread.extra.references?.length) continue;
    const threadGroup = filenameInfo(thread.relativePath, site.languages, site.defaultLanguage).group;
    const references = resolveReferences(site, thread, thread.lang, lookup);
    referencesByThread.set(thread.relativePath, references);

    for (const reference of references) {
      const article = reference?.chosen;
      if (!article) continue;

      // Translations can fall back to the same article. Keep one citing version per thread.
      let group = citations.get(article.relativePath);
      if (!group) {
        group = new Map();
        citations.set(article.relativePath, group);
      }
      const previous = group.get(threadGroup);
      const preferDefault = previous?.lang !== article.lang && thread.lang === site.defaultLanguage;
      if (!previous || thread.lang === article.lang || preferDefault) {
        group.set(threadGroup, thread);
      }
    }
  }

  const threadsByArticle = new Map<string, Document[]>();
  for (const [path, group] of citations) {
    threadsByArticle.set(path, [...group.values()].sort(byDate));
  }
  return { referencesByThread, threadsByArticle };
}

export function articleReferences(site: Site, doc: Document, lang: string, limit = maxThreadReferences): ArticleReference[] {
  const indexed = lang === doc.lang ? site.referenceIndex?.referencesByThread.get(doc.relativePath) : undefined;
  const references = indexed ?? resolveReferences(site, doc, lang);
  return references.slice(0, limit).filter(reference => reference !== undefined);
}

export function citingThreads(site: Site, article: Document): Document[] {
  return site.referenceIndex?.threadsByArticle.get(article.relativePath) ?? [];
}

export function descendants(site: Site, section: Document) {
  const prefix = section.relativePath.replace(/_index(?:\.[^/]+)?\.md$/, '');
  return site.documents.filter(d => d.lang === section.lang && d.relativePath.startsWith(prefix) && isPublic(d, site)).sort((a,b) => a.weight - b.weight || byDate(a,b));
}
