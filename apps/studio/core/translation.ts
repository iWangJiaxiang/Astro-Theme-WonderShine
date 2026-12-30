import { parse } from 'smol-toml';
import { translateFields, translateTermNames, type Translatable } from './translation-provider.js';
import type { Json } from '../shared/types.js';
import { articleBundle, isArticlePath } from '../shared/library.js';
import { articleRoutes } from './article-path.js';
import {
  checkTranslationJob,
  subscriptionPagePath,
  translationLocation,
  type TranslationJob,
  type TranslationRequest,
  type TranslationResult,
  type TranslationSettings,
} from '../shared/translation.js';
import { type Repository, validatePath } from '../shared/repository.js';
import { getValue, splitDocument, removeTomlFields, updateDocument } from './content.js';
import { threadWriteGuard, threadRouteChanges } from './threads.js';
import { taxonomyNames, validateThreadTaxonomies } from './thread-taxonomies.js';
import { validateContentRelations } from './content-relations.js';
import { StudioError } from './errors.js';
import { prepareDocumentTerms, translationTerms } from './taxonomy-terms.js';
import { translationDependencies } from './translation-dependencies.js';
import { contentLanguages, localeSectionWrites } from './content-locales.js';

export class TranslationService {
  private active = false;
  constructor(private repository: Repository, private settings?: TranslationSettings, private fetcher: typeof fetch = fetch) {}
  async create(input: TranslationJob, signal?: AbortSignal): Promise<TranslationResult> {
    if (!this.settings) throw new StudioError(503, '尚未配置 AI 翻译服务，请联系管理员');
    if (this.active) throw new StudioError(429, '正在生成另一份译文，请稍后重试');
    this.active = true;
    try {
      return await this.createDraft(input, true, signal);
    } finally {
      this.active = false;
    }
  }

  async createManual(input: TranslationRequest): Promise<TranslationResult> {
    return this.createDraft(input, false);
  }

  async createFromClient(input: TranslationJob, fields: Translatable | string[], signal?: AbortSignal) {
    if (input?.terms && Array.isArray(fields)) {
      return this.createDraft(input, true, signal, { names: fields });
    }
    if (input?.terms || !fields || Array.isArray(fields) ||
        typeof fields.title !== 'string' || typeof fields.description !== 'string' || typeof fields.body !== 'string') {
      throw new StudioError(400, '翻译服务返回格式不正确，请重试');
    }
    const { title, description, body } = fields;
    return this.createDraft(input, true, signal, { document: { title, description, body } });
  }

  async dependencies(input: TranslationRequest) {
    const { plan } = await this.prepare(input, true);
    return plan!.dependencies;
  }

  private async prepare(input: TranslationRequest, ai: boolean) {
    if (!input || typeof input.path !== 'string' || typeof input.language !== 'string' || typeof input.revision !== 'string' || !input.revision) throw new StudioError(400, '请先保存原文并选择目标语言');
    validatePath(input.path);
    const configFile = await this.repository.read('config.toml');
    const config = configFile ? parse(configFile.text) : {};
    const languages = contentLanguages(config);
    let target: ReturnType<typeof translationLocation>;
    try { target = translationLocation(input.path, input.language, languages); } catch (e) { throw new StudioError(400, (e as Error).message); }
    if (target.sourceLanguage === input.language) throw new StudioError(400, '请选择不同的目标语言');
    validatePath(target.path);
    if (await this.repository.read(target.path)) throw new StudioError(409, '译文已存在，请打开已有版本编辑');
    const source = await this.repository.read(input.path);
    if (!source || source.revision !== input.revision) throw new StudioError(409, '原文已更新，请重新加载后翻译');
    const sections = await localeSectionWrites(this.repository, target.path);
    const names = taxonomyNames(config, input.language);
    const plan = ai ? await translationDependencies(this.repository, source, input.language, languages, names, sections) : undefined;
    async function guard(repository: Repository) {
      if ((await repository.read(input.path))?.revision !== input.revision) throw new StudioError(409, '原文已更新，请重新加载后翻译');
      const latestConfig = await repository.read('config.toml');
      if ((latestConfig?.revision ?? null) !== (configFile?.revision ?? null)) throw new StudioError(409, '站点语言配置已更新，请重新加载后翻译');
      if (plan) await plan.guard(repository);
      else await sections.guard(repository);
    }
    return { config, languages, target, source, names, sections, plan, guard };
  }

  private async createDraft(
    input: TranslationJob,
    ai: boolean,
    signal?: AbortSignal,
    client?: { document?: Translatable; names?: string[] },
  ): Promise<TranslationResult> {
    const { config, languages, target, source, names, sections, plan, guard } = await this.prepare(input, ai);
    signal?.throwIfAborted();
    if (plan) {
      checkTranslationJob(input, plan.dependencies);
      if (input.terms) {
        const translated = client?.names ?? await translateTermNames(
          plan.dependencies.terms, input.language, this.settings!, this.fetcher, signal,
        );
        signal?.throwIfAborted();
        const index = plan.translatedIndex(translated);
        const saved = await this.repository.writeBatch([index], async repository => {
          signal?.throwIfAborted();
          await guard(repository);
          if (await repository.read(target.path)) throw new StudioError(409, '译文已存在，请打开已有版本编辑');
          signal?.throwIfAborted();
        });
        return { path: index.path, revision: saved.revision };
      }
    }
    const doc = splitDocument(source.text);
    const metadata = doc.metadata;
    const fields = { title: String(metadata.title || ''), description: String(metadata.description || ''), body: doc.body };
    let translated = { ...fields };
    if (ai) {
      translated = client?.document ?? await translateFields(fields, target.sourceLanguage, input.language, this.settings!, this.fetcher, signal);
      for (const key of ['title', 'description', 'body'] as const) {
        if (!fields[key].trim()) {
          translated[key] = fields[key];
        } else if (!translated[key].trim()) {
          throw new StudioError(502, '翻译服务返回了不完整结果，请重试');
        }
      }
    }
    const removedTaxonomies = Object.keys(metadata.taxonomies || {}).filter(name => !names.has(name)).map(name => ['taxonomies', name]);
    const bundle = articleBundle(target.path, metadata.path);
    const header = removeTomlFields(doc.header, [
      'path', 'aliases', 'updated', 'extra.translation_ready', 'extra.translation_source_hash', 'extra.thread_root', 'extra.reply_to',
      ...(bundle ? ['slug'] : []),
      ...(input.path.startsWith('content/threads/') ? ['extra.comment_path'] : []),
      ...removedTaxonomies,
    ]);
    const changes: Record<string, Json> = { title: translated.title, description: translated.description, draft: true };
    if (ai) Object.assign(changes, { 'extra.ai_translation': true, 'extra.translation_ready': true, 'extra.translation_reviewed': false, 'extra.translation_source': input.path });
    else if (getValue(metadata, 'extra.ai_translation') === true || getValue(metadata, 'extra.translation_source')) Object.assign(changes, { 'extra.translation_reviewed': false, 'extra.translation_source': input.path });
    let routes: Awaited<ReturnType<typeof articleRoutes>> | undefined;
    if (isArticlePath(target.path)) {
      changes.date = new Date().toISOString();
      if (bundle) {
        routes = await articleRoutes(this.repository, target.path, undefined, languages);
        changes.path = routes.path;
        if (routes.slug) changes.slug = routes.slug;
      } else if (metadata.path) {
        const original = await this.repository.read(target.translationKey);
        const originalPath = original && splitDocument(original.text).metadata.path;
        const route = String(originalPath || metadata.path).replace(/^\/+|\/+$/g, '');
        const prefix = target.sourceLanguage + '/';
        const base = !originalPath && route.startsWith(prefix) ? route.slice(prefix.length) : route;
        if (input.language !== languages.defaultLanguage) changes.path = input.language + '/' + base;
        else if (base !== route) changes.path = base;
      }
    }
    const subscriptionPage = target.path.startsWith('content/pages/') && metadata.layout === 'subscribe';
    if (subscriptionPage && typeof metadata.path === 'string' && metadata.path) {
      changes.path = subscriptionPagePath(metadata.path, input.language, languages.defaultLanguage, target.sourceLanguage);
    }
    if (input.path.startsWith('content/topics/')) changes.updated = new Date().toISOString();
    if (target.path.startsWith('content/threads/') && !/\/_index(?:\.[A-Za-z0-9-]+)?\.md$/.test(target.path)) {
      Object.assign(changes, threadRouteChanges(target.path, undefined, {}, languages));
    }
    const text = updateDocument(`+++\n${header}\n+++\n`, changes, translated.body);
    const documents = [{ path: target.path, text, expectedRevision: null }, ...sections.entries];
    // Manual drafts retain stable term IDs, as they retain the original text.
    // Only missing labels are copied. Existing localized names take priority.
    const copied = ai ? undefined : await translationTerms(this.repository, [
      { path: input.path, metadata, language: target.sourceLanguage },
      ...sections.sources,
    ], input.language, names);
    const terms = copied?.terms.length
      ? { entries: [copied.translatedIndex(copied.terms.map(term => term.name))], guard: copied.guard }
      : await prepareDocumentTerms(this.repository, documents);
    signal?.throwIfAborted();
    const saved = await this.repository.writeBatch([...documents, ...(routes?.entries ?? []), ...terms.entries], async repository => {
      signal?.throwIfAborted();
      await terms.guard?.(repository);
      await guard(repository);
      await routes?.guard(repository);
      if (target.path.startsWith('content/threads/') && !/\/_index(?:\.[A-Za-z0-9-]+)?\.md$/.test(target.path)) {
        await threadWriteGuard(target.path, text)(repository);
        validateThreadTaxonomies(target.path, text, config);
      }
      await validateContentRelations(repository, target.path, text);
      signal?.throwIfAborted();
    });
    return { path: target.path, revision: saved.revision };
  }
}
