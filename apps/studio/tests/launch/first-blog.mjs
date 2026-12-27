import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import * as files from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { ContentService } from '../../core/content-service.ts';
import { connectOrigin, inspectLocalRepository } from '../../platform/local-workspace.ts';
import { privateJpeg } from '../../src/photo-privacy.ts';
import { reviewLaunch } from '../../core/launch-review.ts';
import { initializeSite } from '../../platform/initialize-site.ts';
import { LocalRepository } from '../../server/repository.ts';
import { initializeLocalSite, siteNeedsSetup } from '../../server/site-setup.ts';
import { readStarterFiles } from '../../server/starter-files.ts';

const setup = {
  title: 'Reading Garden', author: 'Lin', description: '', address: '',
  language: 'zh-CN', timezone: 'Asia/Shanghai', navigation: 'all',
};

async function folder(t) {
  const parent = await files.mkdtemp(join(tmpdir(), 'studio-launch-'));
  t.after(() => files.rm(parent, { recursive: true, force: true }));
  const root = join(parent, '第一篇文章 New blog');
  await files.mkdir(root);
  return root;
}

test('concurrent, interrupted and mistaken setup never replace files or silently resume', async t => {
  const root = await folder(t);
  const attempts = await Promise.allSettled([initializeLocalSite(root, setup), initializeLocalSite(root, setup)]);
  assert.equal(attempts.filter(attempt => attempt.status === 'fulfilled').length, 1);
  assert.equal((await inspectLocalRepository(files, root)).branch, 'main');
  const address = 'https://github.com/fixture/blog.git';
  await assert.rejects(connectOrigin(files, root, 'https://user:password@github.com/fixture/blog.git'));
  await connectOrigin(files, root, address);
  await assert.rejects(connectOrigin(files, root, 'https://github.com/fixture/other.git'));
  assert.equal((await inspectLocalRepository(files, root)).url, address);
  await connectOrigin(files, root);
  const hidden = await folder(t);
  await files.writeFile(join(hidden, '.env'), 'keep');
  await assert.rejects(initializeLocalSite(hidden, setup));
  assert.equal(await files.readFile(join(hidden, '.env'), 'utf8'), 'keep');
  const link = root + '-link';
  await files.symlink(hidden, link);
  await assert.rejects(initializeLocalSite(link, setup), /符号链接/);
  const interrupted = await folder(t);
  const disk = { ...files, async writeFile(path, ...args) {
    if (path.endsWith('/.git/index')) throw new Error('disk full');
    await files.writeFile(path, ...args);
  } };
  await assert.rejects(initializeSite(disk, interrupted, readStarterFiles(), setup));
  await assert.rejects(siteNeedsSetup(interrupted), /未完成/);
  await assert.rejects(inspectLocalRepository(files, interrupted), /未完成/);
  await assert.rejects(initializeLocalSite(interrupted, setup));
});

test('local JPEG upload strips GPS metadata without changing orientation or pixels', async () => {
  const sharp = (await import('sharp')).default;
  const original = await sharp({ create: { width: 8, height: 4, channels: 3, background: 'red' } })
    .withMetadata({ orientation: 6, exif: { IFD0: { Artist: 'PrivateArtist' }, IFD3: { GPSLatitudeRef: 'N' } } })
    .jpeg().toBuffer();
  const cleaned = await privateJpeg(new File([original], 'photo.jpg'));
  const bytes = Buffer.from(await cleaned.arrayBuffer());
  assert.ok(original.includes('PrivateArtist'));
  assert.ok(!bytes.includes('PrivateArtist'));
  const metadata = await sharp(bytes).metadata();
  assert.equal(metadata.orientation, 6);
  assert.equal(metadata.exif.length, 32);
  assert.deepEqual(await sharp(original).raw().toBuffer(), await sharp(bytes).raw().toBuffer());
});

test('standalone npm stable build from an empty blog to two articles', async t => {
  const root = await folder(t);
  const read = file => files.readFile(join(root, file), 'utf8');
  const run = (command, ...args) => execFileSync(command, args, { cwd: root, encoding: 'utf8', stdio: 'inherit' });
  await initializeLocalSite(root, setup);
  assert.equal(execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }), '');
  run('npm', 'run', 'theme:install');
  const manifest = JSON.parse(await read('package.json'));
  assert.match(manifest.dependencies['@wondershine/theme'], /^\d+\.\d+\.\d+$/);
  await read('package-lock.json');
  run('npm', 'ci');
  assert.throws(() => run('npm', 'run', 'prebuild'), { status: 1 });
  const repository = new LocalRepository(root);
  const content = new ContentService(repository);
  const before = await reviewLaunch(repository, await content.list());
  assert.equal(before.address, '');
  assert.equal(before.dependencies, 'locked');
  assert.equal(before.unchecked, 0);
  const site = await content.settings('site');
  const address = 'https://studio-launch-ci.pages.dev';
  await content.saveSettings('site', { base_url: address }, site.revision);
  run('npm', 'run', 'build');
  const home = await read('dist/index.html');
  for (const route of ['articles', 'collections', 'topics', 'threads', 'timeline', 'about']) {
    assert.ok(home.includes('/' + route + '/'), 'Missing navigation for ' + route);
    await read('dist/' + route + '/index.html');
  }
  const draft = 'content/articles/private/index.md';
  await content.saveDocument(draft, { title: 'DraftOnly', draft: true }, 'PrivateNote', null);
  run('npm', 'run', 'build');
  assert.doesNotMatch(await read('dist/index.html'), /DraftOnly|PrivateNote/);
  const future = { title: 'FutureOnly', draft: false, date: '2999-01-01' };
  await content.saveDocument('content/articles/future/index.md', future, 'FutureNote', null);
  await files.mkdir(join(root, 'public/uploads'), { recursive: true });
  await files.writeFile(join(root, 'public/uploads/cover.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
  for (const name of ['FirstPost', 'SecondPost']) {
    const path = 'content/articles/' + name.toLowerCase() + '/index.md';
    await content.saveDocument(path, { title: name, draft: false, date: '2020-01-01' }, '![Cover](/uploads/cover.svg)', null);
    run('npm', 'run', 'build');
    const articles = await content.list();
    const review = await reviewLaunch(repository, articles);
    assert.equal(review.drafts, 1);
    assert.equal(review.publicArticles, name === 'FirstPost' ? 1 : 2);
    const article = articles.find(item => item.path === path);
    assert.ok(article?.publicPath);
    const page = await read(join('dist', article.publicPath, 'index.html'));
    assert.ok(page.includes(address + article.publicPath), 'Missing canonical article URL');
    assert.ok(page.includes('cover.svg'));
    await read('dist/uploads/cover.svg');
    const feed = await read('dist/atom.xml');
    assert.ok(feed.includes(name));
    const sitemap = await read('dist/sitemap.xml');
    assert.ok(sitemap.includes(address + article.publicPath));
    assert.doesNotMatch(feed + sitemap + await read('dist/index.html'), /DraftOnly|PrivateNote|FutureOnly|FutureNote|blog\.invalid/);
    for (const privateItem of articles.filter(item => item.draft || item.title === 'FutureOnly')) {
      if (privateItem.publicPath) await assert.rejects(read(join('dist', privateItem.publicPath, 'index.html')), { code: 'ENOENT' });
    }
  }
});
