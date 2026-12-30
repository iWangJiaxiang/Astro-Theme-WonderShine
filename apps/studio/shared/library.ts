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

export function parentSection(item: ArticleSummary, items: ArticleSummary[]): string {
  return items.filter(candidate => candidate.kind === 'collection' && isSection(candidate) && candidate.path !== item.path && (!item.lang || !candidate.lang || candidate.lang === item.lang) && (isSection(item) ? sectionDirectory(item.path) !== sectionDirectory(candidate.path) : true) && item.path.startsWith(sectionDirectory(candidate.path)))
    .sort((a, b) => b.path.length - a.path.length)[0]?.path || items.find(candidate => candidate.kind === 'collection' && !isLibraryItem(candidate) && candidate.lang === item.lang)?.path || collectionRoot;
}

export function sectionTrail(path: string, items: ArticleSummary[]): ArticleSummary[] {
  const selected = items.find(item => item.path === path);
  return items.filter(item => item.kind === 'collection' && isSection(item) && isLibraryItem(item) && (!selected?.lang || !item.lang || item.lang === selected.lang) && (item.path === path || path.startsWith(sectionDirectory(item.path))))
    .sort((a, b) => a.path.length - b.path.length);
}

export function sortLibrary(items: ArticleSummary[], kind: ArticleSummary['kind']): ArticleSummary[] {
  return [...items].sort((a, b) => {
    if (kind === 'collection') {
      const leftFolder = isSection(a);
      const rightFolder = isSection(b);
      if (leftFolder !== rightFolder) return leftFolder ? -1 : 1;
      return leftFolder ? compareCollectionFolders(a, b) : compareCollectionEntries(a, b);
    }
    if ((kind === 'article' || kind === 'thread') && a.date !== b.date) return (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0);
    return displayTitle(a).localeCompare(displayTitle(b), 'zh-CN', { numeric: true });
  });
}
