import { documentOwner, saveContext } from './save-preferences';
import { articleFilePath, newArticleDirectory } from './content-model';
import { session } from './api';
import { MediaReferences } from '../core/media-references';

// Server-side validation cannot see drafts that never left this browser.
export function draftMediaReferences() {
  const identity = session.value?.identity;
  if (!identity) throw new Error('请先登录');
  const owner = documentOwner(identity);
  const threadOwner = saveContext.value.threadOwner;
  const legacyOwner = identity.method + ':' + identity.id;
  const prefixes = [owner, threadOwner, legacyOwner].map((key) => 'studio-draft:' + key + ':');
  const references = new MediaReferences();
  for (const key of Object.keys(localStorage)) {
    const prefix = prefixes.find((prefix) => key.startsWith(prefix));
    if (!prefix) continue;
    const draft = JSON.parse(localStorage.getItem(key) || 'null');
    if (!draft) continue;
    // New articles share a temporary editor key. Their relative images already
    // live in the real article directory, even before the first Markdown save.
    let path = key.slice(prefix.length);
    if (path.startsWith(newArticleDirectory)) {
      const filename = path.split('/').at(-1)!;
      if (typeof draft.documentPath === 'string' && draft.documentPath.startsWith('content/')) {
        path = draft.documentPath;
      } else if (draft.articleCollection && draft.values?.slug) {
        path = `content/collections/${draft.articleCollection}/${draft.values.slug}/${filename}`;
      } else if (typeof draft.values?.title === 'string') {
        path = articleFilePath(draft.values.title, filename) || path;
      }
    }
    references.add(path, draft.body || '', draft.values);
  }
  const pending = JSON.parse(
    localStorage.getItem('studio-thread-session:' + threadOwner + ':unsaved') || '[]',
  );
  for (const draft of pending) references.add(draft.path, draft.initialBody || '', draft.initial);
  return references;
}

export function privateReferences(target: string): string[] {
  return [...new Set(draftMediaReferences().referencesTo(target))];
}
