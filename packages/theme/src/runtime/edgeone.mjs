import { getStore } from '@edgeone/pages-blob';

let store;

export function read(key) {
  store ??= getStore('wondershine-blog');
  if (key === 'current') return store.get(key, { consistency: 'strong' });
  if (key.startsWith('files/')) return store.get(key, { type: 'stream' });
  return store.get(key);
}
