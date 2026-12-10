export { formatDate, formatDateTime } from './date-display';
import {archiveMonth, calendarDay} from './date-display';
import type { Document, Site } from './types';
import { slugify } from './markdown';

export const plain = (html: string) => html.replace(/<[^>]+>/g, '').trim();
const milliseconds = (date?: string) => date ? Date.parse(date) || 0 : 0;
export const timestamp = (date?: string) => Math.floor(milliseconds(date) / 1000);
export const byDate = (a: Document, b: Document) => milliseconds(b.date) - milliseconds(a.date) || a.url.localeCompare(b.url);

/** One public-content boundary for lists, feeds, references, and generated routes. */
export function isPublic(doc: Document, site: Pick<Site, 'config' | 'sections'>, now = Date.now()): boolean {
  if (doc.draft || doc.render === false) return false;
  if (['thread', 'topic'].includes(doc.kind) && !site.config.extra?.activity?.enable) return false;
  if (doc.date) {
    const date = Date.parse(doc.date);
    if (!Number.isFinite(date)) return false;
    // The site and UTC can disagree on a calendar date only within a day of midnight UTC.
    if (/^\d{4}-\d{2}-\d{2}$/.test(doc.date) && Math.abs(date - now) < 86_400_000) {
      if (calendarDay(doc.date) > calendarDay(new Date(now), site.config.timezone)) return false;
    } else if (date > now) return false;
  }
  return !doc.ancestors.some(source => site.sections.find(section => section.relativePath === source)?.draft);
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

export const articles = (site: Site, lang: string) => site.documents.filter(d => d.lang === lang && d.kind === 'article' && isPublic(d, site)).sort(byDate);
const byActivity = (a: Document, b: Document) => activeMilliseconds(b) - activeMilliseconds(a) || byDate(a, b);
export const threads = (site: Site, lang: string) => site.documents.filter(d => d.lang === lang && d.kind === 'thread' && isPublic(d, site)).sort(byActivity);
export const topics = (site: Site, lang: string) => site.documents.filter(d => d.lang === lang && d.kind === 'topic' && isPublic(d, site));
export function events(site: Site, lang: string): Document[] {
  return site.documents.filter(doc =>
    doc.lang === lang && (doc.kind === 'article' || doc.kind === 'thread') && isPublic(doc, site)
  ).sort(byDate);
}
export function topicItems(site: Site, topic: Document) {
  if (!topic.extra.id || !isPublic(topic, site)) return [];
  return events(site, topic.lang).filter(item =>
    Array.isArray(item.extra.topics) && item.extra.topics.includes(topic.extra.id)
  );
}

export function cover(doc: Document, site: Site, fallback = true): string {
  const value = doc.extra.cover || doc.extra.global_cover || (fallback ? site.config.extra?.site?.default_cover : '') || '';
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
  return {timeline, members, stats, publicTopics, rankedTopics, summary};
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

export function activitySummary(site: Site, lang: string) {
  return buildActivityIndex(site, lang).summary;
}

export function taxonomyName(site: Site, kind: string, term: string, lang: string) {
  const data = site.localizedData?.[lang] || site.data;
  const dictionary = data.post?.[kind];
  if (!Array.isArray(dictionary)) return term;
  return dictionary.find(item => item?.id === term)?.name || term;
}
export function taxonomySlug(site: Site, term: string): string {
  const strategy = site.config.slugify?.taxonomies || 'on';
  return strategy === 'on' ? slugify(term) : term.replace(/[<>:"|?*\u0000-\u001f]/g, '').trim();
}
export function taxonomyDocuments(site: Site, lang: string, name: string): Document[] {
  return site.documents.filter(doc => doc.lang === lang && doc.taxonomies[name]?.length && isPublic(doc, site)).sort(byDate);
}
export function groupTaxonomyDocuments(documents: Document[], name: string): Map<string, Document[]> {
  const groups = new Map<string, Document[]>();
  for (const document of documents) {
    for (const term of new Set(document.taxonomies[name])) {
      const members = groups.get(term);
      if (members) members.push(document);
      else groups.set(term, [document]);
    }
  }
  return groups;
}

export function internalReference(site: Site, source: string, lang: string): Document | undefined {
  if (!source || source.includes('..') || source.includes('\\') || !/^(articles\/|collections\/(?!album\/))/.test(source) || !source.endsWith('.md')) return;
  const sourceLocale = site.languages.find(code => source.endsWith(`.${code}.md`));
  const canonical = sourceLocale ? `${source.slice(0, -(sourceLocale.length + 4))}.md` : source;
  if (/(?:^|\/)\_index\.md$/.test(canonical)) return;
  const languages = [...new Set([lang, site.defaultLanguage, ...site.languages])];
  for (const code of languages) {
    const candidatePath = code === site.defaultLanguage ? canonical : `${canonical.slice(0, -3)}.${code}.md`;
    const candidate = site.documents.find(doc => doc.relativePath === candidatePath && doc.lang === code && isPublic(doc, site));
    if (candidate) return candidate;
  }
}
export function articleReferences(site: Site, doc: Document, lang: string, limit = 12) {
  const result: { url: string; title: string; chosen?: Document }[] = [];
  if (!Array.isArray(doc.extra.references)) return result;
  for (const ref of doc.extra.references.slice(0, limit)) {
    if (ref?.kind === 'internal' && typeof ref.path === 'string') {
      const chosen = internalReference(site, ref.path, lang);
      if (chosen) result.push({ url: chosen.url, title: chosen.title || chosen.url, chosen });
    } else if (ref?.kind === 'external' && typeof ref.url === 'string') {
      const url = URL.parse(ref.url);
      if (url && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) {
        result.push({ url: url.href, title: typeof ref.title === 'string' && ref.title ? ref.title : ref.url });
      }
    }
  }
  return result;
}

export function descendants(site: Site, section: Document) {
  const prefix = section.relativePath.replace(/_index(?:\.[^/]+)?\.md$/, '');
  return site.documents.filter(d => d.lang === section.lang && d.relativePath.startsWith(prefix) && isPublic(d, site)).sort((a,b) => a.weight - b.weight || byDate(a,b));
}
