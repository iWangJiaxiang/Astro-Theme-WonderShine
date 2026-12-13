import type { DataRecord } from './types';

export const defaultFeedFilenames = ['rss.xml', 'articles.xml', 'threads.xml', 'timeline.xml', 'atom.xml'];
export const defaultThreadTitleLength = 30;
export const threadSummaryLength = 70;

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

// Keep the Studio preview and generated feeds on the same character boundaries.
export function limitFeedText(text: string, limit: number): string {
  let count = 0;
  for (const { index } of graphemes.segment(text)) {
    if (count === limit) return text.slice(0, index);
    count++;
  }
  return text;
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
