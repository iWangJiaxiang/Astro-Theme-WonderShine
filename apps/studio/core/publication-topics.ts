import { parse } from 'smol-toml';
import { publicationDue } from '../../../packages/theme/src/lib/date-display.js';
import type { PublicationTopic } from '../shared/publication.js';
import type { Repository, RepositoryWrite } from '../shared/repository.js';
import { translationLocation } from '../shared/translation.js';
import { splitDocument, updateDocument } from './content.js';
import { topicIds } from './content-relations.js';
import { StudioError } from './errors.js';
import { threadLanguages } from './threads.js';
import { validateTopic } from './topics.js';

// Resolve every path from the document's language and associations. A client can
// confirm versions, but cannot add arbitrary files to the publication.
export async function publicationTopics(repository: Repository, path: string, ids: string[]) {
  const config = parse((await repository.read('config.toml'))?.text ?? '');
  const languages = threadLanguages(config);
  const language = translationLocation(path, languages.defaultLanguage, languages).sourceLanguage;
  const zone = typeof config.timezone === 'string' ? config.timezone : undefined;
  const topics: PublicationTopic[] = [];
  const entries: RepositoryWrite[] = [];
  const pending = new Set(ids);
  for (const id of pending) {
    const target = translationLocation('content/topics/' + id + '/index.md', language, languages).path;
    if (target === path) continue;
    const file = await repository.read(target);
    if (!file) {
      topics.push({ id, title: id, path: target, language, blocked: 'missing' });
      continue;
    }
    validateTopic(file, languages);
    const { metadata, body } = splitDocument(file.text);
    const topic = { id, title: String(metadata.title), path: target, language, revision: file.revision };
    if (metadata.render === false || !publicationDue(String(metadata.date), Date.now(), zone)) {
      topics.push({ ...topic, blocked: 'hidden' });
      continue;
    }
    if (!metadata.draft) continue;
    topics.push(topic);
    entries.push({
      path: target,
      expectedRevision: file.revision,
      text: updateDocument(file.text, { draft: false }, body),
    });
    for (const nested of topicIds(target, metadata)) pending.add(nested);
  }
  return { topics, entries };
}

export async function confirmedTopicWrites(repository: Repository, path: string, metadata: unknown, confirmed: unknown) {
  const ids = topicIds(path, metadata);
  const { topics, entries } = await publicationTopics(repository, path, ids);
  if (!Array.isArray(confirmed) || confirmed.length !== topics.length ||
      topics.some((topic, index) => topic.blocked || confirmed[index]?.path !== topic.path ||
        confirmed[index]?.revision !== topic.revision)) {
    throw new StudioError(409, '关联话题已变化，请重新确认发布范围。');
  }
  return entries;
}
