import { displayTimeZone } from './date-display';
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
    if (!Number.isFinite(date) || date > now) return false;
  }
  return !doc.ancestors.some(source => site.sections.find(section => section.relativePath === source)?.draft);
}

export function activeMilliseconds(doc: Document, now = Date.now()): number {
  const published = milliseconds(doc.date);
  const updated = Date.parse(doc.updated ?? '');
  return updated > published && updated <= now ? updated : published;
}

export const activeTimestamp = (doc: Document, now = Date.now()) => Math.floor(activeMilliseconds(doc, now) / 1000);

export const articles = (site: Site, lang: string) => site.documents.filter(d => d.lang === lang && d.kind === 'article' && isPublic(d, site)).sort(byDate);
export const threads = (site: Site, lang: string) => site.documents.filter(d => d.lang === lang && d.kind === 'thread' && isPublic(d, site)).sort((a,b) => activeMilliseconds(b) - activeMilliseconds(a) || byDate(a,b));
export const topics = (site: Site, lang: string) => site.documents.filter(d => d.lang === lang && d.kind === 'topic' && isPublic(d, site));
export function events(site: Site, lang: string): Document[] {
  return site.documents.filter(doc =>
    doc.lang === lang && (doc.kind === 'article' || doc.kind === 'thread') && isPublic(doc, site)
  ).sort(byDate);
}
export const topicItems = (site: Site, topic: Document) => isPublic(topic, site) && topic.extra.id ? events(site,topic.lang).filter(d => Array.isArray(d.extra.topics) && d.extra.topics.includes(topic.extra.id)) : [];

export function cover(doc: Document, site: Site, fallback = true): string {
  const value = doc.extra.cover || doc.extra.global_cover || (fallback ? site.config.extra?.site?.default_cover : '') || '';
  return /^(https?:|\/)/.test(value) ? value : value ? doc.url + value : '';
}
export function formatDate(date?: string, lang = 'zh-CN') {
  if (!date) return '';
  const value = new Date(date);
  if (!Number.isFinite(value.getTime())) return '';
  if (lang === 'zh-CN') return new Intl.DateTimeFormat('zh-CN', {year:'numeric',month:'2-digit',day:'2-digit', timeZone:displayTimeZone}).format(value).replace(/(\d+)\/(\d+)\/(\d+)/,'$1 年 $2 月 $3 日');
  return new Intl.DateTimeFormat(lang,{year:'numeric',month:'short',day:'numeric',timeZone:displayTimeZone}).format(value);
}
export function formatDateTime(date?: string, lang = 'zh-CN') {
  const day = formatDate(date, lang);
  if (!day) return '';
  const time = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23', timeZone: displayTimeZone,
  }).format(new Date(date!));
  return `${day} ${time}`;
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

export function activitySummary(site: Site, lang: string) {
  const recent = threads(site, lang);
  const publishedArticles = site.documents.filter(doc => doc.lang === lang && doc.kind === 'article' && isPublic(doc, site));
  const stats = topicStatistics([...publishedArticles, ...recent]);
  return {
    articleCount: publishedArticles.length,
    threadCount: recent.length,
    recent: recent.slice(0, 4),
    topics: topics(site, lang).map(topic => ({ topic, count: topic.extra.id ? stats.get(topic.extra.id)?.count ?? 0 : 0 })),
  };
}

export function taxonomyName(site: Site, kind: string, term: string, lang: string) {
  const data = site.localizedData?.[lang] || site.data;
  return data.post?.[kind]?.find((item:{id:string}) => item.id === term)?.name || term;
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
