import { defaultLocale, type Locale } from '../lib/i18n';
import type { MarkdownInstance } from 'astro';

export type GuideId = 'getting-started' | 'migration' | 'studio-first-article' | 'configuration' | 'studio-workspaces' | 'deployment' | 'upgrading';
type Source = Pick<MarkdownInstance<Record<string, unknown>>, 'file' | 'compiledContent' | 'frontmatter'>;
export interface Entry {
  id: GuideId;
  file: string;
  load: () => Promise<Source>;
  // Publish only the Chinese author-facing section of the bilingual engineering document.
  excerpt?: { heading: string; endBefore: string };
}
const guides: Entry[] = [
  { id: 'getting-started', file: 'docs/getting-started.md', load: () => import('../../../../docs/getting-started.md') },
  { id: 'migration', file: 'docs/migration.md', load: () => import('../../../../docs/migration.md') },
  { id: 'studio-first-article', file: 'docs/studio-first-article.md', load: () => import('../../../../docs/studio-first-article.md') },
  { id: 'configuration', file: 'docs/configuration.md', load: () => import('../../../../docs/configuration.md') },
  { id: 'studio-workspaces', file: 'docs/studio-workspaces.md', load: () => import('../../../../docs/studio-workspaces.md'), excerpt: { heading: '保存方式与默认值', endBefore: 'API：' } },
  { id: 'deployment', file: 'docs/deployment.md', load: () => import('../../../../docs/deployment.md') },
  { id: 'upgrading', file: 'docs/upgrading.md', load: () => import('../../../../docs/upgrading.md') },
];
const fixtures: Entry[] = [{
  id: 'getting-started', file: 'apps/site/src/docs/fixtures/getting-started.en.md',
  load: () => import('./fixtures/getting-started.en.md'),
}];
const publishedEntries: Partial<Record<Locale, Entry[]>> = { 'zh-CN': guides };
export function entriesFor(locale: Locale): Entry[] {
  return locale === 'en' && process.env.SITE_I18N_FIXTURE === '1' ? fixtures : publishedEntries[locale] ?? [];
}
export const guideSlug = (id?: GuideId) => id ? `docs/${id}` : 'docs';

// Home links follow the actual translation, falling back explicitly to the source language.
export function guideLocale(locale: Locale, id: GuideId): Locale {
  if (entriesFor(locale).some(entry => entry.id === id)) return locale;
  if (entriesFor(defaultLocale).some(entry => entry.id === id)) return defaultLocale;
  throw new Error(`Missing source guide: ${id}`);
}
