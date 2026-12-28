import type { ArticleSummary } from '../shared/types';
import type { Choice } from '../shared/choices';
import { isScheduledContent } from './thread-detail';

// Keep the saved source path, even when the reader sees a translated version.
export function localizedPostChoices(posts: ArticleSummary[], language?: string, timezone?: string) {
  const candidates = posts.filter(item => !language || !item.lang || item.lang === language);
  const byPath = new Map(posts.map(item => [item.path.replace(/^content\//, ''), item]));
  const translations = new Map(candidates.filter(item => item.translationKey).map(item => [item.translationKey, item]));
  const titles = new Set<string>();
  const duplicates = new Set<string>();
  for (const item of candidates) {
    if (titles.has(item.title)) duplicates.add(item.title);
    titles.add(item.title);
  }
  function resolve(path: string) {
    const source = byPath.get(path);
    if (!source || !language || !source.lang || source.lang === language) return source;
    return source.translationKey ? translations.get(source.translationKey) : undefined;
  }
  function choice(item: ArticleSummary, value = item.path.replace(/^content\//, '')): Choice {
    const path = item.path.replace(/^content\//, '');
    return {
      value, draft: item.draft, parentDraft: item.parentDraft, scheduled: isScheduledContent(item, timezone),
      label: duplicates.has(item.title) ? `${item.title} (${path})` : item.title || path,
      searchTerms: [path, byPath.get(value)?.title || ''],
    };
  }
  function options(current?: string) {
    const selected = current ? resolve(current) : undefined;
    return candidates.map(item => choice(item, item === selected ? current : undefined));
  }
  return { byPath, resolve, choice, options };
}
