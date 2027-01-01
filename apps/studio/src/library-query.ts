import { isScheduledContent } from './thread-detail';
import { normalizedDate } from '../../../packages/theme/src/lib/date-parts';
import { dateTitle } from '../../../packages/theme/src/lib/date-display';
import { displayTitle, isLibraryItem, sortLibrary } from '../shared/library';
import { contentLanguageSuffix } from '../shared/translation';
import type { Choice } from '../shared/choices';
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

export function duplicateTitles(titles: string[]) {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const title of titles) {
    if (seen.has(title)) duplicates.add(title);
    seen.add(title);
  }
  return duplicates;
}

// Keep the original name searchable when a label needs an ID to distinguish it.
export function disambiguateChoices(choices: Choice[]): Choice[] {
  const duplicates = duplicateTitles(choices.map(choice => choice.label));
  if (!duplicates.size) return choices;
  return choices.map(choice => {
    if (!duplicates.has(choice.label)) return choice;
    return {
      ...choice,
      label: `${choice.label} (${choice.value})`,
      searchTerms: [...(choice.searchTerms ?? []), choice.label],
    };
  });
}

export function choiceLabels(choices: Choice[]) {
  return new Map(disambiguateChoices(choices).map(choice => [choice.value, choice.label]));
}

export function referenceKey(item: ArticleSummary) {
  return (item.translationKey || item.path).replace(/^content\//, '');
}

export function referenceArticles(items: ArticleSummary[], language: string, defaultLanguage?: string) {
  const grouped = new Map<string, ArticleSummary>();
  for (const item of items.filter(
    (item) =>
      (item.kind === 'article' ||
        (item.kind === 'collection' && !item.path.startsWith('content/collections/album/'))) &&
      !/\/_index(?:\.[^.]+)?\.md$/.test(item.path) &&
      !item.error,
  )) {
    const current = grouped.get(referenceKey(item));
    if (!current || item.lang === language ||
      (current.lang !== language && item.lang === defaultLanguage)) grouped.set(referenceKey(item), item);
  }
  const articles = [...grouped.values()];
  const labels = choiceLabels(articles.map(item => ({ value: referenceKey(item), label: item.title })));
  return articles.map(item => ({ ...item, label: labels.get(referenceKey(item)) || referenceKey(item) }));
}

export function librarySearchQuery(search: string) {
  const query = search.trim().toLowerCase();
  if (!/^(https?:\/\/|\/)/.test(query)) return query;
  try {
    const path = new URL(query, 'https://localhost/').pathname;
    if (path === '/') return query;
    const decoded = decodeURI(path).toLowerCase();
    // Treat full addresses as exact lookups even if the last slash was omitted.
    return query.startsWith('/') || decoded.endsWith('/') ? decoded : decoded + '/';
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
  const routes = [item.publicPath, ...(item.aliases ?? [])];
  if (query.startsWith('/')) {
    // A pasted public address identifies a language as well as an article.
    // Matching partway through /zh-CN/articles/... would select the translation.
    if (query.startsWith('/content/')) return item.path.toLowerCase().startsWith(query.slice(1));
    return routes.some(route => {
      if (!route) return false;
      const path = librarySearchQuery(route.startsWith('/') ? route : '/' + route);
      if (!query.endsWith('/')) return path.startsWith(query);
      return path === query || path + '/' === query;
    });
  }
  const fields = [item.title, item.description, item.path, ...item.tags, ...item.categories, ...labels];
  if (fields.some(field => field?.toLowerCase().includes(query))) return true;
  // Search the same calendar day the site displays. A pasted ISO timestamp still identifies the file.
  if (item.date && /\d/.test(query)) {
    const localDate = dateTitle(normalizedDate(item.date), timeZone);
    if ((localDate || item.date).toLowerCase().includes(query) || item.date.toLowerCase() === query) return true;
    if (/[tz]/.test(query) && normalizedDate(query) && Date.parse(item.date) === Date.parse(query)) return true;
  }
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
