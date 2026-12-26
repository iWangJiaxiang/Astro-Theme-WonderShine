import { getStore } from '@edgeone/pages-blob';

let store;

export async function read(key) {
  store ??= getStore('wondershine-blog');
  if (key === 'current') return store.get(key, { consistency: 'strong' });
  const type = key.startsWith('files/') ? 'stream' : 'text';
  const value = await store.get(key, { type });
  // A just-published object may not be visible on a nearby cache yet.
  if (value === null) return store.get(key, { type, consistency: 'strong' });
  return value;
}
