import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { StudioError } from '../server/errors.js';
import { ContentService } from '../server/content-service.js';
import { GitRepository, gitHttp } from '../server/git-repository.js';
import { applyThemeUpdate, checkThemeUpdate } from '../core/theme-update.js';

test('Git transport delivers open response streams and releases them on early exit', async t => {
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(Uint8Array.of(42)); },
    cancel() { cancelled = true; },
  });
  t.mock.method(globalThis, 'fetch', async (_url: string, options: RequestInit) => {
    assert.ok(options.body instanceof ReadableStream);
    assert.equal(await new Response(options.body).text(), 'upload');
    return new Response(stream);
  });

  async function* upload() { yield new TextEncoder().encode('upload'); }
  const url = 'https://git.test/repo.git';
  const response = await gitHttp(url).request({ url, method: 'POST', body: upload() });
  assert.ok(response.body);
  const first = await response.body.next();
  assert.deepEqual(first.value, Uint8Array.of(42));
  await response.body.return?.();
  assert.equal(cancelled, true);
});

test('HTTPS Git adapter clones, pushes only edited paths and rejects stale revisions via smart HTTP', async t => {
  const root = await mkdtemp(join(tmpdir(), 'studio-git-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const run = (args: string[], cwd = root) => execFileSync('git', args, { cwd, stdio: 'pipe' }).toString().trim();
  // The bare remote HEAD must match the seeded branch regardless of host defaults.
  run(['init', '--bare', '-b', 'main', 'repo.git']); run(['-C', 'repo.git', 'config', 'http.receivepack', 'true']);
  run(['init', '-b', 'main', 'seed']);
  await mkdir(join(root, 'seed/content/articles/first'), { recursive: true });
  await writeFile(join(root, 'seed/content/articles/first/index.md'), '+++\ntitle="First"\n+++\nHello\n');
  await writeFile(join(root, 'seed/config.toml'), 'title="Sample"\n');
  await mkdir(join(root, 'seed/public/img'), { recursive: true });
  const image = Buffer.from([0, 255, 128, 1, 254]);
  await writeFile(join(root, 'seed/public/img/git.png'), image);
  run(['add', '.'], join(root, 'seed')); run(['-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-m', 'initial'], join(root, 'seed'));
  run(['push', '../repo.git', 'main'], join(root, 'seed'));
  const executable = join(run(['--exec-path']), 'git-http-backend');
  let receivedAuth = false, cloneRequests = 0;
  const server = createServer(async (req, res) => {
    if (req.headers.authorization) receivedAuth = true;
    else { res.writeHead(401, { 'WWW-Authenticate': 'Basic realm=Git' }).end(); return; }
    const url = new URL(req.url!, 'http://localhost');
    if (url.pathname.endsWith('/git-upload-pack')) cloneRequests++;
    const child = spawn(executable, [], { env: { ...process.env, GIT_PROJECT_ROOT: root, GIT_HTTP_EXPORT_ALL: '1',
      PATH_INFO: url.pathname, REQUEST_METHOD: req.method, QUERY_STRING: url.search.slice(1), CONTENT_TYPE: req.headers['content-type'] || '', REMOTE_USER: 'tester', REMOTE_ADDR: '127.0.0.1' } });
    const parts: Buffer[] = [];
    child.stdout.on('data', chunk => parts.push(chunk)); child.stderr.resume(); req.pipe(child.stdin);
    child.on('close', () => {
      const data = Buffer.concat(parts), end = data.indexOf('\r\n\r\n');
      if (end < 0) { res.writeHead(500).end(); return; }
      for (const line of data.subarray(0, end).toString().split('\r\n')) { const colon = line.indexOf(':'); const key = line.slice(0, colon), value = line.slice(colon + 1).trim(); if (key === 'Status') res.statusCode = Number(value.split(' ')[0]); else res.setHeader(key, value); }
      res.end(data.subarray(end + 4));
    });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const port = (server.address() as { port: number }).port;
  const originalFetch = globalThis.fetch;
  // Transport substitution is confined to this test process. Production remains HTTPS-only.
  globalThis.fetch = (input, init) => {
    const url = new URL(String(input)); assert.equal(url.origin, 'https://git.test');
    return originalFetch(`http://127.0.0.1:${port}${url.pathname}${url.search}`, init);
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const options = { url: 'https://git.test/repo.git', branch: 'main', username: 'tester', token: 'test-token', name: 'Studio', email: 'studio@example.com' };
  const repo = new GitRepository(options);
  t.after(() => repo.clearMediaCache());
  const before = cloneRequests;
  assert.equal((await repo.listMedia()).items[0].path, 'public/img/git.png');
  const pictures = await Promise.all([repo.readMedia('public/img/git.png'), repo.readMedia('public/img/git.png')]);
  for (const picture of pictures) assert.deepEqual(Buffer.from(picture!.data), image);
  assert.equal(cloneRequests - before, 1, 'media list and thumbnails share a single Git checkout');
  await repo.listMedia(true); assert.equal(cloneRequests - before, 2, 'refresh fetches the remote again');
  const preview = await repo.mediaPreview('public/img/git.png');
  assert.ok(preview?.data);
  const unchanged = await repo.mediaPreview('public/img/git.png', preview.etag);
  assert.equal(unchanged?.data, null, 'a matching Git blob needs no response body');
  const readsBefore = cloneRequests;
  repo.clearReadCache();
  const [first, config, listing] = await Promise.all([
    repo.read('content/articles/first/index.md'), repo.read('config.toml'), repo.list(), repo.listMedia(),
  ]);
  assert.ok(first); assert.equal(config?.text, 'title="Sample"\n'); assert.equal(listing.length, 1);
  assert.equal(cloneRequests - readsBefore, 1, 'content, settings and media share one concurrent checkout');
  assert.equal((await repo.list()).length, 1);
  assert.deepEqual(await repo.listForSummary(), [{ path: first.path, text: first.text }]);
  const cold = new GitRepository(options);
  t.after(() => cold.clearReadCache());
  assert.equal((await cold.read(first.path))!.revision, first.revision, 'cold checkouts retain existing blob identity');
  const blob = run(['--git-dir=repo.git', 'rev-parse', `main:${first.path}`]);
  assert.ok(first.revision.includes(blob), 'revision reuses Git object identity');
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const beforeValidation = cloneRequests;
  t.mock.timers.tick(30_001);
  await Promise.all([repo.read(first.path), repo.listMedia()]);
  assert.equal(cloneRequests, beforeValidation, 'an unchanged branch needs only ref discovery');
  // External commits remain protected even while readers have a cached snapshot.
  const oldConfig = await repo.read('config.toml');
  await writeFile(join(root, 'seed/config.toml'), 'title="External"\n');
  run(['add', 'config.toml'], join(root, 'seed'));
  run(['-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-m', 'external change'], join(root, 'seed'));
  run(['push', '../repo.git', 'main'], join(root, 'seed'));
  t.mock.timers.tick(30_001);
  const afterUpdate = await cold.read('config.toml');
  assert.equal(afterUpdate?.text, 'title="External"\n', 'revalidation discovers external commits');
  assert.equal(cloneRequests, beforeValidation + 1);
  t.mock.timers.reset();
  await assert.rejects(() => repo.write(first.path, first.text, first.revision, async checkout => {
    assert.equal(checkout.mode, 'local');
    assert.equal((await checkout.read('config.toml'))!.text, 'title="External"\n');
    assert.equal((await checkout.read(first.path))!.revision, first.revision, 'fresh guard uses the same scoped blob strategy');
    throw new StudioError(409, 'guard blocked');
  }), /guard blocked/);
  await assert.rejects(() => repo.write('config.toml', 'title="Stale overwrite"\n', oldConfig!.revision), /已更新/);
  assert.equal((await repo.read('config.toml'))!.text, 'title="External"\n', 'conflict clears cached reads');
  await repo.write('config.toml', oldConfig!.text, (await repo.read('config.toml'))!.revision);
  const saved = await cold.write(first.path, first.text.replace('Hello', 'Updated'), first.revision);
  repo.clearReadCache();
  assert.equal((await repo.read(first.path))!.revision, saved.revision, 'save returns committed blob identity, not a temporary baseline');
  assert.equal((await cold.read(first.path))!.revision, saved.revision);
  assert.ok(saved.commit); assert.ok(receivedAuth);
  assert.match((await repo.read(first.path))!.text, /Updated/);
  assert.equal((await repo.read('config.toml'))!.text, 'title="Sample"\n');
  await assert.rejects(() => repo.write(first.path, 'obsolete', first.revision), /已更新/);
  const paths = run(['--git-dir=repo.git', 'diff-tree', '--no-commit-id', '--name-only', '-r', saved.commit!]);
  assert.equal(paths, first.path);
  const batch = await repo.writeBatch([
    { path: 'content/articles/first/index.en.md', text: '+++\ntitle="English"\n+++\n', expectedRevision: null },
    { path: 'content/articles/_index.en.md', text: '+++\ntitle="Articles"\n+++\n', expectedRevision: null },
  ]);
  assert.deepEqual(run(['--git-dir=repo.git', 'diff-tree', '--no-commit-id', '--name-only', '-r', batch.commit!]).split('\n'), ['content/articles/_index.en.md', 'content/articles/first/index.en.md']);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNwinr/HwAE+AKLJh4rzQAAAABJRU5ErkJggg==', 'base64');
  const uploaded = await repo.uploadMedia('public/uploads', '中文 图片.png', png);
  assert.ok(uploaded.commit);
  assert.deepEqual(execFileSync('git', ['--git-dir=repo.git', 'show', `main:${uploaded.item.path}`], { cwd: root }), png);
  assert.ok((await repo.listMedia()).items.some(item => item.path === uploaded.item.path), 'upload invalidates the existing cached checkout');
  assert.deepEqual(Buffer.from((await repo.readMedia(uploaded.item.path))!.data), png);
  const repeated = await repo.uploadMedia('public/uploads', '中文 图片.png', png);
  assert.notEqual(repeated.item.path, uploaded.item.path);
  assert.equal(run(['--git-dir=repo.git', '-c', 'core.quotePath=false', 'diff-tree', '--no-commit-id', '--name-only', '-r', repeated.commit!]), repeated.item.path);
  assert.equal((await repo.read('config.toml'))!.text, 'title="Sample"\n');
  const content = new ContentService(repo);
  const topicPath = 'content/topics/remote/index.md';
  await content.saveDocument(topicPath, { title: 'Remote topic' }, '', null);
  const topic = await content.document(topicPath);
  // Another editor adds a dependency after this client has cached the topic snapshot.
  run(['pull', '--ff-only', '../repo.git', 'main'], join(root, 'seed'));
  const associatedPath = 'content/articles/remote-link/index.md';
  await mkdir(join(root, 'seed/content/articles/remote-link'), { recursive: true });
  await writeFile(join(root, 'seed', associatedPath), '+++\ntitle="Remote association"\nextra.topics=["remote"]\n+++\n');
  run(['add', associatedPath], join(root, 'seed'));
  run(['-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-m', 'add remote association'], join(root, 'seed'));
  run(['push', '../repo.git', 'main'], join(root, 'seed'));
  await assert.rejects(() => content.removeDocument(topicPath, topic.revision), /仍被内容关联/);
  assert.ok(await repo.read(topicPath), 'fresh Git write guard protects the externally added dependency');
  run(['--git-dir=repo.git', 'update-ref', 'refs/heads/other', 'refs/heads/main']);
  const otherBranch = new GitRepository({ ...options, branch: 'other' });
  t.after(() => otherBranch.clearReadCache());
  const mainFile = (await repo.read(first.path))!, otherFile = (await otherBranch.read(first.path))!;
  assert.equal(mainFile.text, otherFile.text);
  assert.notEqual(mainFile.revision, otherFile.revision, 'identical blobs on distinct branches have distinct scopes');
  await assert.rejects(otherBranch.write(first.path, 'wrong branch token', mainFile.revision), /已更新/);

  const configBeforePin = (await otherBranch.read('config.toml'))!;
  await otherBranch.write('config.toml', configBeforePin.text + '[extra.theme]\npinned=true\nversion="1.0.0"\n', configBeforePin.revision);
  const registry: typeof fetch = async () => Response.json({ latest: '1.2.3' });
  const check = await checkThemeUpdate(otherBranch, registry);
  assert.equal(check.destination, 'remote');
  const update = await applyThemeUpdate(otherBranch, registry, new Date(), check);
  assert.ok(update.commit);
  assert.equal(run(['--git-dir=repo.git', 'rev-parse', 'other']), update.commit);
  assert.equal(run(['--git-dir=repo.git', 'diff-tree', '--no-commit-id', '--name-only', '-r', update.commit]), 'config.toml');
  assert.match(run(['--git-dir=repo.git', 'show', 'other:config.toml']), /version="1.2.3"/);
});
