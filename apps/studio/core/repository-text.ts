import type { Repository } from '../shared/repository.js';
import type { FileSnapshot } from '../shared/types.js';
import { documentLabel } from '../shared/library.js';
import { splitDocument } from './document-frontmatter.js';

// Keep the path for documents with the same title, including translations.
export function referenceSource(file: Pick<FileSnapshot, 'path' | 'text'>) {
  const { metadata, body } = splitDocument(file.text);
  const title = typeof metadata.title === 'string' ? metadata.title.trim() : '';
  const label = documentLabel(body, title);
  return label ? `${label} (${file.path})` : file.path;
}

// Always scan fresh text, including inside write guards; never reuse library summaries.
// Only repositories without the optional capability fall back to revision-bearing lists.
export function listRepositoryText(repository: Repository): Promise<Pick<FileSnapshot, 'path' | 'text'>[]> {
  return repository.listForSummary ? repository.listForSummary() : repository.list();
}
