import type { DataRecord } from './types';

export const defaultFeedFilenames = ['rss.xml', 'articles.xml', 'threads.xml', 'timeline.xml', 'atom.xml'];

export function feedFilenames(config: DataRecord, lang: string): string[] {
  return config.languages?.[lang]?.feed_filenames ?? config.feed_filenames ?? defaultFeedFilenames;
}

export function siteFeedFilenames(config: DataRecord, lang: string): string[] {
  return (config.languages?.[lang]?.generate_feeds ?? config.generate_feeds) === true ? feedFilenames(config, lang) : [];
}

export function defaultFeedFilename(config: DataRecord, lang: string): string | undefined {
  const names = siteFeedFilenames(config, lang);
  return ['rss.xml', 'timeline.xml', 'atom.xml'].find(name => names.includes(name)) ?? names[0];
}
