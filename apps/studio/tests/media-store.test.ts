import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MediaItem, MediaListing } from '../shared/media';

Object.defineProperty(globalThis, 'document', { configurable: true, value: { documentElement: { lang: '' }, title: '' } });
const { session, setApiTransport } = await import('../src/api');
const { uploadMedia, hasLoadedMediaListing, loadMedia, mediaListing, setMediaPreviewLoader } = await import('../src/media-store');

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
const image = (name: string): MediaItem => ({ path: 'public/uploads/' + name, name, directory: 'public/uploads', size: 12, mime: 'image/png' });

test('an older media scan cannot hide a completed cover upload or preserve it across a later refresh', async t => {
  t.after(() => setApiTransport());
  const cover = image('cover.png'), other = image('existing.png');
  const started = deferred<void>(), scan = deferred<Response>();
  let reads = 0;
  setApiTransport(async (path, init) => {
    if (path === '/media/upload?directory=public%2Fuploads&filename=cover.png' && init.method === 'POST') {
      return Response.json({ item: cover });
    }
    assert.ok(path === '/media' || path === '/media?refresh=1');
    if (++reads === 1) { started.resolve(); return scan.promise; }
    return Response.json({ items: [other], truncated: false });
  });
  const listing = loadMedia();
  await started.promise;
  assert.deepEqual(await uploadMedia(cover.directory, cover.name, new Blob(['fixture'])), cover);
  assert.equal(hasLoadedMediaListing(), false);
  scan.resolve(Response.json({ items: [other], truncated: true, maxFileSize: 100 }));
  await listing;
  assert.deepEqual(mediaListing.value, { items: [cover, other], truncated: true, maxFileSize: 100 });
  assert.equal(reads, 1);
  await loadMedia(true);
  assert.deepEqual(mediaListing.value.items, [other]);
});

test('a preview preserves newer uploads and a workspace change drops pending media', async t => {
  t.after(() => { setApiTransport(); setMediaPreviewLoader(); });
  const uploaded = image('cover.png'), cached = image('existing.png');
  const preview = deferred<MediaListing>(), started = deferred<void>(), scan = deferred<Response>();
  setMediaPreviewLoader(() => preview.promise);
  setApiTransport(async (_path, init) => {
    if (init.method === 'POST') return Response.json({ item: uploaded });
    started.resolve();
    return scan.promise;
  });
  const old = loadMedia();
  await Promise.resolve();
  await uploadMedia(uploaded.directory, uploaded.name, new Blob(['fixture']));
  preview.resolve({ items: [cached, { ...uploaded, size: 0 }], truncated: false });
  await started.promise;
  assert.deepEqual(mediaListing.value.items, [uploaded, cached]);
  assert.equal(hasLoadedMediaListing(), false);

  setApiTransport(async () => Response.json({ items: [], truncated: false }));
  scan.resolve(Response.json({ items: [cached], truncated: false }));
  await old;
  await loadMedia(true);
  assert.deepEqual(mediaListing.value.items, []);
});

test('a completed upload cannot add a previous session’s file after the same account returns', async t => {
  t.after(() => { session.value = null; setApiTransport(); });
  const result = deferred<Response>(), uploaded = image('private.png');
  const login = (id: string) => ({ identity: { id, name: id, method: 'password' as const }, csrf: 'test', expires: 123 });
  session.value = login('owner');
  let writes = 0;
  setApiTransport(async () => { writes++; return result.promise; });
  const pending = uploadMedia(uploaded.directory, uploaded.name, new Blob(['fixture']));
  session.value = login('other');
  session.value = login('owner');
  result.resolve(Response.json({ item: uploaded }));
  await assert.rejects(pending, { status: 409 });
  assert.equal(writes, 1);
  assert.deepEqual(mediaListing.value.items, []);
});
