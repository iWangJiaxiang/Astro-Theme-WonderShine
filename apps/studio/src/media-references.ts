import { saveContext } from './save-preferences';
import { session } from './api';
import { MediaReferences } from '../core/media-references';

// Server-side validation cannot see drafts that never left this browser.
export function draftMediaReferences() {
  const identity = session.value?.identity;
  if (!identity) throw new Error('请先登录');
  const owner = identity.method + ':' + identity.id;
  const threadOwner = saveContext.value.threadOwner;
  const prefixes = [owner, threadOwner].map((key) => 'studio-draft:' + key + ':');
  const references = new MediaReferences();
  for (const key of Object.keys(localStorage)) {
    const prefix = prefixes.find((prefix) => key.startsWith(prefix));
    if (!prefix) continue;
    const draft = JSON.parse(localStorage.getItem(key) || 'null');
    if (draft) references.add(key.slice(prefix.length), draft.body || '', draft.values);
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
