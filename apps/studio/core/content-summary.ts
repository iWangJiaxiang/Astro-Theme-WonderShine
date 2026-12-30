import { articleBundle, localizedArticlePath } from '../../../packages/theme/src/lib/article-paths.js';
import { canonicalPath } from '../../../packages/theme/src/lib/content-paths.js';
import { allowsDocumentIndex, supportsMarkdown } from '../../../packages/theme/src/lib/robots.js';
import { normalizeLayout } from '../../../packages/theme/src/lib/site-config.js';
import { splitDocument } from './document-frontmatter.js';
import type { ArticleReference, ArticleSummary, ContentLanguages, Json } from '../shared/types.js';
import { stringValues } from '../shared/choices.js';
import { contentLink } from '../shared/content-links.js';
import type { CollectionSections } from '../../../packages/theme/src/lib/collection-paths.js';
import { documentLabel, hasDraftParent, isSection } from '../shared/library.js';
import { contentSourceLocation } from '../shared/translation.js';
import { getValue } from './content.js';
import { threadLanguages, threadPath } from './threads.js';
import { topicPath } from './topics.js';

/** Config-independent facts only: no source document, arbitrary metadata, or revision. */
export interface ContentSummaryFacts {
  path: string;
  kind: ArticleSummary['kind'];
  fields?: {
    title: string | undefined; threadTitle: string; threadTitleTruncated?: boolean; date: string; updated: string; id: string;
    references: ArticleReference[]; topics: string[]; draft: boolean; translationReady?: boolean;
    tags: string[]; categories: string[]; displayTags: string[]; layout?: string; aliases?: string[];
    link: { path?: string; slug?: string };
    cover?: string; description: string; render: boolean; weight: number; excludeMarkdown?: boolean;
  };
}

export interface ContentSummaryContext {
  config: Record<string, Json>;
  languages: ContentLanguages;
}

/** The caller owns config invalidation; creating a new context never reads documents. */
export function createContentSummaryContext(config: Record<string, Json> = {}): ContentSummaryContext {
  return { config, languages: threadLanguages(config) };
}

const date = (value: unknown) => value instanceof Date ? value.toISOString() : typeof value === 'string' ? value : '';

/**
 * Deliberate normalization of the legacy unchecked cast: malformed reference lists
 * become empty, and only ArticleReference scalar fields may enter retained facts.
 * Reject unknown keys rather than retaining arbitrary nested metadata. This is a
 * structural boundary; repository/language-dependent validation remains on save.
 */
function summaryReferences(value: unknown): ArticleReference[] {
  if (!Array.isArray(value) || value.length > 12) return [];
  const references: ArticleReference[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
    if (item.kind === 'internal' && typeof item.path === 'string'
      && Object.keys(item).every(key => key === 'kind' || key === 'path')) {
      references.push({ kind: 'internal', path: item.path });
    } else if (item.kind === 'external' && typeof item.url === 'string' && typeof item.title === 'string'
      && Object.keys(item).every(key => key === 'kind' || key === 'url' || key === 'title')) {
      references.push({ kind: 'external', url: item.url, title: item.title });
    } else return [];
  }
  return references;
}

function contentAliases(aliases: unknown[]) {
  const paths: string[] = [];
  for (const alias of aliases) {
    if (typeof alias !== 'string' || !alias.trim()) continue;
    try {
      paths.push(canonicalPath(alias));
    } catch {
      // A bad legacy alias must not make an otherwise readable document disappear.
      // Address changes validate the complete original list before writing.
    }
  }
  return paths;
}

/** Parse exactly one changed document. Missing fields represent a visible repair row. */
export function readContentSummaryFacts(file: { path: string; text: string }): ContentSummaryFacts {
  const path = file.path;
  const kind = path.startsWith('content/articles/') ? 'article' : path.startsWith('content/pages/') ? 'page' : path.startsWith('content/threads/') ? 'thread' : path.startsWith('content/topics/') ? 'topic' : 'collection';
  try {
    const { metadata, body } = splitDocument(file.text);
    // Legacy link inputs were JSON-normalized (including TOML dates) before resolution.
    const link = JSON.parse(JSON.stringify({ path: metadata.path, slug: metadata.slug })) as Record<string, Json>;
    const cover = getValue(metadata, 'extra.cover') || getValue(metadata, 'extra.global_cover');
    const excerpt = kind === 'thread' && !isSection({ path }) ? documentLabel(body) : '';
    return { path, kind, fields: {
      ...(kind === 'article' && typeof cover === 'string' && cover ? { cover } : {}),
      title: metadata.title ? String(metadata.title) : undefined,
      threadTitle: excerpt.slice(0, 80),
      ...(excerpt.length > 80 && { threadTitleTruncated: true }),
      date: date(metadata.date), updated: date(metadata.updated),
      id: (kind === 'thread' || kind === 'topic') && !/\/_index(?:\.[^.]+)?\.md$/.test(path) ? String(getValue(metadata, 'extra.id') || '') : '',
      references: summaryReferences(getValue(metadata, 'extra.references')),
      ...(kind === 'page' && Array.isArray(metadata.aliases) && { aliases: stringValues(metadata.aliases).map(canonicalPath) }),
      ...(kind !== 'page' && Array.isArray(metadata.aliases) && { aliases: contentAliases(metadata.aliases) }),
      topics: stringValues(getValue(metadata, 'extra.topics')), draft: metadata.draft === true,
      ...(metadata.draft && getValue(metadata, 'extra.translation_ready') === true && { translationReady: true }),
      tags: stringValues(getValue(metadata, 'taxonomies.tags')), categories: stringValues(getValue(metadata, 'taxonomies.categories')),
      displayTags: stringValues(getValue(metadata, 'extra.tags')), layout: normalizeLayout(metadata.layout || metadata.template),
      link: { ...(typeof link.path === 'string' ? { path: link.path } : {}), ...(typeof link.slug === 'string' ? { slug: link.slug } : {}) },
      description: typeof metadata.description === 'string' ? metadata.description : '', render: metadata.render !== false,
      ...((getValue(metadata, 'extra.allow_crawling') === false || (kind !== 'thread' && !body.trim())) && { excludeMarkdown: true }),
      weight: typeof metadata.weight === 'number' ? metadata.weight : 0,
    } };
  } catch {
    return { path, kind };
  }
}

/**
 * Path updates preserve existing order/duplicates; null deletes. New paths append
 * in change order only: this does NOT reproduce repository enumeration order.
 * An index must invalidate/refetch on unseen paths unless its repository supplies
 * an ordering capability. Do not infer native recursive/group order via global sort.
 */
export function updateContentSummaryFacts(current: readonly ContentSummaryFacts[], changes: ReadonlyMap<string, ContentSummaryFacts | null>): ContentSummaryFacts[] {
  for (const [path, facts] of changes) if (facts && facts.path !== path) throw new Error('Summary fact path mismatch');
  const remaining = new Map(changes);
  const next: ContentSummaryFacts[] = [];
  for (const facts of current) {
    const replacement = changes.has(facts.path) ? changes.get(facts.path) : facts;
    if (replacement) next.push(replacement);
    remaining.delete(facts.path);
  }
  for (const facts of remaining.values()) if (facts) next.push(facts);
  return next;
}

/** Projection is repeatable; config/path errors are repair rows, not dropped documents. */
export function projectContentSummary(facts: ContentSummaryFacts, context: ContentSummaryContext): ArticleSummary {
  const { path, kind, fields } = facts;
  const { config, languages } = context;
  try {
    if (!fields) throw new Error('Invalid document');
    const localized = (kind === 'thread' || kind === 'topic') && !/\/_index(?:\.[^.]+)?\.md$/.test(path) ? (kind === 'topic' ? topicPath : threadPath)(path, languages) : undefined;
    const locale = contentSourceLocation(path, languages);
    const layout = normalizeLayout(fields.layout) || (kind === 'article' ? 'post'
      : kind === 'collection' ? 'collection-content' : kind);
    const rules = getValue(config, 'extra.robots') as Record<string, Json> | undefined;
    const selectable = kind === 'page' || kind === 'collection' || !!fields.date;
    const excludeMarkdown = selectable && (fields.excludeMarkdown || !supportsMarkdown(layout)
      || !allowsDocumentIndex(rules ?? {}, layout, kind));
    let excerpt = kind === 'thread' && localized ? fields.threadTitle : '';
    if (excerpt && fields.threadTitleTruncated) {
      const wholeWords = excerpt.replace(/\s+[a-z0-9’-]+$/i, '').trimEnd();
      excerpt = (wholeWords || excerpt).replace(/[\uD800-\uDBFF]$/, '') + '…';
    }
    return { path, title: fields.title ?? (excerpt || path.split('/').slice(-2).join('/')), date: fields.date,
      ...(fields.title && excerpt && fields.title !== excerpt && { threadExcerpt: excerpt }),
      lang: locale.sourceLanguage, translationKey: locale.translationKey,
      ...(localized ? { id: fields.id } : {}),
      ...(localized && getValue(config, 'extra.activity.enable') === false && { activityDisabled: true }),
      references: summaryReferences(fields.references),
      ...(fields.aliases?.length && { aliases: [...fields.aliases] }),
      updated: fields.updated, topics: [...fields.topics], draft: fields.draft, kind,
      ...(fields.translationReady && { translationReady: true }),
      tags: [...fields.tags], categories: [...fields.categories], displayTags: [...fields.displayTags], layout: fields.layout,
      ...(fields.cover ? { cover: fields.cover } : {}),
      ...(excludeMarkdown && { excludeMarkdown: true }),
      ...contentLink(path, fields.link, config), description: fields.description, render: fields.render, weight: fields.weight };
  } catch {
    let lang: string | undefined;
    try {
      lang = kind === 'thread' || kind === 'topic'
        ? (kind === 'topic' ? topicPath : threadPath)(path, languages).lang
        : contentSourceLocation(path, languages).sourceLanguage;
    } catch { /* Unknown or malformed paths remain visible for repair. */ }
    return { path, title: path, date: '', draft: false, kind, tags: [], categories: [], lang, error: 'TOML 格式需要检查' };
  }
}

/**
 * Pure cooperative projection. Each step matches a legacy list work unit (document,
 * sorted language group, final row). Feed facts lazily to include parsing in slices.
 * The caller supplies scheduling; this module performs no I/O or timer work.
 */
export function* contentSummarySteps(facts: Iterable<ContentSummaryFacts>, context: ContentSummaryContext): Generator<void, ArticleSummary[]> {
  const summaries: ArticleSummary[] = [];
  const articleSlugs = new Map<string, string>();
  const languageGroups = new Map<string, string[]>();
  const collectionSections: CollectionSections = new Map();
  const sectionDrafts = new Map<string, boolean>();
  const collectionLinks = new Map<ArticleSummary, { slug?: string; path?: string }>();
  for (const fact of facts) {
    const item = projectContentSummary(fact, context);
    summaries.push(item);
    if (isSection(item) && !item.error) sectionDrafts.set(item.path, item.draft);
    if (item.lang === context.languages.defaultLanguage && fact.fields?.link.slug) {
      const bundle = articleBundle(item.path);
      const slug = fact.fields.link.slug;
      if (bundle && item.publicPath === `/articles/${bundle.year}/${slug}/`) articleSlugs.set(item.path, slug);
    }
    if (item.path.startsWith('content/collections/') && fact.fields && !item.error) {
      collectionLinks.set(item, fact.fields.link);
      if (isSection(item)) collectionSections.set(item.path.slice('content/'.length), fact.fields.link);
    }
    if (item.translationKey && item.lang) {
      let group = languageGroups.get(item.translationKey);
      if (!group) languageGroups.set(item.translationKey, group = []);
      group.push(item.lang);
    }
    yield;
  }
  for (const group of languageGroups.values()) {
    group.sort();
    yield;
  }
  for (const item of summaries) {
    const slug = item.translationKey && articleSlugs.get(item.translationKey);
    if (slug && item.lang) {
      const bundle = articleBundle(item.path)!;
      item.publicPath = '/' + localizedArticlePath(bundle.year, slug, item.lang, context.languages.defaultLanguage) + '/';
      delete item.linkWarning;
    }
    // Prefer the localized section, including an explicit non-draft translation.
    // Inherited visibility must never change the author's own draft switch.
    if (!item.error) {
      const suffix = item.lang && item.lang !== context.languages.defaultLanguage ? '.' + item.lang : '';
      if (hasDraftParent(item.path, suffix, sectionDrafts)) item.parentDraft = true;
    }
    // Parent sections may appear after their children in a repository listing.
    const link = collectionLinks.get(item);
    if (link && collectionSections.size && link.path === undefined) {
      delete item.linkWarning;
      delete item.publicPath;
      Object.assign(item, contentLink(item.path, link, context.config, collectionSections));
    }
    // Keep independent arrays and duplicate languages, as in the previous API.
    item.availableLanguages = item.translationKey ? [...(languageGroups.get(item.translationKey) ?? [])] : [];
    yield;
  }
  return summaries;
}

/** Rebuild links and language siblings from retained facts, with no TOML parsing. */
export function projectContentSummaries(facts: Iterable<ContentSummaryFacts>, context: ContentSummaryContext): ArticleSummary[] {
  const steps = contentSummarySteps(facts, context);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}
