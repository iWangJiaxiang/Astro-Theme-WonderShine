import { saveContext } from './save-preferences';
import { session } from './api';
import { storedMediaPath } from '../shared/media';
import { saveMediaValues } from '../core/save-media';

// Server-side validation cannot see drafts that never left this browser.
export function privateReferences(target: string): string[] {
  const identity = session.value?.identity;
  if (!identity) throw new Error('请先登录');
  const owner = identity.method + ':' + identity.id;
  const threadOwner = saveContext.value.threadOwner;
  const prefixes = [owner, threadOwner].map((key) => 'studio-draft:' + key + ':');
  const found = new Set<string>();
  function inspect(path: string, body: string, values: unknown) {
    const urls = [
      ...saveMediaValues(path, body || ''),
      ...saveMediaValues('fields.json', JSON.stringify(values ?? {})),
    ];
    if (
      urls.some(
        (value) =>
          storedMediaPath(value, 'document', path) === target ||
          storedMediaPath(value, 'equipment') === target ||
          value === target,
      )
    )
      found.add(path);
  }
  for (const key of Object.keys(localStorage)) {
    const prefix = prefixes.find((prefix) => key.startsWith(prefix));
    if (!prefix) continue;
    const draft = JSON.parse(localStorage.getItem(key) || 'null');
    if (draft) inspect(key.slice(prefix.length), draft.body, draft.values);
  }
  const pending = JSON.parse(
    localStorage.getItem('studio-thread-session:' + threadOwner + ':unsaved') || '[]',
  );
  for (const draft of pending) inspect(draft.path, draft.initialBody, draft.initial);
  return [...found];
}
