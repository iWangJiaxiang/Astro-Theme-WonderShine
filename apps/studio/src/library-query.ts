import { isScheduledContent } from './thread-detail';
import { displayTitle, isLibraryItem, sortLibrary } from '../shared/library';
import { contentLanguageSuffix } from '../shared/translation';
import type { ArticleSummary, ContentLanguages } from '../shared/types';
import type { LibraryKind, LibrarySort } from './library-state';

export function dashboardArticlesForLanguage(
  items: ArticleSummary[],
  config?: ContentLanguages,
  preferred?: string,
): ArticleSummary[] {
  const articles = items.filter((item) => item.kind === 'article' && isLibraryItem(item));
  // Older workspaces can omit the language configuration. Plain filenames are the originals.
  const defaultLanguage =
    config?.defaultLanguage ?? articles.find((item) => item.lang && !contentLanguageSuffix(item.path))?.lang ?? '';
  const groups = new Map<string, ArticleSummary[]>();
  for (const article of articles) {
    // Cached preview rows omit lang. Use the same filename convention until live rows arrive.
    const language = article.lang || contentLanguageSuffix(article.path, config) || defaultLanguage;
    const group = groups.get(language);
    if (group) group.push(article);
    else groups.set(language, [article]);
  }

  const preferredArticles = preferred ? groups.get(preferred) : undefined;
  return groups.get(defaultLanguage) ?? preferredArticles ?? groups.values().next().value ?? [];
}

export function librarySearchQuery(search: string) {
  const query = search.trim().toLowerCase();
  if (!/^(https?:\/\/|\/)/.test(query)) return query;
  try {
    const path = new URL(query, 'https://localhost/').pathname;
    return path === '/' ? query : decodeURI(path).toLowerCase();
  } catch {
    // Incomplete URLs and percent escapes are still valid free text while typing.
    return query;
  }
}

export function matchesLibraryItem(
  item: ArticleSummary,
  query: string,
  status: string,
  labels: string[] = [],
  timeZone?: string,
) {
  if (status === 'invalid' && !item.error) return false;
  if (status === 'group' && (item.error || item.render !== false)) return false;
  if (status === 'draft' && (item.error || item.render === false || !item.draft)) return false;
  if (status === 'parentDraft' && (!item.parentDraft || item.error || item.render === false || item.draft)) return false;
  if (status === 'disabled' && (!item.activityDisabled || item.draft || item.error || item.render === false || item.parentDraft)) return false;
  if (status === 'scheduled' && !isScheduledContent(item, timeZone)) return false;
  if (status === 'published' && (item.error || item.render === false || item.draft || item.parentDraft || item.activityDisabled || isScheduledContent(item, timeZone))) return false;
  if (!query) return true;
  const fields = [item.title, item.description, item.path, item.date, ...item.tags, ...item.categories, ...labels];
  if (fields.some(field => field?.toLowerCase().includes(query))) return true;
  const routes = [item.publicPath, ...(item.aliases ?? [])];
  return routes.some(route => route?.toLowerCase().includes(query));
}

const titles = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });

function sortTitle(item: ArticleSummary) {
  if (item.kind === 'thread' || item.kind === 'topic') return item.title || item.description || item.path;
  return displayTitle(item);
}

export function orderLibrary(items: ArticleSummary[], kind: LibraryKind, order: LibrarySort) {
  if (order === 'default' && kind !== 'thread' && kind !== 'topic') return sortLibrary(items, kind);
  if (order === 'title' || order === 'title-desc') {
    const direction = order === 'title' ? 1 : -1;
    return [...items].sort(
      (left, right) =>
        direction * titles.compare(sortTitle(left), sortTitle(right)) || left.path.localeCompare(right.path),
    );
  }

  const timestamp = (item: ArticleSummary) =>
    Date.parse(order === 'updated' ? item.updated || item.date : item.date);
  return [...items].sort((left, right) => {
    const leftTime = timestamp(left);
    const rightTime = timestamp(right);
    // Undated entries always follow dated entries, including in ascending order.
    if (Number.isNaN(leftTime) !== Number.isNaN(rightTime)) return Number.isNaN(leftTime) ? 1 : -1;
    const difference = order === 'oldest' ? leftTime - rightTime : rightTime - leftTime;
    return difference || left.path.localeCompare(right.path);
  });
}
