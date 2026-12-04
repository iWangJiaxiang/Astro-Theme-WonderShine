import type { Repository } from '../shared/repository.js';
import { translationLocation } from '../shared/translation.js';
import type { ContentLanguages, FileSnapshot } from '../shared/types.js';

// Always scan fresh text, including inside write guards; never reuse library summaries.
// Only repositories without the optional capability fall back to revision-bearing lists.
export function listRepositoryText(repository: Repository): Promise<Pick<FileSnapshot, 'path' | 'text'>[]> {
  return repository.listForSummary ? repository.listForSummary() : repository.list();
}

export async function readTranslationSiblings(repository: Repository, path: string, languages: ContentLanguages) {
  const paths = new Set(languages.languages.map(language => translationLocation(path, language, languages).path));
  paths.delete(path);
  return (await listRepositoryText(repository)).filter(file => paths.has(file.path));
}
