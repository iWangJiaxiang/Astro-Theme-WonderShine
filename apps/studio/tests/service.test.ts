import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, cp, readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { parse } from 'smol-toml';
import { ContentService } from '../core/content-service.js';
import { LocalRepository } from '../server/repository.js';
import { patchToml, splitDocument } from '../core/content.js';
import { settingsSchemas } from '../shared/settings.js';
import { pageSettingsSchemas } from '../shared/page-settings.js';
import { sortLibrary } from '../shared/library.js';
import { applyThemeUpdate, checkThemeUpdate } from '../core/theme-update.js';
test('site URL edits require an absolute web URL so Astro can build them', async t => {
  const root = await mkdtemp(join(tmpdir(), 'studio-site-url-')); t.after(async () => { await rm(root, { recursive: true, force: true }); await rm(root + '.studio-revisions-v1', { recursive: true, force: true }); });
  await writeFile(join(root, 'config.toml'), 'base_url="https://example.test"\n');
  const service = new ContentService(new LocalRepository(root));
  for (const value of ['', '/', 'example.test', 'javascript:alert(1)', 'https://', 'https://user:password@example.test', 'https://example.test/#fragment']) {
    const settings = await service.settings('site');
    await assert.rejects(service.saveSettings('site', { base_url: value }, settings.revision), /站点地址/);
    assert.equal((await service.settings('site')).values.base_url, 'https://example.test');
  }
  for (const value of ['http://127.0.0.1:4321', 'https://blog.example.test/']) {
    const settings = await service.settings('site');
    await service.saveSettings('site', { base_url: value }, settings.revision);
    assert.equal((await service.settings('site')).values.base_url, value);
  }
});
test('inserting fields keeps trailing comments on their original line', () => {
  const source = '[extra]\ncover="x" # cover explanation\n[other]\nname="y"\n';
  const result = patchToml(source, { 'extra.enabled': true });
  assert.ok(result.includes('cover="x" # cover explanation\n'));
  assert.equal((parse(result).extra as any).enabled, true);
});
test('all real theme settings load and unrelated TOML survives edits', async t => {
  const root = await mkdtemp(join(tmpdir(), 'studio-real-')); t.after(async () => { await rm(root, { recursive: true, force: true }); await rm(root + '.studio-revisions-v1', { recursive: true, force: true }); });
  for (const path of ['config.toml', 'data.toml', 'public/data/friends.json']) { await mkdir(join(root, path, '..'), { recursive: true }); await cp(new URL(`../../../examples/demo/${path}`, import.meta.url), join(root, path)); }
  const content = new ContentService(new LocalRepository(root));
  for (const schema of settingsSchemas) {
    const before = await content.settings(schema.id);
    const first = schema.fields[0];
    const value = before.values[first.path];
    const change = typeof value === 'string' ? first.path.endsWith('_skin') ? '#123456' : value + ' updated' : value;
    await content.saveSettings(schema.id, { [first.path]: change }, before.revision);
    assert.deepEqual((await content.settings(schema.id)).values[first.path], change);
  }
  parse(await readFile(join(root, 'config.toml'), 'utf8'));

  // Old configurations are read without rewriting the file. Save each mode with its link.
  const dataPath = join(root, 'data.toml');
  const url = 'https://App.example.test/download?id=123#install';
  const link = { name: 'Download', code: 'get', enabled: true, url };
  const sites = [{ name: 'App', domain: 'app.example.test', mode: 'mapped' }];
  const original = patchToml(await readFile(dataPath, 'utf8'), {
    'shortlinks.sites': sites, 'shortlinks.links': [link],
  });
  await writeFile(dataPath, original);
  const promotion = await content.settings('promotion');
  assert.equal(await readFile(dataPath, 'utf8'), original);
  assert.partialDeepStrictEqual(promotion.values.shortlinks, { links: [{ ...link, mode: 'mapped' }] });
  assert.equal(Object.hasOwn(promotion.values.shortlinks as object, 'sites'), false);

  const signed = { ...link, code: 'signed', mode: 'none' };
  await content.saveSettings('promotion', { shortlinks: { links: [link, signed] } }, promotion.revision);
  const saved = parse(await readFile(dataPath, 'utf8')).shortlinks;
  assert.partialDeepStrictEqual(saved, { sites, links: [{ ...link, mode: 'mapped' }, signed] });
  const reopened = await content.settings('promotion');
  assert.partialDeepStrictEqual(reopened.values.shortlinks, { links: [{ ...link, mode: 'mapped' }, signed] });
});
test('new collection entries require a parent and keep their rendering templates', async t => {
  const root = await mkdtemp(join(tmpdir(), 'studio-sections-')); t.after(async () => { await rm(root, { recursive: true, force: true }); await rm(root + '.studio-revisions-v1', { recursive: true, force: true }); });
  const repo = new LocalRepository(root), content = new ContentService(repo);
  const changes = { title: 'Tutorial', layout: 'collection-detail', child_layout: 'collection-content', render: true, insert_anchor_links: 'heading' };
  await assert.rejects(() => content.saveDocument('content/collections/docs/tutorial/_index.md', changes, '', null), /上级/);
  await mkdir(join(root, 'content/collections/docs'), { recursive: true });
  await writeFile(join(root, 'content/collections/docs/_index.md'), '+++\ntitle="Docs"\n+++\n');
  await content.saveDocument('content/collections/docs/tutorial/_index.md', changes, '# Content', null);
  const parsed = parse(splitDocument((await repo.read('content/collections/docs/tutorial/_index.md'))!.text).header);
  assert.equal((parsed.extra as any).cover, '/img/default-cover.svg');
  assert.equal(parsed.child_layout, 'collection-content'); assert.equal(parsed.draft, true);
});
test('new published articles include theme-required taxonomies and a date', async t => {
  const root = await mkdtemp(join(tmpdir(), 'studio-new-')); t.after(async () => { await rm(root, { recursive: true, force: true }); await rm(root + '.studio-revisions-v1', { recursive: true, force: true }); });
  const content = new ContentService(new LocalRepository(root));
  await content.saveDocument('content/articles/new/index.md', { title: 'New', draft: false }, '# New', null);
  const metadata = (await content.document('content/articles/new/index.md')).metadata;
  assert.deepEqual(metadata.taxonomies, { tags: [], categories: [] });
  assert.match(String(metadata.date), /^\d{4}-\d{2}-\d{2}/);
});

test('new standalone pages use the theme page layout', async t => {
  const root = await mkdtemp(join(tmpdir(), 'studio-page-')); t.after(async () => { await rm(root, { recursive: true, force: true }); await rm(root + '.studio-revisions-v1', { recursive: true, force: true }); });
  const content = new ContentService(new LocalRepository(root));
  await content.saveDocument('content/pages/new.md', { title: 'Page', draft: false }, '# Page', null);
  assert.equal((await content.document('content/pages/new.md')).metadata.layout, 'empty');
});

test('layout settings update the intended TOML file, preserve neighbors and reject stale shared config', async t => {
  const root = await mkdtemp(join(tmpdir(), 'studio-template-')); t.after(async () => { await rm(root, { recursive: true, force: true }); await rm(root + '.studio-revisions-v1', { recursive: true, force: true }); });
  await writeFile(join(root, 'config.toml'), '# keep header\ntitle="Original"\n[extra.equipment]\nbig_title="Gear"\ncustom="keep me"\n[extra.tool.nav_music]\nid="old-playlist"\n');
  await writeFile(join(root, 'data.toml'), '# keep data\n[post]\ntags=[]\n[equipment]\ngroups=[]\n');
  const content = new ContentService(new LocalRepository(root));
  for (const schema of pageSettingsSchemas) assert.equal((await content.settings(schema.id)).fields.length, schema.fields.length);
  const gear = await content.settings('page-equipment-header'), music = await content.settings('page-music');
  await content.saveSettings(gear.id, { 'extra.equipment.big_title': 'New gear' }, gear.revision);
  const raw = await readFile(join(root, 'config.toml'), 'utf8');
  assert.ok(raw.startsWith('# keep header')); assert.ok(raw.includes('custom="keep me"')); assert.ok(raw.includes('id="old-playlist"'));
  await assert.rejects(() => content.saveSettings(music.id, { 'extra.tool.nav_music.id': 'new' }, music.revision), /文件已更新/);
  const data = await content.settings('page-equipment-items');
  for (const img of ['/img/equipments/laptop.webp', 'https://example.com/laptop.png', 'src/assets/equipments/../laptop.png']) {
    await assert.rejects(content.saveSettings(data.id, {
      'equipment.groups': [{ name: 'Devices', items: [{ name: 'Laptop', img }] }],
    }, data.revision), /src\/assets\/equipments/);
  }
  const img = 'src/assets/equipments/keyboard.webp';
  await mkdir(join(root, 'src/assets/equipments'), { recursive: true });
  await cp(new URL('../../../examples/demo/' + img, import.meta.url), join(root, img));
  await content.saveSettings(data.id, { 'equipment.groups': [{ name: 'Devices', description: '', items: [{ name: 'Laptop', img, model: 'M', description: 'Daily' }] }] }, data.revision);
  const savedData = await readFile(join(root, 'data.toml'), 'utf8');
  assert.ok(savedData.startsWith('# keep data')); assert.ok(savedData.includes('Laptop'));
  assert.equal(await readFile(join(root, 'config.toml'), 'utf8'), raw);
  await assert.rejects(() => content.saveSettings(data.id, { 'extra.equipment.big_title': 'Wrong file' }, ''), /不允许修改/);
});

test('list normalizes native TOML dates and string dates before chronological sorting', async t => {
  const root = await mkdtemp(join(tmpdir(), 'studio-dates-')); t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'content/articles'), { recursive: true });
  await writeFile(join(root, 'content/articles/old.md'), '+++\ntitle="Old"\ndate=2024-12-17\n+++\n');
  await writeFile(join(root, 'content/articles/new.md'), '+++\ntitle="New"\ndate="2026-10-24"\n+++\n');
  const content = new ContentService(new LocalRepository(root));
  const items = sortLibrary(await content.list(), 'article');
  assert.deepEqual(items.map(item => item.title), ['New', 'Old']);
  assert.deepEqual(items.map(item => item.date.slice(0, 10)), ['2026-10-24', '2024-12-17']);
});

test('article saves preserve publication time until explicitly changed or cleared', async t => {
  const root = await mkdtemp(join(tmpdir(), 'studio-calendar-'));
  t.after(async () => {
    await rm(root, { recursive: true, force: true });
    await rm(root + '.studio-revisions-v1', { recursive: true, force: true });
  });
  let now = new Date('2026-10-24T00:00:00Z');
  const content = new ContentService(new LocalRepository(root), () => now);
  const path = 'content/articles/calendar/index.md';
  await content.saveDocument(path, { title: 'Calendar', updated: '2026-10-25' }, '# Calendar', null);
  let article = await content.document(path);
  assert.equal(article.metadata.date, now.toISOString());
  const damaged = article.text.replace(now.toISOString(), 'not-a-date');
  await writeFile(join(root, path), damaged);
  article = await content.document(path);
  await content.saveDocument(path, {}, article.body, article.revision);
  article = await content.document(path);
  assert.equal(article.metadata.date, now.toISOString());
  const chosen = '2026-10-24T10:20:30.123456+08:00';
  await content.saveDocument(path, { date: chosen }, article.body, article.revision);
  article = await content.document(path);
  assert.equal(article.metadata.date, chosen);
  now = new Date('2026-10-27T15:00:00Z');
  await content.saveDocument(path, { updated: '' }, 'Edited body', article.revision);
  article = await content.document(path);
  assert.equal(article.metadata.date, chosen);
  assert.equal(Object.hasOwn(article.metadata, 'updated'), false);
  now = new Date('2026-10-28T12:00:00Z');
  await content.saveDocument(path, { date: '' }, article.body, article.revision);
  assert.equal((await content.document(path)).metadata.date, now.toISOString());
  await assert.rejects(() => content.saveDocument('content/articles/invalid/index.md', { title: 'Invalid', date: '2026-02-30' }, '', null), /有效的日期/);
});

test('theme settings pin an exact npm version and persist across Studio sessions', async t => {
  const root = await mkdtemp(join(tmpdir(), 'studio-theme-pin-'));
  t.after(async () => { await rm(root, { recursive: true, force: true }); await rm(root + '.studio-revisions-v1', { recursive: true, force: true }); });
  await writeFile(join(root, 'config.toml'), 'title="Keep"\n');
  const repo = new LocalRepository(root);
  const calls: string[] = [];
  const content = new ContentService(repo, undefined, async url => {
    calls.push(String(url));
    if (String(url).endsWith('dist-tags')) return Response.json({ next: '1.2.0-beta.3', canary: '1.3.0-canary.10' });
    if (String(url).endsWith('/0.2.1')) return Response.json({ name: '@wondershine/theme', version: '0.2.1' });
    return new Response(null, { status: 404 });
  });
  const save = async (changes: Record<string, string | boolean>) =>
    content.saveSettings('theme', changes, (await content.settings('theme')).revision);
  const channel = 'extra.theme.channel', pin = 'extra.theme.pinned', version = 'extra.theme.version';
  assert.equal((await content.settings('appearance')).values[pin], false);
  await save({ [channel]: 'next' });
  assert.equal(calls.length, 0);
  assert.equal((await save({ [pin]: true })).pinnedThemeVersion, '1.2.0-beta.3');
  assert.equal((await new ContentService(repo).settings('appearance')).values[version], '1.2.0-beta.3');
  await save({ 'extra.style.universe': false });
  assert.equal(calls.length, 1);
  assert.equal((await save({ [channel]: 'canary' })).pinnedThemeVersion, '1.3.0-canary.10');
  assert.equal((await save({ [version]: '0.2.1' })).pinnedThemeVersion, '0.2.1');
  const snapshot = await repo.read('config.toml');
  await assert.rejects(save({ [version]: '4.0.0' }), /尚未发布/);
  await assert.rejects(save({ [version]: '^1.2.0' }), /完整的主题版本号/);
  await assert.rejects(save({ [channel]: 'custom' }), /主题渠道/);
  assert.deepEqual(await repo.read('config.toml'), snapshot);
  assert.equal((await save({ [pin]: false })).pinnedThemeVersion, null);
  const config = parse(await readFile(join(root, 'config.toml'), 'utf8'));
  assert.equal(config.title, 'Keep');
  assert.deepEqual({ ...(config.extra as any).theme }, { channel: 'canary', pinned: false });
});

test('theme updates recheck pins and request rebuilds without changing parsed site settings', async t => {
  const root = await mkdtemp(join(tmpdir(), 'studio-theme-update-'));
  t.after(async () => { await rm(root, { recursive: true, force: true }); await rm(root + '.studio-revisions-v1', { recursive: true, force: true }); });
  const config = join(root, 'config.toml');
  const original = 'title = "站点"\r\n[extra.theme]\r\nchannel = "next"\r\npinned = true\r\nversion = "1.0.0-beta.1" # authored\r\n';
  await writeFile(config, original);
  const repo = new LocalRepository(root);
  const now = new Date('2026-11-22T04:00:00Z');
  const tags = { latest: '1.0.0', next: '1.1.0-beta.1', canary: '1.2.0-canary.3' };
  let lookups = 0;
  const registry: typeof fetch = async () => { lookups++; return Response.json(tags); };
  const check = await checkThemeUpdate(repo, registry);
  assert.equal(check.currentVersion, '1.0.0-beta.1');
  assert.equal(check.channelVersion, '1.1.0-beta.1');
  tags.next = '1.1.0-rc.1';
  await assert.rejects(applyThemeUpdate(repo, registry, now, check), { status: 409 });
  assert.equal(await readFile(config, 'utf8'), original);
  const updated = await applyThemeUpdate(repo, registry, now, await checkThemeUpdate(repo, registry));
  assert.equal(updated.pinnedThemeVersion, tags.next);
  assert.equal(await readFile(config, 'utf8'), original.replace('1.0.0-beta.1', tags.next));
  assert.equal((await applyThemeUpdate(repo, registry, now, await checkThemeUpdate(repo, registry))).revision, updated.revision);

  const following = original.replace('"next"', '"canary"').replace('true', 'false').replace(/version.*\r\n/, '');
  await repo.write('config.toml', following, updated.revision);
  await assert.rejects(applyThemeUpdate(repo, registry, now, check), { status: 409 });
  const unpinned = await checkThemeUpdate(repo, registry);
  assert.equal(unpinned.currentVersion, null);
  assert.equal(unpinned.channelVersion, tags.canary);
  const before = lookups;
  const rebuilt = await applyThemeUpdate(repo, registry, now, unpinned);
  assert.equal(lookups, before, 'CI resolves the follow tag later');
  const rebuiltText = await readFile(config, 'utf8');
  assert.equal(rebuiltText, '# WonderShine Studio theme rebuild: canary 2026-11-22T04:00:00.000Z\r\n' + following);
  await applyThemeUpdate(repo, registry, now, { ...unpinned, revision: rebuilt.revision });
  const repeated = await readFile(config, 'utf8');
  assert.notEqual(repeated, rebuiltText);
  assert.equal(repeated.split('WonderShine Studio theme rebuild').length, 2);
  assert.deepEqual(parse(repeated), parse(following));
  tags.canary = '1.0.0';
  await assert.rejects(checkThemeUpdate(repo, registry), { status: 502 });
});

test('channel saves and explicit updates write the npm manifest and matching lock as one batch', async t => {
  const root = await mkdtemp(join(tmpdir(), 'studio-theme-npm-'));
  t.after(async () => { await rm(root, { recursive: true, force: true }); await rm(root + '.studio-revisions-v1', { recursive: true, force: true }); });
  const name = '@wondershine/theme', entry = 'node_modules/' + name;
  const manifest = { scripts: { build: 'astro build' }, dependencies: { [name]: '1.0.0', astro: '7.0.0' } };
  const lock = { lockfileVersion: 3, packages: { '': { dependencies: manifest.dependencies }, [entry]: { version: '1.0.0' }, 'node_modules/astro': { version: '7.0.0' } } };
  await writeFile(join(root, 'package.json'), JSON.stringify(manifest));
  await writeFile(join(root, 'package-lock.json'), JSON.stringify(lock));
  const repo = new LocalRepository(root);
  let canary = '1.0.1-canary.10', graphChanged = false;
  const registry: typeof fetch = async url => {
    if (String(url).endsWith('dist-tags')) return Response.json({ canary });
    return Response.json({ name, version: canary, ...(graphChanged && { dependencies: { extra: '1.0.0' } }),
      dist: { tarball: `https://registry.npmjs.org/${name}/-/theme-${canary}.tgz`, integrity: 'sha512-' + 'A'.repeat(86) + '==' } });
  };
  const content = new ContentService(repo, undefined, registry);
  await content.saveSettings('theme', { 'extra.theme.channel': 'canary' }, null);
  const read = async (path: string) => JSON.parse(await readFile(join(root, path), 'utf8'));
  assert.deepEqual(await read('package.json'), { ...manifest, dependencies: { ...manifest.dependencies, [name]: canary } });
  assert.equal((await read('package-lock.json')).packages[entry].version, canary);
  canary = '1.0.1-canary.11';
  const check = await checkThemeUpdate(repo, registry);
  assert.equal(check.currentVersion, '1.0.1-canary.10');
  graphChanged = true;
  const previousLock = await repo.read('package-lock.json');
  const requested = await applyThemeUpdate(repo, registry, new Date(), check);
  assert.match(requested.dependencyHint ?? '', /npm/);
  assert.match((await repo.read('config.toml'))!.text, /theme rebuild: canary/);
  assert.deepEqual(await repo.read('package-lock.json'), previousLock);
  await assert.rejects(applyThemeUpdate(repo, registry, new Date(), check), { status: 409 });
  assert.equal((await read('package.json')).dependencies[name], check.currentVersion);
  graphChanged = false;
  const before = await repo.read('config.toml');
  await applyThemeUpdate(repo, registry, new Date(), await checkThemeUpdate(repo, registry));
  assert.deepEqual(await repo.read('config.toml'), before);
  assert.equal((await read('package.json')).dependencies[name], canary);
  const savedLock = await read('package-lock.json');
  assert.equal(savedLock.packages[''].dependencies[name], canary);
  assert.equal(savedLock.packages[entry].resolved, `https://registry.npmjs.org/${name}/-/theme-${canary}.tgz`);
  assert.deepEqual(savedLock.packages['node_modules/astro'], lock.packages['node_modules/astro']);
  await assert.rejects(applyThemeUpdate(repo, registry, new Date(), check), { status: 409 });
});
