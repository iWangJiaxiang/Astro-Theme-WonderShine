import { defaultLocale, type Locale } from '../lib/i18n';
import type { MarkdownInstance } from 'astro';

export type GuideId = 'getting-started' | 'migration' | 'configuration' | 'studio-workspaces' | 'deployment' | 'upgrading';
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
  { id: 'configuration', file: 'docs/configuration.md', load: () => import('../../../../docs/configuration.md') },
  { id: 'studio-workspaces', file: 'docs/studio-workspaces.md', load: () => import('../../../../docs/studio-workspaces.md'), excerpt: { heading: '保存方式与默认值', endBefore: 'API：' } },
  { id: 'deployment', file: 'docs/deployment.md', load: () => import('../../../../docs/deployment.md') },
  { id: 'upgrading', file: 'docs/upgrading.md', load: () => import('../../../../docs/upgrading.md') },
];
const fixtures: Entry[] = [{
  id: 'getting-started', file: 'apps/site/src/docs/fixtures/getting-started.en.md',
  load: () => import('./fixtures/getting-started.en.md'),
}];
export function entriesFor(locale: Locale): Entry[] {
  if (locale === defaultLocale) return guides;
  return locale === 'en' && process.env.SITE_I18N_FIXTURE === '1' ? fixtures : [];
}
export const guideSlug = (id?: GuideId) => id ? `docs/${id}` : 'docs';
