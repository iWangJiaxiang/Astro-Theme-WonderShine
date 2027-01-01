import type { ArticleSummary, Json } from './types.js';
import { compareCollectionEntries, compareCollectionFolders } from '../../../packages/theme/src/lib/collection-order.js';

export function documentLabel(body: string, title?: Json): string {
  const text = title ? String(title) : body
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#*_>`~]/g, '')
    .trim().split('\n')[0];
  return shortenLabel(text, 90);
}

export function shortenLabel(text: string, limit: number): string {
  // Keep one character past the limit to distinguish exact fits from excerpts.
  const characters = Array.from(text.slice(0, (limit + 1) * 2));
  if (characters.length <= limit) return text;
  const excerpt = characters.slice(0, limit).join('').trimEnd();
  const wholeWords = /[a-z0-9]/i.test(characters[limit])
    ? excerpt.replace(/\s+[a-z0-9’-]+$/i, '')
    : excerpt;
  return (wholeWords || excerpt) + '…';
}

export const collectionRoot = 'content/collections/_index.md';
export const isSection = (item: Pick<ArticleSummary, 'path'>) => /\/_index(?:\.[A-Za-z0-9-]+)?\.md$/.test(item.path);
export { articleBundle } from '../../../packages/theme/src/lib/article-paths.js';
export const articleFolderOccupied = '文稿目录「{year}/{folder}」已有文章。请修改标题后保存。';
export const articleMediaConflict = '文稿目录「{year}/{folder}」已有文章。请先修改新文章的标题，再添加配图。';
export const articleSlugOccupied = '该年份已有文章使用此网址标识，请修改后保存';

export function validArticleSlug(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 200 && /^[a-z0-9][a-z0-9-]*$/.test(value);
}

export function isArticlePath(path: string): boolean {
  return path.startsWith('content/articles/') && path.endsWith('.md') && !isSection({ path });
}
export const isLibraryItem = (item: ArticleSummary) => item.kind === 'collection' ? !/^content\/collections\/_index(?:\.[A-Za-z0-9-]+)?\.md$/.test(item.path) : !isSection(item);
export const sectionDirectory = (path: string) => path.replace(/_index(?:\.[A-Za-z0-9-]+)?\.md$/, '');

// Resolve the localized section first. A published translation can override
// the default section's draft flag without changing the child's own setting.
export function hasDraftParent(path: string, suffix: string, sectionDrafts: ReadonlyMap<string, boolean>) {
  const parts = path.split('/');
  parts.pop();
  if (isSection({ path })) parts.pop();
  while (parts.length) {
    const base = parts.join('/') + '/_index';
    if (sectionDrafts.get(base + suffix + '.md') ?? sectionDrafts.get(base + '.md')) return true;
    parts.pop();
  }
  return false;
}

export function contentLabel(item: ArticleSummary): string {
  if (item.kind === 'collection') return !isSection(item) ? '章节' : item.render === false ? '目录分组' : item.layout === 'collection-list' ? '专栏' : '合集';
  return item.kind === 'article' ? '文章' : item.kind === 'thread' ? '动态' : '页面';
}

export function displayTitle(item: ArticleSummary): string {
  const fallbackTitle = item.path.split('/').slice(-2).join('/');
  if (item.title.trim() && item.title !== item.path && !(isSection(item) && item.title === fallbackTitle)) return item.title;
  if (item.path === collectionRoot) return '合集首页';
  const parts = item.path.split('/');
  return /^_?index(?:\.[A-Za-z0-9-]+)?\.md$/.test(parts.at(-1)!) ? parts.at(-2)! : parts.at(-1)!.replace(/\.md$/, '');
}

// Build once per content snapshot. Look up only the directories on each item's path.
export function collectionIndex(items: ArticleSummary[]) {
  const directories = new Map<string, ArticleSummary[]>();
  for (const item of items) {
    if (item.kind !== 'collection' || !isSection(item)) continue;
    const directory = sectionDirectory(item.path);
    const sections = directories.get(directory);
    if (sections) sections.push(item);
    else directories.set(directory, [item]);
  }

  function ancestors(item: ArticleSummary) {
    const sections: ArticleSummary[] = [];
    for (let end = item.path.indexOf('/'); end >= 0; end = item.path.indexOf('/', end + 1)) {
      const candidates = directories.get(item.path.slice(0, end + 1));
      if (!candidates) continue;
      for (const section of candidates) {
        if (!item.lang || !section.lang || section.lang === item.lang) sections.push(section);
      }
    }
    return sections;
  }

  return {
    parentSection(item: ArticleSummary) {
      const own = isSection(item) ? sectionDirectory(item.path) : undefined;
      return ancestors(item)
        .filter(section => sectionDirectory(section.path) !== own)
        .sort((a, b) => b.path.length - a.path.length)[0]?.path ?? collectionRoot;
    },
    sectionTrail(item: ArticleSummary) {
      return ancestors(item).filter(isLibraryItem).sort((a, b) => a.path.length - b.path.length);
    },
  };
}

const libraryTitles = new Intl.Collator('zh-CN', { numeric: true });

export function sortLibrary(items: ArticleSummary[], kind: ArticleSummary['kind']): ArticleSummary[] {
  return [...items].sort((a, b) => {
    if (kind === 'collection') {
      const leftFolder = isSection(a);
      const rightFolder = isSection(b);
      if (leftFolder !== rightFolder) return leftFolder ? -1 : 1;
      return leftFolder ? compareCollectionFolders(a, b) : compareCollectionEntries(a, b);
    }
    if ((kind === 'article' || kind === 'thread') && a.date !== b.date) return (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0);
    return libraryTitles.compare(displayTitle(a), displayTitle(b));
  });
}
