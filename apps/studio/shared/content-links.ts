import type { ContentLanguages, Json } from './types.js';
import { translationLocation } from './translation.js';
import { canonicalNativeThreadRoute } from './thread-routes.js';
import { collectionDirectorySegments, type CollectionSections } from '../../../packages/theme/src/lib/collection-paths.js';
import { asciiSlug, canonicalPath, safePathSegment, stripDatePrefix } from '../../../packages/theme/src/lib/content-paths.js';

function publicRoute(path: string) {
  try {
    return { publicPath: canonicalPath(path) };
  } catch {
    return { linkWarning: '公开路径无效，请检查内容的路径设置' };
  }
}

// The editor removes a blank path on save. Preview the same fallback as the content index.
export function pageLink(file: string, values: Record<string, Json>, languages: ContentLanguages) {
  const metadata: Record<string, Json> = {};
  if (values.path) metadata.path = values.path;
  if (values.slug) metadata.slug = values.slug;
  return contentLink(file, metadata, {
    default_language: languages.defaultLanguage,
    languages: Object.fromEntries(languages.languages.map(language => [language, {}])),
    slugify: languages.slugify ?? {},
  });
}

// A front-matter path is absolute, including translated pages (legacy URL compatibility).
export function contentLink(
  file: string,
  metadata: Record<string, Json>,
  config: Record<string, Json>,
  collectionSections?: CollectionSections,
): { publicPath?: string; linkWarning?: string } {
  const defaultLanguage = String(config.default_language || 'en');
  const languages = [defaultLanguage, ...Object.keys(config.languages || {})];
  const localized = translationLocation(file, defaultLanguage, { defaultLanguage, languages });
  file = localized.translationKey;
  const prefix = localized.sourceLanguage === defaultLanguage ? '' : '/' + localized.sourceLanguage;
  const thread = file.match(/^content\/threads\/([^/]+)\/index(?:\.[A-Za-z0-9-]+)?\.md$/);
  if (thread) {
    return { publicPath: canonicalNativeThreadRoute(thread[1], localized.sourceLanguage, defaultLanguage) };
  }
  const path = metadata.path;
  if (typeof path === 'string') return publicRoute(path);
  // Topics use ordinary content paths, including the configured slugify strategy.
  const slugify = config.slugify && typeof config.slugify === 'object' && !Array.isArray(config.slugify) ? config.slugify : {};
  const strategy = String(slugify.paths || 'on');
  const section = file.endsWith('/_index.md');
  const parts = file.replace(/^content\//, '').split('/');
  let stem = parts.pop()!.replace(/\.md$/, '');
  if (stem === 'index') stem = parts.pop() || '';
  else if (section) stem = '';
  if (!section && typeof metadata.slug === 'string') stem = metadata.slug;
  if (!section && !metadata.slug && slugify.paths_keep_dates !== true) stem = stripDatePrefix(stem);
  let segments = parts;
  if (parts[0] === 'collections') {
    if (collectionSections) {
      segments = collectionDirectorySegments(parts, collectionSections, localized.sourceLanguage, defaultLanguage);
    } else if (section && typeof metadata.slug === 'string' && metadata.slug.trim()) {
      segments[segments.length - 1] = metadata.slug.trim();
    }
  }
  if (!section) segments.push(stem);
  const preserve = strategy === 'safe' || strategy === 'off';
  if (!preserve && segments.some(value => /[^\x00-\x7f]/.test(value))) {
    return { linkWarning: '此路径需要转写，请填写构建后的地址' };
  }
  const route = segments.map(preserve ? safePathSegment : asciiSlug).join('/');
  return publicRoute(prefix + '/' + route);
}
