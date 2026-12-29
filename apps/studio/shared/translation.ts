import { StudioError } from '../core/errors.js';
import { isDeepStrictEqual } from '../core/portable.js';
import type { ContentLanguages, Json } from './types.js';

export interface TranslationSettings { baseUrl: string; model: string; apiKey: string }
export interface TranslationCapabilities { enabled: boolean; model?: string }
export interface TranslationRequest { path: string; revision: string; language: string }
export interface TranslationResult { path: string; revision: string }

export function contentLanguageSuffix(path: string, config?: ContentLanguages): string | undefined {
  const suffix = path.match(/\.([A-Za-z0-9-]+)\.md$/)?.[1];
  if (!suffix) return undefined;
  if (config) return config.languages.includes(suffix) ? suffix : undefined;
  // Without a site configuration, only recognize common language tags in legacy previews.
  return /^[a-z]{2,3}(-[a-z0-9]+)*$/i.test(suffix) ? suffix : undefined;
}

// Public routes also come from read-only sections such as content/timeline.
export function contentSourceLocation(path: string, config: ContentLanguages) {
  if (!/^content\/.+\.md$/.test(path)) throw new Error('请选择文章或页面路径');
  const suffix = contentLanguageSuffix(path, config);
  const sourceLanguage = suffix ?? config.defaultLanguage;
  const translationKey = suffix ? path.slice(0, -(suffix.length + 4)) + '.md' : path;
  return { sourceLanguage, translationKey };
}

export function translationLocation(path: string, language: string, config: ContentLanguages) {
  if (!/^content\/(?:(?:articles|pages|collections|threads|topics)\/.+|_index(?:\.[A-Za-z0-9-]+)?)\.md$/.test(path)) throw new Error('此类内容暂不支持创建翻译版本');
  if (!config.languages.includes(language)) throw new Error('目标语言未在站点中配置');
  const { sourceLanguage, translationKey } = contentSourceLocation(path, config);
  const target = language === config.defaultLanguage ? translationKey : translationKey.slice(0, -3) + '.' + language + '.md';
  return { path: target, sourceLanguage, translationKey };
}

export function subscriptionPagePath(path: string, language: string, defaultLanguage: string, sourceLanguage = defaultLanguage) {
  const route = path.replace(/^\/+|\/+$/g, '');
  const sourcePrefix = sourceLanguage + '/';
  const base = sourceLanguage !== defaultLanguage && route.startsWith(sourcePrefix)
    ? route.slice(sourcePrefix.length)
    : route;
  return language === defaultLanguage ? base : `${language}/${base}`;
}

export function translationTextChanged(before: Record<string, Json>, after: Record<string, Json>, oldBody: string, body: string): boolean {
  return oldBody !== body || ['title', 'description'].some(key => String(before[key] ?? '') !== String(after[key] ?? ''));
}

export interface TranslationTerm {
  kind: 'tags' | 'categories';
  id: string;
  name: string;
  language: string;
  index: number;
}

export interface TranslationDependencies {
  terms: TranslationTerm[];
  topics: (TranslationRequest & { id: string; name: string })[];
}

export type TranslationJob = TranslationRequest & { terms?: TranslationTerm[] };

export function dependencyUrl({ path, revision, language }: TranslationRequest) {
  return '/translation/dependencies?' + new URLSearchParams({ path, revision, language });
}

export function dependencyRequest(query: URLSearchParams): TranslationRequest {
  return {
    path: query.get('path') ?? '',
    revision: query.get('revision') ?? '',
    language: query.get('language') ?? '',
  };
}

// Recheck what the user approved before contacting either a server or a device provider.
export function checkTranslationJob(input: TranslationJob, dependencies: TranslationDependencies) {
  if (input.terms !== undefined) {
    if (dependencies.terms.length && isDeepStrictEqual(input.terms, dependencies.terms)) return;
  } else if (!dependencies.terms.length && !dependencies.topics.length) {
    return;
  }
  throw new StudioError(409, '关联项已变化，请重新检查后翻译');
}
