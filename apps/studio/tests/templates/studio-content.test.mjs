import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import test from 'node:test';
import { SaxesParser } from 'saxes';
import { LocalRepository } from '../../server/repository.ts';
import { ContentService } from '../../core/content-service.ts';
import { TranslationService } from '../../core/translation.ts';
import { loadSite } from '../../../../packages/theme/src/lib/content.ts';
import { localizeConfig, localizeData } from '../../../../packages/theme/src/lib/locale.ts';
import { internalReference, isPublic, cover } from '../../../../packages/theme/src/lib/queries.ts';
import { geoFiles } from '../../../../packages/theme/src/lib/geo.ts';
import { webSocialLinks } from '../../../../packages/theme/src/lib/social.ts';
import { siteAuthor } from '../../../../packages/theme/src/lib/seo.ts';
import { feeds, renderFeed } from '../../../../packages/theme/src/lib/feeds.ts';
import { routes } from '../../../../packages/theme/src/lib/routes.ts';

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'studio-astro-compatibility-'));
  t.after(async () => { await rm(root, { recursive: true, force: true }); await rm(root + '.studio-revisions-v1', { recursive: true, force: true }); });
  await writeFile(path.join(root, 'config.toml'), `base_url="https://example.test"
default_language="zh-CN"
generate_feeds=true
taxonomies=[{name="tags"},{name="categories"}]
[languages.en]
taxonomies=[{name="tags"},{name="categories"}]
[extra.activity]
enable=true
`);
  const repository = new LocalRepository(root), service = new ContentService(repository);
  await repository.write('data.toml', 'post.tags=["tech"]\n', null);
  for (const [directory, layout] of [['', 'index'], ['articles/', 'archives'], ['threads/', 'threads'], ['topics/', 'topics'], ['collections/', 'collection-list']]) {
    await repository.write(`content/${directory}_index.md`, `+++\ntitle="${layout}"\nlayout="${layout}"\n+++\n`, null);
  }
  return { root, repository, service, translations: new TranslationService(repository) };
}

const id = 'fecc309a-5b6a-4a9d-bcd0-01f833edfa33';
const article = 'content/articles/compatibility/index.md';
const thread = `content/threads/${id}/index.md`;

test('Studio writes multilingual content that Astro routes, links and filters consistently', async t => {
  const { root, repository, service, translations } = await fixture(t);
  await service.saveDocument(article, { title: '中文文章', description: '中文摘要', draft: false, date: '2020-01-01', 'extra.cover': 'cover.svg', 'taxonomies.tags': ['tech'] }, '![图片](cover.svg)', null);
  await mkdir(path.join(root, 'public/uploads'), { recursive: true });
  await writeFile(path.join(root, 'public/uploads/shared.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  await writeFile(path.join(root, 'content/articles/compatibility/cover.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  const source = await service.document(article);
  const translated = await translations.createManual({ path: article, revision: source.revision, language: 'en' });
  const english = await service.document(translated.path);
  await service.saveDocument(translated.path, { title: 'English article', description: 'English description', draft: false }, english.body, english.revision);
  const topic = 'content/topics/t_compatibility/index.md';
  await service.saveDocument(topic, { title: '话题', draft: false, 'extra.kind': 'topic', 'extra.id': 't_compatibility', layout: 'topic' }, '话题介绍', null);
  const topicSource = await service.document(topic);
  const topicTranslation = await translations.createManual({ path: topic, revision: topicSource.revision, language: 'en' });
  const topicEnglish = await service.document(topicTranslation.path);
  await service.saveDocument(topicTranslation.path, { title: 'Topic', draft: false }, 'Topic description', topicEnglish.revision);
  await service.saveDocument(thread, { draft: false, date: '2020-01-01T00:00:00Z', 'extra.kind': 'thread', 'extra.id': id,
    'taxonomies.tags': ['tech'], 'extra.topics': ['t_compatibility'], 'extra.disable_comment': true, 'extra.in_feed': false,
    'extra.references': [{ kind: 'internal', path: article.slice(8) }, { kind: 'external', title: 'External article', url: 'https://example.org/article' }],
  }, '中文动态\n\n![公共图片](/uploads/shared.svg)', null);
  const originalThread = await service.document(thread);
  const translatedThread = await translations.createManual({ path: thread, revision: originalThread.revision, language: 'en' });
  const threadEnglish = await service.document(translatedThread.path);
  await service.saveDocument(translatedThread.path, { draft: false, 'extra.in_feed': true }, '', threadEnglish.revision);
  const draft = await service.saveDocument('content/articles/private/index.md', { title: 'Draft article', draft: true }, 'Private', null);
  const future = await service.saveDocument('content/articles/future/index.md', { title: 'Future article', draft: false, date: '2999-01-01' }, 'Future', null);
  await service.saveDocument('content/collections/series/_index.md', { title: 'Series', draft: false, layout: 'page/collection-detail.html', child_layout: 'page/collection-content.html' }, 'Series introduction', null);
  await service.saveDocument('content/collections/series/chapter/index.md', { title: 'Chapter', draft: false, date: '2020-01-01' }, 'Chapter body', null);
  let site = await loadSite({ root });
  const available = routes(site);
  for (const item of await service.list()) {
    const doc = [...site.sections, ...site.documents].find(doc => `content/${doc.relativePath}` === item.path);
    if (doc && isPublic(doc, site)) assert.equal(item.publicPath, doc.url, item.path);
  }
  assert.ok(available.some(route => route.path === '/en/'));
  assert.ok(available.some(route => route.path === `/en/threads/${id}/`));
  assert.ok(available.some(route => route.path === '/en/tags/tech/'));
  const hiddenPaths = [draft.articlePath, future.articlePath].map(value => '/' + value + '/');
  assert.ok(!available.some(route => hiddenPaths.includes(route.path)));
  assert.equal(internalReference(site, article.slice(8), 'en')?.title, 'English article');
  const englishArticle = site.documents.find(doc => doc.relativePath === translated.path.slice(8));
  const englishPath = '/' + english.metadata.path + '/';
  assert.equal(cover(englishArticle, site), englishPath + 'cover.svg');
  assert.ok(site.assets.some(asset => asset.path === cover(englishArticle, site)));
  assert.ok(englishArticle.html.includes('src="' + englishPath + 'cover.svg"'));
  const englishThread = site.documents.find(doc => doc.relativePath === translatedThread.path.slice(8));
  assert.equal(englishThread.extra.disable_comment, true);
  assert.equal(englishThread.extra.references.length, 2);
  assert.equal(originalThread.metadata.extra.in_feed, false);
  assert.equal(threadEnglish.metadata.extra.in_feed, false);
  assert.ok(feeds(site).find(feed => feed.path === 'en/rss').items.includes(englishThread));
  assert.ok(!feeds(site).find(feed => feed.path === 'rss').items.some(doc => doc.kind === 'thread'));
  const englishFeed = feeds(site).find(feed => feed.path === 'en/threads');
  const rss = renderFeed(site, englishFeed);
  assert.match(rss, /<title>English article<\/title>/);
  assert.ok(rss.includes('https://example.test' + englishPath));
  assert.ok(rss.includes('https://example.org/article'));
  assert.deepEqual(feeds(site).find(feed => feed.path === 'collections/series/rss').items.map(doc => doc.title), ['Chapter']);
  assert.ok(available.some(route => route.path === '/collections/series/' && route.type === 'collection-detail'));
  const englishTopic = site.documents.find(doc => doc.relativePath === topicTranslation.path.slice(8));
  const topicPage = available.find(route => route.path === englishTopic.url);
  assert.ok(topicPage?.items?.includes(englishThread));
  assert.equal(site.documents.find(doc => doc.title === 'Chapter')?.layout, 'collection-content');
  // The AI index follows its own picks without publishing draft or future content.
  const geoSettings = await service.settings('geo');
  assert.equal(geoSettings.values['geo.recommend_posts'], 'home');
  await service.saveSettings('geo', { 'geo.recommend_posts': [
    'articles/private/index.md', 'articles/future/index.md', 'collections/series/chapter/index.md',
  ] }, geoSettings.revision);
  const files = geoFiles(await loadSite({ root }));
  const directory = files.get('/llms.txt');
  assert.match(directory, /\[Chapter\][\s\S]*\[中文文章\]/);
  assert.doesNotMatch(directory, /Draft article|Future article/);
  assert.match(files.get('/en/llms.txt'), /English article[\s\S]*WonderShine[\s\S]*Astro/);
  // Deleting one language preserves its sibling and reference fallback.
  await service.removeDocument(translated.path, (await service.document(translated.path)).revision);
  site = await loadSite({ root });
  assert.equal(internalReference(site, article.slice(8), 'en')?.title, '中文文章');
  assert.ok(!routes(site).some(route => route.path === englishPath));
  await assert.rejects(service.removeDocument(article, source.revision), /引用/);
  await service.removeDocument(translatedThread.path, (await service.document(translatedThread.path)).revision);
  assert.ok(!routes(await loadSite({ root })).some(route => route.path === `/en/threads/${id}/`));
  assert.ok(await repository.read(thread));
});

test('shared social settings preserve both sides of the footer and keep GEO opt-in separate from identity', async t => {
  const { root, repository, service } = await fixture(t);
  const config = await repository.read('config.toml');
  const profile = 'https://example.org/alex';
  await repository.write('config.toml', `extra.site.author.same_as=["${profile}"]
extra.sidebar.profile.socialMedia=[{name="GitHub",url="${profile}",icon="icon-github"}]
extra.footer.social_media.left=[{name="Mail",url="mailto:a@example.org",icon="icon-envelope"}]
extra.footer.social_media.right=[{name="Profile",url="${profile}",icon="<b>G</b>",option_social_data="custom"}]
${config.text}`, config.revision);
  const anonymous = await service.settings('social');
  assert.equal(anonymous.values['extra.geo.show_social_links'], false);
  assert.deepEqual(anonymous.values['extra.social'].geo, []);
  const author = await service.settings('site');
  await service.saveSettings('site', { author: 'Alex', 'extra.site.author.bio': 'A short bio' }, author.revision);
  const before = await service.settings('social');
  const directory = before.values['extra.social'];
  assert.equal(directory.links.length, 2);
  assert.deepEqual(directory.footer_right, directory.sidebar);
  assert.equal(before.values['extra.geo.show_social_links'], true);
  const changed = { ...directory, links: directory.links.map(link => link.author_profile ? { ...link, url: profile + '-new' } : link) };
  await service.saveSettings('social', { 'extra.social': changed, 'extra.geo.show_social_links': false }, before.revision);
  const site = await loadSite({ root });
  const localized = localizeConfig(site, 'zh-CN');
  assert.equal(webSocialLinks(site, 'zh-CN', localized, 'footer_left')[0].url, 'mailto:a@example.org');
  const right = webSocialLinks(site, 'zh-CN', localized, 'footer_right')[0];
  assert.equal(right.icon, '<b>G</b>');
  assert.equal(right.url, profile + '-new');
  assert.deepEqual(siteAuthor(site, 'zh-CN', localized).sameAs, [right.url]);
  assert.doesNotMatch(geoFiles(site).get('/llms.txt'), /example\.org/);
  const saved = await service.settings('social');
  await service.saveSettings('social', { 'extra.geo.show_social_links': true }, saved.revision);
  const files = geoFiles(await loadSite({ root }));
  for (const path of ['/llms.txt', '/llms-full.txt']) {
    const text = files.get(path);
    assert.match(text, /A short bio[\s\S]*社交媒体[\s\S]*alex-new[\s\S]*WonderShine/);
    assert.equal(text.split(right.url).length, 2);
    assert.doesNotMatch(text, /mailto:|<b>G/);
  }
});

test('Studio localized navigation and page settings use the Astro locale overlays', async t => {
  const { root, service } = await fixture(t);
  for (const [id, changes, language] of [
    ['geo', { 'geo.recommend_posts': [] }, 'en'],
    ['navigation', { 'menu.nav_menu': [{ name: 'English menu', url: '/en/' }] }, 'en'],
    ['activity', { 'extra.activity.threads_intro': '中文动态说明' }, 'zh-CN'],
    ['activity', { 'extra.activity.threads_intro': 'English threads', 'extra.activity.topics_intro': 'English topics', 'extra.activity.timeline_intro': 'English timeline' }, 'en'],
    ['page-wechat', { 'extra.wechat.name': 'English author', 'extra.wechat.description': 'English introduction' }, 'en'],
    ['page-equipment-items', { 'equipment.groups': [{ title: 'English equipment', items: [] }] }, 'en'],
  ]) {
    const settings = await service.settings(id, language);
    await service.saveSettings(id, changes, settings.revision, language);
  }
  const site = await loadSite({ root });
  assert.equal(localizeConfig(site, 'en').extra.wechat.name, 'English author');
  assert.notEqual(localizeConfig(site, 'zh-CN').extra.wechat?.name, 'English author');
  assert.deepEqual(localizeData(site, 'en').geo.recommend_posts, []);
  assert.equal(localizeData(site, 'zh-CN').geo, undefined);
  assert.equal(localizeData(site, 'en').menu.nav_menu[0].name, 'English menu');
  assert.equal(localizeData(site, 'en').equipment.groups[0].title, 'English equipment');
  assert.equal(localizeConfig(site, 'zh-CN').extra.activity.threads_intro, '中文动态说明');
  assert.deepEqual(localizeConfig(site, 'en').extra.activity, {enable:true,threads_intro:'English threads',topics_intro:'English topics',timeline_intro:'English timeline'});
});

test('Studio and the theme agree on nested collection slugs and explicit paths', async t => {
  const { root, repository, service } = await fixture(t);
  const category = 'content/collections/album/_index.md';
  const album = 'content/collections/album/专辑/_index.md';
  const track = 'content/collections/album/专辑/曲目.md';
  await repository.write(category, '+++\ntitle="Albums"\nlayout="collection-list"\n+++\n', null);
  await repository.write(album, '+++\ntitle="Album"\nlayout="collection-detail"\n[extra]\ncover="/collections/album/专辑/cover.svg"\n+++\n', null);
  await repository.write(track, '+++\ntitle="Song"\nslug="song"\n+++\n', null);
  await writeFile(path.join(root, 'content/collections/album/专辑/cover.svg'), '<svg/>');
  for (const [file, slug] of [['content/collections/_index.md', 'library'], [category, 'music'], [album, 'record']]) {
    const document = await service.document(file);
    await service.saveDocument(file, { slug }, document.body, document.revision);
  }
  const site = await loadSite({ root });
  const records = await service.list();
  for (const [file, url] of [[category, '/library/music/'], [album, '/library/music/record/'], [track, '/library/music/record/song/']]) {
    assert.equal(records.find(item => item.path === file).publicPath, url);
    assert.ok(routes(site).some(route => route.path === url));
  }
  assert.equal(cover(site.sections.find(section => section.title === 'Album'), site), '/library/music/record/cover.svg');
  const song = await service.document(track);
  await service.saveDocument(track, { path: '/fixed/' }, song.body, song.revision);
  const saved = await service.document(category);
  await service.saveDocument(category, { slug: '' }, saved.body, saved.revision);
  assert.equal((await service.document(category)).metadata.slug, undefined);
  const updated = await loadSite({ root });
  assert.equal(updated.sections.find(section => section.title === 'Album').url, '/library/album/record/');
  assert.equal(updated.documents.find(document => document.title === 'Song').url, '/fixed/');
});

test('Studio can disable page syndication and restore collection feed inheritance', async t => {
  const {root, service} = await fixture(t);
  const section = 'content/collections/series/_index.en.md';
  const page = 'content/pages/info.md';
  await service.saveDocument(section, {title:'Series', layout:'collection-detail', draft:false, generate_feeds:false}, '', null);
  await service.saveDocument(page, {title:'Info', date:'2020-01-01', draft:false, 'extra.in_feed':false}, '', null);
  const disabled = feeds(await loadSite({root}));
  assert.ok(!disabled.some(feed => feed.path === 'en/collections/series/rss'));
  assert.ok(!disabled.find(feed => feed.path === 'atom').items.some(doc => doc.title === 'Info'));
  for (const value of [true, null]) {
    const saved = await service.document(section);
    await service.saveDocument(section, {generate_feeds:value}, saved.body, saved.revision);
    assert.equal((await service.document(section)).metadata.generate_feeds, value ?? undefined);
    const scoped = feeds(await loadSite({root})).filter(feed => feed.path.startsWith('en/collections/series/'));
    assert.ok(scoped.some(feed => feed.kind === 'rss'));
    assert.equal(scoped.some(feed => feed.kind === 'atom'), value === true);
  }
});

test('feeds remain well-formed when pasted content contains invalid XML characters', async t => {
  const { root, service } = await fixture(t);
  await service.saveDocument(article, { title: 'XML', date: '2020-01-01', draft: false }, 'before\u000bmiddle\uffffafter 📰', null);
  const site = await loadSite({ root });
  site.config.extra.feed.full_content_in_feed = true;
  for (const feed of feeds(site).filter(feed => ['rss', 'atom'].includes(feed.path))) {
    const source = renderFeed(site, feed);
    assert.match(source, /before�middle�after 📰/);
    new SaxesParser({ xmlns: true }).write(source).close();
  }
});

test('Studio Markdown excerpts reach the RSS and Atom reader as balanced HTML', async t => {
  const { root, service } = await fixture(t);
  await service.saveDocument(article, { title: 'Excerpt', date: '2020-01-01', draft: false }, '**Intro <!-- more -->after**', null);
  await service.saveDocument('content/articles/empty-excerpt.md', { title: 'Empty excerpt', date: '2020-01-01', draft: false }, '<!-- more -->\n\nBody after the marker', null);
  const site = await loadSite({ root });
  const available = feeds(site);
  for (const name of ['rss', 'articles', 'atom']) {
    const feed = available.find(feed => feed.path === name);
    assert.ok(feed, name);
    const source = renderFeed(site, feed);
    assert.ok(source.includes('&lt;p&gt;&lt;strong&gt;Intro &lt;/strong&gt;&lt;/p&gt;'));
    assert.ok(source.includes('<title>Empty excerpt</title>'));
    assert.doesNotMatch(source, /continue-reading|after/);
  }
});
