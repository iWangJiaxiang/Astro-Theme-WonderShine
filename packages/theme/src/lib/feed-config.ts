import type { DataRecord } from './types';

export const defaultFeedFilenames = ['rss.xml', 'articles.xml', 'threads.xml', 'timeline.xml', 'atom.xml'];
export const defaultThreadTitleLength = 30;
export const threadSummaryLength = 70;

export function isSubscriptionLink(href: unknown): href is string {
  if (typeof href !== 'string' || !href.trim()) return false;
  try {
    const url = new URL(href, 'https://content.invalid');
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const englishWords = new Intl.Segmenter('en', { granularity: 'word' });

export function usesEnglishWords(language: string): boolean {
  return /^en(?:-|$)/i.test(language);
}

function* feedUnits(text: string, language: string) {
  if (usesEnglishWords(language)) {
    for (const segment of englishWords.segment(text)) {
      if (segment.isWordLike) yield segment;
    }
  } else {
    yield* graphemes.segment(text);
  }
}

// Slice only when another word or character exists, preserving punctuation at the limit.
export function limitFeedText(text: string, limit: number, language = ''): string {
  let count = 0;
  for (const { index } of feedUnits(text, language)) {
    if (count === limit) return text.slice(0, index);
    count++;
  }
  return text;
}

export function limitThreadText(text: string, limit: number, language: string): string {
  const excerpt = limitFeedText(text, limit, language);
  return excerpt === text ? text : excerpt.trimEnd() + '…';
}

export function threadTitleBodyLimit(prefix: string, limit: number, language: string): number {
  let remaining = limit;
  for (const _ of feedUnits(prefix, language)) {
    remaining--;
    if (remaining === 0) break;
  }
  return remaining;
}

export function automaticThreadTitle(text: string, prefix: string, limit: number, language: string): string {
  const remaining = threadTitleBodyLimit(prefix, limit, language);
  // Ignore an oversized hand-written or inherited prefix so the body stays visible.
  if (!remaining) return limitThreadText(text, limit, language);
  const body = limitThreadText(text, remaining, language);
  // Prefix and body were counted separately. Keep adjacent English words distinct.
  const needsSpace = usesEnglishWords(language) && /[\p{L}\p{N}]$/u.test(prefix) && /^[\p{L}\p{N}]/u.test(body);
  return prefix + (needsSpace ? ' ' : '') + body;
}

export function feedFilenames(config: DataRecord, lang: string): string[] {
  return config.languages?.[lang]?.feed_filenames ?? config.feed_filenames ?? defaultFeedFilenames;
}

export function siteFeedFilenames(config: DataRecord, lang: string): string[] {
  return (config.languages?.[lang]?.generate_feeds ?? config.generate_feeds) === true ? feedFilenames(config, lang) : [];
}

export function defaultFeedFilename(names: string[]): string | undefined {
  return ['rss.xml', 'timeline.xml', 'atom.xml'].find(name => names.includes(name)) ?? names[0];
}

export function discoveryFilenames(names: string[]): string[] {
  const first = defaultFeedFilename(names);
  return first ? [first, ...names.filter(name => name !== first)] : [];
}
