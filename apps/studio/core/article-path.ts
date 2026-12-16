import { calendarDay } from '../../../packages/theme/src/lib/date-display.js';
import { normalizedDate } from '../../../packages/theme/src/lib/date-parts.js';
import { slugify } from '../../../packages/theme/src/lib/slugify.js';
import { articleBundle, localizedArticlePath } from '../../../packages/theme/src/lib/article-paths.js';
import { validArticleSlug } from '../shared/library.js';
import { translationLocation } from '../shared/translation.js';
import type { ContentLanguages } from '../shared/types.js';
import { patchToml, removeTomlFields, splitDocument } from './content.js';
import type { Repository, RepositoryWrite } from '../shared/repository.js';
import { StudioError } from './errors.js';
import { listRepositoryText } from './repository-text.js';

const alphabet = 'abcdefghijklmnopqrstuvwxyz';

export async function generateArticlePath(repository: Repository, date: string, timeZone?: string): Promise<string> {
  const day = calendarDay(normalizedDate(date), timeZone);
  if (!day) throw new StudioError(400, '请选择有效的日期和时间');

  // Only scan when assigning a path. Also reserve URLs used by aliases and drafts.
  const documents = await listRepositoryText(repository);
  for (let attempt = 0; attempt < 10; attempt++) {
    const randomValues = crypto.getRandomValues(new Uint32Array(5));
    let suffix = '';
    for (const value of randomValues) {
      suffix += alphabet[value % alphabet.length];
    }
    const candidate = day + '-' + suffix;
    if (!documents.some(document => document.text.includes(candidate))) return candidate;
  }
  throw new StudioError(409, '未能生成可用的文章路径，请重试或手动填写路径');
}

// An explicit front-matter path already includes the language prefix.
// Only the default-language document owns the editable slug.
export async function articleRoutes(
  repository: Repository,
  path: string,
  requestedSlug: unknown,
  languages: ContentLanguages,
) {
  const bundle = articleBundle(path)!;
  const { defaultLanguage } = languages;
  const { sourceLanguage, translationKey } = translationLocation(path, defaultLanguage, languages);
  const isDefault = sourceLanguage === defaultLanguage;
  const source = await repository.read(translationKey);
  const metadata = source && splitDocument(source.text).metadata;
  const previousSlug = metadata?.slug ?? articleBundle(translationKey, metadata?.path)?.slug;
  const selected = isDefault ? requestedSlug ?? previousSlug : previousSlug;
  const candidate = selected || slugify(bundle.folder).slice(0, 200).replace(/-+$/, '');
  if (!validArticleSlug(candidate)) {
    throw new StudioError(400, '请输入单个有效的网址标识，例如 first-song');
  }

  const slug = candidate;
  const route = localizedArticlePath(bundle.year, slug, sourceLanguage, defaultLanguage);
  const entries: RepositoryWrite[] = [];
  const revisions = new Map<string, string | null>();
  if (!isDefault) revisions.set(translationKey, source?.revision ?? null);

  // Change the derived paths in the same revision-checked write as the original.
  if (isDefault && slug !== previousSlug) {
    for (const language of languages.languages) {
      if (language === defaultLanguage) continue;
      const siblingPath = translationLocation(path, language, languages).path;
      const sibling = await repository.read(siblingPath);
      revisions.set(siblingPath, sibling?.revision ?? null);
      if (!sibling) continue;
      const document = splitDocument(sibling.text);
      const header = patchToml(removeTomlFields(document.header, ['slug']), {
        path: localizedArticlePath(bundle.year, slug, language, defaultLanguage),
      });
      const text = sibling.text.slice(0, document.start) + header + sibling.text.slice(document.end);
      if (text !== sibling.text) entries.push({ path: siblingPath, text, expectedRevision: sibling.revision });
    }
  }

  async function guard(current: Repository) {
    for (const [file, revision] of revisions) {
      const latest = await current.read(file);
      if ((latest?.revision ?? null) !== revision) {
        throw new StudioError(409, '文件已更新，请重新加载并合并修改');
      }
    }
    if (previousSlug === slug) return;
    const reserved = new Set(languages.languages.map(language =>
      localizedArticlePath(bundle.year, slug, language, defaultLanguage)));
    for (const file of await listRepositoryText(current)) {
      if (!file.path.endsWith('.md')) continue;
      const other = articleBundle(file.path);
      if (other?.year === bundle.year && other.folder === bundle.folder) continue;
      let metadata;
      try {
        metadata = splitDocument(file.text).metadata;
      } catch {
        continue;
      }
      const paths = [metadata.path, ...(Array.isArray(metadata.aliases) ? metadata.aliases : [])];
      if (other?.year === bundle.year && file.path.endsWith('/index.md') && !metadata.path) {
        paths.push(`articles/${other.year}/${metadata.slug || slugify(other.folder)}`);
      }
      if (paths.some(value => typeof value === 'string' && reserved.has(value.replace(/^\/+|\/+$/g, '')))) {
        throw new StudioError(409, '该年份已有文章使用此网址标识，请修改后保存');
      }
    }
  }
  return { path: route, slug: isDefault ? slug : undefined, entries, guard };
}
