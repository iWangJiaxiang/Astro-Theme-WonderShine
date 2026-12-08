import type { ArticleSummary, ContentLanguages, Json } from '../shared/types';
export type LocalizedKind = 'thread' | 'topic';
export type { ContentLanguages };
export interface ContentDraft { path: string; initial: Record<string, Json>; initialBody?: string }
// Keep unclassifiable files reachable outside language and publication filters.
export function unclassifiedContentErrors(items: ArticleSummary[], kind: LocalizedKind): ArticleSummary[] {
  return items.filter(item => item.kind === kind && !!item.error && !item.lang);
}
export function contentId(kind: LocalizedKind): string { return kind === 'thread' ? crypto.randomUUID() : `t_${crypto.randomUUID().replaceAll('-', '')}`; }
export function localizedPath(kind: LocalizedKind, id: string, language: string, defaultLanguage: string): string {
  return `content/${kind === 'thread' ? 'threads' : 'topics'}/${id}/index${language === defaultLanguage ? '' : `.${language}`}.md`;
}
export function newThread(language: string, defaultLanguage: string, id = contentId('thread'), date = ''): ContentDraft {
  return { path: localizedPath('thread', id, language, defaultLanguage), initial: { draft: true, date, 'extra.kind': 'thread', 'extra.id': id } };
}
export function newTopic(language: string, defaultLanguage: string, id = contentId('topic')): ContentDraft {
  return { path: localizedPath('topic', id, language, defaultLanguage), initial: { draft: true, 'extra.kind': 'topic', 'extra.id': id, layout: 'topic' } };
}
export function topicOptions(items: ArticleSummary[], language: string): ArticleSummary[] {
  const choices = new Map<string, ArticleSummary>();
  for (const item of items) {
    if (item.kind !== 'topic' || item.error || !item.id) continue;
    if (!choices.has(item.id) || item.lang === language) choices.set(item.id, item);
  }
  return [...choices.values()];
}
export function contentLabel(body: string, title?: Json): string {
  return String(title || body.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/[#*_>`~]/g, '').trim().split('\n')[0] || '').slice(0, 90);
}
