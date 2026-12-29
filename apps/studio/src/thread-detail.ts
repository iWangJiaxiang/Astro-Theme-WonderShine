import type { ArticleSummary, Json } from '../shared/types.js';
import { isSection } from '../shared/library.js';
import { pendingSiteAddress } from '../shared/site-setup.js';
import { normalizedDate } from '../../../packages/theme/src/lib/date-parts.js';
import { dateTitle, defaultTimeZone, publicationDue } from '../../../packages/theme/src/lib/date-display.js';

export function metadataValue(metadata: Record<string, Json>, path: string): Json | undefined {
  let current: Json | undefined = metadata;
  for (const part of path.split('.')) {
    if (!current || typeof current !== 'object' || Array.isArray(current)) return undefined;
    current = current[part];
  }
  return current;
}

export function publicContentUrl(path: string | undefined, base: string | undefined): string | undefined {
  if (!path || !base || !path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return undefined;
  try {
    const site = new URL(base), url = new URL(path, site);
    if (site.origin === pendingSiteAddress || site.pathname !== '/' || site.search || site.hash) return undefined;
    if (!['https:', 'http:'].includes(site.protocol) || site.username || site.password || url.origin !== site.origin) return undefined;
    return url.href;
  } catch { return undefined; }
}

export function isScheduledContent(item: { kind?: string; date?: string; draft: boolean; parentDraft?: boolean; activityDisabled?: boolean; render?: boolean; error?: string }, timeZone?: string): boolean {
  if (item.error || item.draft || item.parentDraft || item.activityDisabled || item.render === false || !item.date) return false;
  const date = normalizedDate(item.date);
  return !!date && !publicationDue(date, Date.now(), timeZone);
}

export function scheduledDateLabel(value: string, timeZone = defaultTimeZone) {
  const date = normalizedDate(value);
  if (!date) return value;
  const time = date.length === 10 ? date + ' 00:00' : dateTitle(date, timeZone);
  return time + ' (' + timeZone + ')';
}

export function isPublishedContent(item: ArticleSummary | undefined, now = Date.now(), timeZone?: string): boolean {
  if (!item || item.draft || item.parentDraft || item.activityDisabled || item.error || item.render === false) return false;
  if (!item.date && (isSection(item) || item.kind === 'page' || item.kind === 'collection')) return true;
  const date = normalizedDate(item.date);
  return !!date && publicationDue(date, now, timeZone);
}

export function previewLink(href: string, items: ArticleSummary[], currentPath: string | undefined, siteUrl: string | undefined, timeZone?: string): string | undefined {
  if (href.startsWith('#')) return href;
  if (href.startsWith('@/')) {
    const [pathname] = href.split(/[?#]/, 1);
    let sourcePath: string;
    try { sourcePath = decodeURIComponent(pathname.slice(2)).replace(/^content\//, ''); } catch { return undefined; }
    const target = items.find(item => item.path.replace(/^content\//, '') === sourcePath);
    if (!isPublishedContent(target, Date.now(), timeZone)) return undefined;
    const url = publicContentUrl(target?.publicPath, siteUrl);
    return url ? url + href.slice(pathname.length) : undefined;
  }
  try {
    // A new draft has no canonical path yet. Root-relative links only need the site origin.
    const basePath = href.startsWith('/') ? '/' : currentPath;
    const target = new URL(href, publicContentUrl(basePath, siteUrl));
    if (!['http:', 'https:', 'mailto:'].includes(target.protocol) || target.username || target.password) return undefined;
    return target.href;
  } catch { return undefined; }
}

export interface DetailReference {
  kind: 'internal' | 'external'; title: string; href?: string; path?: string;
  language?: string; draft?: boolean; missing?: boolean;
}

export function threadReferences(value: Json | undefined, items: ArticleSummary[], language: string, defaultLanguage: string): DetailReference[] {
  if (!Array.isArray(value)) return [];
  const result: DetailReference[] = [];
  for (const reference of value) {
    if (!reference || typeof reference !== 'object' || Array.isArray(reference)) continue;
    if (reference.kind === 'internal' && typeof reference.path === 'string') {
      const versions = items.filter(item => !item.error && (item.translationKey || item.path).replace(/^content\//, '') === reference.path);
      const target = versions.find(item => item.lang === language) || versions.find(item => item.lang === defaultLanguage) || versions[0];
      result.push({ kind: 'internal', title: target?.title || reference.path, path: target?.path, language: target?.lang, draft: target?.draft, missing: !target });
    } else if (reference.kind === 'external' && typeof reference.url === 'string') {
      let href: string | undefined;
      try {
        const url = new URL(reference.url);
        if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) href = url.href;
      } catch { /* Invalid imported URLs remain visible without a clickable link. */ }
      result.push({ kind: 'external', title: String(reference.title || reference.url), href });
    }
  }
  return result;
}
