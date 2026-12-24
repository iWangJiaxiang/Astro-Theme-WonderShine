import type { Repository } from '../shared/repository.js';
import type { ContentLanguages, FileSnapshot } from '../shared/types.js';
import { translationLocation, type TranslationDependencies } from '../shared/translation.js';
import { splitDocument } from './content.js';
import { localeSectionWrites } from './content-locales.js';
import { isTopic, topicIds } from './content-relations.js';
import { StudioError } from './errors.js';
import { translationTerms } from './taxonomy-terms.js';
import { validateTopic } from './topics.js';

export async function translationDependencies(
  repository: Repository,
  source: FileSnapshot,
  language: string,
  languages: ContentLanguages,
  configured: Set<string>,
  sections: Awaited<ReturnType<typeof localeSectionWrites>>,
) {
  const topics: TranslationDependencies['topics'] = [];
  const documents: { path: string; metadata: unknown; language: string }[] = [];
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const existingTopics = new Set<string>();
  const sectionGuards = [sections.guard];
  const sourceLanguage = translationLocation(source.path, language, languages).sourceLanguage;

  // Visit dependencies first so that each topic can use the ordinary draft creation flow.
  async function collect(path: string, metadata: unknown, locale: string) {
    documents.push({ path, metadata, language: locale });
    for (const id of topicIds(path, metadata)) {
      if (visiting.has(id)) {
        throw new StudioError(400, '话题 {id} 存在循环关联，请先检查话题关联', { id });
      }
      if (visited.has(id)) continue;
      visited.add(id);
      const base = 'content/topics/' + id + '/index.md';
      const target = translationLocation(base, language, languages).path;
      const existing = await repository.read(target);
      if (existing) {
        validateTopic(existing, languages);
        existingTopics.add(target);
        continue;
      }

      // A logical topic may only exist in a third language.
      let original: FileSnapshot | null = null;
      for (const candidate of new Set([locale, ...languages.languages])) {
        if (candidate === language) continue;
        original = await repository.read(translationLocation(base, candidate, languages).path);
        if (original) break;
      }
      if (!original) {
        throw new StudioError(400, '内容 {path} 的关联话题 {id} 不存在', { path, id });
      }
      const { lang } = validateTopic(original, languages);
      const topic = splitDocument(original.text);
      visiting.add(id);
      await collect(original.path, topic.metadata, lang);
      visiting.delete(id);
      topics.push({
        id, name: String(topic.metadata.title),
        path: original.path, revision: original.revision, language,
      });
    }
  }

  if (isTopic(source.path)) visiting.add(validateTopic(source, languages).id);
  await collect(source.path, splitDocument(source.text).metadata, sourceLanguage);
  for (const section of sections.sources) {
    await collect(section.path, section.metadata, section.language);
  }

  // All topic translations share one set of ancestor sections.
  if (topics.length && !source.path.startsWith('content/topics/')) {
    const target = translationLocation(topics[0].path, language, languages);
    const ancestors = await localeSectionWrites(repository, target.path);
    sectionGuards.push(ancestors.guard);
    for (const section of ancestors.sources) {
      if (sections.sources.some(parent => parent.path === section.path)) continue;
      await collect(section.path, section.metadata, section.language);
    }
  }

  const index = await translationTerms(repository, documents, language, configured);
  const dependencies = { terms: index.terms, topics };

  async function guard(current: Repository) {
    await index.guard(current);
    for (const check of sectionGuards) await check(current);
    for (const path of existingTopics) {
      if (!await current.read(path)) throw new StudioError(409, '关联项已变化，请重新检查后翻译');
    }
    for (const topic of topics) {
      if ((await current.read(topic.path))?.revision !== topic.revision) {
        throw new StudioError(409, '关联项已变化，请重新检查后翻译');
      }
    }
  }
  return { dependencies, translatedIndex: index.translatedIndex, guard };
}
