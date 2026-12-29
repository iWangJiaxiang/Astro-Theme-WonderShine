import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { parse } from 'smol-toml';
import { LocalRepository } from '../server/repository.js';
import { ContentService } from '../core/content-service.js';
import { mergeData } from '../../../packages/theme/src/lib/site-config.js';
import { getValue } from '../core/content.js';

async function fixture(t: { after(fn: () => Promise<void>): void }) {
  const root = await mkdtemp(join(tmpdir(), 'studio-locale-settings-'));
  t.after(async () => { await rm(root, { recursive: true, force: true }); await rm(root + '.studio-revisions-v1', { recursive: true, force: true }); });
  const repo = new LocalRepository(root), content = new ContentService(repo);
  await repo.write('config.toml', 'default_language="zh"\n[languages.en]\n[extra.equipment]\nbig_title="装备"\nsmall_title="基础副标题"\n[extra.about.careers]\ntitle="职业"\ncolor="blue"\n[extra.about_reward]\nenable=true\n[extra.locale.en.about.careers]\ntitle="Career"\n', null);
  await repo.write('data.toml', '[post]\ntags=[{id="r",name="研究"}]\ncategories=[{id="c",name="生活"}]\n[skill]\nsvg_sprite="/icons.svg"\nitems=[{name="共同技能"}]\n', null);
  await repo.write('public/data/friends.json', JSON.stringify({ groups: [{ name: '朋友', links: [] }], custom: 'keep' }), null);
  return { repo, content };
}

test('config locale overrides deeply inherit fields and never overwrite default-language authored content', async t => {
  const { repo, content } = await fixture(t);
  const about = await content.settings('about', 'en');
  assert.equal(getValue(about.values['extra.about.careers'], 'title'), 'Career');
  assert.equal(getValue(about.values['extra.about.careers'], 'color'), 'blue');
  const settings = await content.settings('page-equipment-header', 'en');
  const identity = JSON.parse(settings.revision) as unknown[];
  assert.equal(identity[0], 'settings-v2');
  assert.equal(identity[1], 'en');
  assert.equal(identity[2], 'config.toml');
  assert.equal(identity[3], (await repo.read('config.toml'))!.revision);
  const result = await content.saveSettings(settings.id, { 'extra.equipment.big_title': 'Equipment' }, settings.revision, 'en');
  const saved = await content.settings(settings.id, 'en');
  assert.equal(result.revision, saved.revision);
  assert.equal(saved.values['extra.equipment.big_title'], 'Equipment');
  assert.equal(saved.values['extra.equipment.small_title'], '基础副标题');
  assert.equal((await content.settings(settings.id)).values['extra.equipment.big_title'], '装备');
  const raw = parse((await repo.read('config.toml'))!.text);
  assert.deepEqual(JSON.parse(JSON.stringify(getValue(raw, 'extra.locale.en.equipment'))), { big_title: 'Equipment' });
  const file = (await repo.read('config.toml'))!;
  await repo.write(file.path, file.text + '\n[languages.en.extra.equipment]\nbig_title="Gear"\n', file.revision);
  const translated = await content.settings(settings.id, 'en');
  assert.equal(translated.localization?.inherited['extra.equipment.big_title'], 'Gear');
  await content.saveSettings(settings.id, {}, translated.revision, 'en', undefined, undefined, ['extra.equipment.big_title']);
  assert.equal((await content.settings(settings.id, 'en')).values['extra.equipment.big_title'], 'Gear');
  const reward = await content.settings('page-about-reward', 'en');
  await content.saveSettings(reward.id, { 'extra.about_reward.enable': false, 'extra.about_reward.title': '' }, reward.revision, 'en');
  assert.equal((await content.settings(reward.id, 'en')).values['extra.about_reward.enable'], false);
  assert.equal((await content.settings(reward.id)).values['extra.about_reward.enable'], true);
});

test('an existing activity override can inherit the global switch again', async t => {
  const { repo, content } = await fixture(t);
  const file = (await repo.read('config.toml'))!;
  await repo.write(file.path, file.text + '\n[extra.activity]\nenable=true\n[extra.locale.en.activity]\nenable=false\n', file.revision);
  const settings = await content.settings('activity', 'en');
  assert.equal(settings.values['extra.activity.enable'], false);
  await content.saveSettings('activity', {}, settings.revision, 'en', undefined, undefined, ['extra.activity.enable']);
  const restored = await content.settings('activity', 'en');
  assert.equal(restored.values['extra.activity.enable'], true);
  assert.equal(restored.localization?.overrides.includes('extra.activity.enable'), false);
});

test('data and dynamic friends use independent language files with minimal authored overrides', async t => {
  const { repo, content } = await fixture(t);
  const tags = await content.settings('taxonomies', 'en');
  assert.equal(tags.file, 'data.en.toml');
  const saved = await content.saveSettings(tags.id, { 'post.tags': [{ id: 'r', name: 'Research' }] }, tags.revision, 'en');
  assert.equal(saved.revision, (await content.settings(tags.id, 'en')).revision);
  assert.deepEqual((await content.settings(tags.id, 'en')).values['post.categories'], [{ id: 'c', name: '生活', index: 0 }]);
  assert.deepEqual(JSON.parse(JSON.stringify(parse((await repo.read('data.en.toml'))!.text))), { post: { tags: [{ id: 'r', name: 'Research' }] } });
  const skill = await content.settings('page-about-skills', 'en');
  await content.saveSettings(skill.id, { 'skill.items': [] }, skill.revision, 'en');
  const empty = await content.settings(skill.id, 'en');
  assert.deepEqual(empty.values['skill.items'], []);
  assert.deepEqual(empty.localization?.overrides, ['skill.items']);
  await content.saveSettings(skill.id, {}, empty.revision, 'en', undefined, undefined, ['skill.items']);
  const inherited = await content.settings(skill.id, 'en');
  assert.deepEqual(inherited.values['skill.items'], empty.localization?.inherited['skill.items']);
  assert.deepEqual(inherited.localization?.overrides, []);
  assert.deepEqual((await content.settings(tags.id, 'en')).values['post.tags'], [{ id: 'r', name: 'Research', index: 0 }]);
  assert.equal((await content.settings(skill.id, 'en')).values['skill.svg_sprite'], '/icons.svg');
  const friends = await content.settings('friends', 'en');
  assert.equal(friends.file, 'public/data/friends.en.json');
  await content.saveSettings(friends.id, { groups: [{ name: 'Friends', links: [] }] }, friends.revision, 'en');
  assert.deepEqual(JSON.parse((await repo.read('public/data/friends.en.json'))!.text), { groups: [{ name: 'Friends', links: [] }] });
  const localized = await content.settings(friends.id, 'en');
  const reset = await content.saveSettings(friends.id, {}, localized.revision, 'en', undefined, undefined, ['groups']);
  assert.equal(await repo.read(friends.file), null);
  assert.equal(reset.revision, (await content.settings(friends.id, 'en')).revision);
  assert.equal((JSON.parse((await repo.read('public/data/friends.json'))!.text)).custom, 'keep');
});

test('base edits invalidate inherited locale revisions and unsupported language or global groups are rejected', async t => {
  const { repo, content } = await fixture(t);
  const local = await content.settings('taxonomies', 'en');
  const base = await content.settings('taxonomies');
  await content.saveSettings(base.id, { 'post.categories': [] }, base.revision);
  await assert.rejects(content.saveSettings(local.id, { 'post.tags': [] }, local.revision, 'en'), /文件已更新/);
  assert.equal(await repo.read('data.en.toml'), null);
  for (const language of ['fr', '../en', 'en.extra', '__proto__']) await assert.rejects(content.settings('about', language), /语言未在/);
  const english = await content.settings('site', 'en');
  assert.deepEqual(english.fields.map(field => field.path), [
    'title', 'description', 'author', 'extra.site.author.alternate_name', 'extra.site.author.bio',
    'extra.site.seo', 'extra.site.logo', 'extra.site.favicon', 'extra.site.default_cover',
    'extra.site.author.avatar', 'extra.site.author.about_image',
    'extra.post.copyrights.enable', 'extra.post.copyrights.content', 'extra.post.copyrights.reprintContent',
  ]);
  await assert.rejects(content.saveSettings('site', { timezone: 'UTC' }, english.revision, 'en'), /不允许修改/);
  await content.saveSettings('site', { title: 'Blog', 'extra.site.seo': 'English' }, english.revision, 'en');
  const config = parse((await repo.read('config.toml'))!.text);
  assert.equal(getValue(config, 'languages.en.title'), 'Blog');
  assert.equal(getValue(config, 'extra.locale.en.site.seo'), 'English');
  await assert.rejects(content.settings('appearance', 'en'), /全站设置/);
  const current = await content.settings('page-about-skills', 'en');
  await assert.rejects(content.saveSettings(current.id, { 'extra.about.hello': 'Wrong schema' }, current.revision, 'en'), /不允许修改/);
});
test('explicit default-language settings also conflict when language configuration changes', async t => {
  const { repo, content } = await fixture(t);
  const original = await content.settings('taxonomies', 'zh');
  const config = (await repo.read('config.toml'))!;
  await repo.write('config.toml', config.text + '\n[languages.fr]\n', config.revision);
  await assert.rejects(content.saveSettings(original.id, { 'post.tags': [] }, original.revision, 'zh'), /文件已更新/);
  const before = await repo.read('data.toml');
  const fresh = await content.settings('taxonomies', 'zh');
  const saved = await content.saveSettings(fresh.id, { 'post.tags': [] }, fresh.revision, 'zh');
  assert.equal(saved.revision, (await content.settings(fresh.id, 'zh')).revision);
  assert.notEqual((await repo.read('data.toml'))?.revision, before?.revision);
});

test('locale merge replaces arrays and preserves explicit false, zero, empty and null values', () => {
  const base = { a: { x: 1, y: [1], z: true }, title: 'Base' };
  const override = { a: { y: [], z: false }, title: '', count: 0, extra: null };
  assert.deepEqual(mergeData(base, override), { a: { x: 1, y: [], z: false }, title: '', count: 0, extra: null });
});

test('writing and retiring taxonomy terms respects references, language inheritance and atomic saves', async t => {
  const { repo, content } = await fixture(t);
  const path = 'content/articles/story.md';
  const changes = { title: 'Story', 'taxonomies.tags': ['r', 'new'], 'taxonomies.categories': ['missing'] };
  await assert.rejects(content.saveDocument(path, changes, 'Body', null, undefined, { tags: ['new'] }), /不存在的词条/);
  assert.equal(await repo.read(path), null);
  assert.doesNotMatch((await repo.read('data.toml'))!.text, /"new"/);

  await content.saveDocument(path, changes, 'Body', null, undefined, { tags: ['new', 'unselected'], categories: ['missing'] });
  const settings = await content.settings('taxonomies');
  assert.deepEqual((settings.values['post.tags'] as { id: string }[]).map(row => row.id), ['r', 'new']);
  await content.saveSettings('taxonomies', { 'post.tags': [{ id: 'r', name: 'Research' }, { id: 'new', name: 'New name' }] }, settings.revision);
  await repo.write('content/articles/draft.en.md', '+++\ndate=2020-01-01\ndraft=true\ntaxonomies.tags=["new"]\n+++\n', null);
  const article = await content.document(path);
  await content.saveDocument(path, { 'taxonomies.tags': [] }, article.body, article.revision);
  const fresh = await content.settings('taxonomies');
  await assert.rejects(content.saveSettings('taxonomies', { 'post.tags': [] }, fresh.revision), /仍被/);
  await assert.rejects(content.saveSettings('taxonomies', { 'post.tags': ['same', 'same'] }, fresh.revision), /唯一/);
  const english = await content.settings('taxonomies', 'en');
  await content.saveSettings('taxonomies', { 'post.tags': [{ id: 'new', name: 'English' }] }, english.revision, 'en');
  await repo.write('content/_index.md', '+++\ntaxonomies.tags=["r"]\n+++\n', null);
  await assert.rejects(content.saveSettings('taxonomies', { 'post.tags': [] }, fresh.revision), /仍被/);
  const home = (await repo.read('content/_index.md'))!;
  await repo.write(home.path, '+++\ntitle="Home"\n+++\n', home.revision);
  const custom = join(repo.root, 'content/timeline');
  await mkdir(custom);
  await writeFile(join(custom, '_index.md'), '+++\ndraft=true\ntaxonomies.tags=["r"]\n+++\n');
  await assert.rejects(content.saveSettings('taxonomies', { 'post.tags': [] }, fresh.revision), {
    status: 409,
    params: { id: 'r', path: 'content/timeline/_index.md' },
  });
  await assert.rejects(repo.read('content/timeline/_index.md'), /不允许/);
  await rm(join(custom, '_index.md'));
  await content.saveSettings('taxonomies', { 'post.tags': [] }, fresh.revision);
  assert.deepEqual((await content.settings('taxonomies')).values['post.tags'], []);
  assert.deepEqual((await content.settings('taxonomies', 'en')).values['post.tags'], [{ id: 'new', name: 'English', index: 0 }]);
});
