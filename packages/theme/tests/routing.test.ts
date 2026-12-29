import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { loadSite, paginationSize } from '../src/lib/content';
import { archiveNavigation, archiveUrl, subscriptionUrl } from '../src/lib/locale';
import { feeds, renderFeed } from '../src/lib/feeds';
import { activeTimestamp, articles, descendants, events, internalReference, isPublic, threads, taxonomySlug, topics } from '../src/lib/queries';
import { routes } from '../src/lib/routes';
import { shortLinkTracking } from '../src/lib/analytics';
import type { Document, Site } from '../src/lib/types';

const repository = path.resolve(import.meta.dirname, '../..');
function document(id: string, overrides: Partial<Document> = {}): Document {
  return { id, relativePath: `articles/${id}/index.md`, path: `/articles/${id}/`, url: `/articles/${id}/`,
    lang: 'zh-CN', title: id, description: `${id} summary`, date: '2020-01-01T00:00:00Z', draft: false,
    extra: { topics: ['topic'] }, taxonomies: { tags: ['Tech'] }, body: 'Body', html: '<p>Body</p>', toc: [], aliases: [], translations: [],
    kind: 'article', slug: id, weight: 0, render: true, transparent: false, paginateBy: 0, ancestors: [], frontmatter: {}, assets: [], wordCount: 1, readingTime: 1, ...overrides };
}
function fixture(documents: Document[] = [], sections: Document[] = []): Site {
  return { root: repository, config: { base_url: 'https://example.test', default_language: 'zh-CN', title: '中文 & Blog', description: '中文简介', author: 'A & B',
    generate_feeds: true, feed_filenames: ['atom.xml', 'rss.xml', 'articles.xml', 'threads.xml', 'timeline.xml'], taxonomies: [{ name: 'tags', feed: true, paginate_by: 2 }],
    languages: { en: { title: 'English', description: 'English summary', taxonomies: [{ name: 'tags', feed: true }] } },
    extra: { activity: { enable: true }, feed: { full_content_in_feed: false } } }, data: {}, localizedData: {}, documents, sections, languages: ['zh-CN', 'en'], defaultLanguage: 'zh-CN', assets: [] };
}

test('archive links target the first real page for each displayed year and month', () => {
  const archive = document('archive', { kind: 'section', layout: 'archives', url: '/history/', paginateBy: 1 });
  const newest = document('newest', { date: '2022-12-31T16:01:00Z' });
  const older = document('older', { date: '2021-05-01' });
  const may = document('may', { date: '2021-05-10' });
  const april = document('april', { date: '2021-04-30' });
  const site = fixture([newest, may, older, april], [archive]);
  assert.equal(archiveUrl(site, 'zh-CN'), '/history/');
  assert.equal(archiveUrl(site, 'en'), undefined);
  const canonical = document('canonical', { kind: 'section', layout: 'archives', url: '/archives/' });
  assert.equal(archiveUrl(fixture([], [archive, canonical]), 'zh-CN'), '/archives/');
  const navigation = archiveNavigation(site, 'zh-CN');
  assert.deepEqual([...navigation.years], [
    ['2023', '/history/#2023'], ['2021', '/history/page/2/#2021'],
  ]);
  assert.deepEqual([...navigation.months], [
    ['2023-01', '/history/#2023-01'], ['2021-05', '/history/page/2/#2021-05'],
    ['2021-04', '/history/page/4/#2021-04'],
  ]);
});

test('one visibility boundary excludes drafts, future dates, hidden pages and private ancestors', () => {
  const parent = document('private', { kind: 'section', relativePath: 'private/_index.md', draft: true });
  const publicArticle = document('public');
  const privateDocuments = [document('draft', { draft: true }), document('future', { date: '2999-01-01' }),
    document('hidden', { render: false }), document('child', { ancestors: [parent.relativePath] }), document('invalid', { date: 'bad-date' })];
  const site = fixture([publicArticle, ...privateDocuments], [parent]);
  assert.deepEqual(articles(site, 'zh-CN'), [publicArticle]);
  assert.deepEqual(events(site, 'zh-CN'), [publicArticle]);
  assert.ok(privateDocuments.every(doc => !isPublic(doc, site)));
  assert.ok(routes(site).every(route => !route.document || route.document === publicArticle));
  assert.ok(feeds(site).every(feed => feed.items.every(doc => doc === publicArticle)));
  for (const doc of privateDocuments) assert.equal(internalReference(site, doc.relativePath, 'zh-CN'), undefined);
  const root = document('root', { kind: 'section', relativePath: '_index.md', url: '/', path: '/' });
  assert.deepEqual(descendants(site, root), [publicArticle]);
});

test('a calendar date becomes public at midnight in the shared site time zone', () => {
  const site = fixture();
  const post = document('scheduled', {date: '2024-05-01'});
  for (const [timezone, midnight] of [
    ['Asia/Shanghai', '2024-04-30T16:00:00Z'],
    ['America/Los_Angeles', '2024-05-01T07:00:00Z'],
  ]) {
    site.config.timezone = timezone;
    const boundary = Date.parse(midnight);
    assert.equal(isPublic(post, site, boundary - 1), false, timezone);
    assert.equal(isPublic(post, site, boundary), true, timezone);
    const timed = {...post, date: '2024-05-01T09:00:00+01:00'};
    assert.equal(isPublic(timed, site, Date.parse(timed.date) - 1), false, timezone);
    assert.equal(isPublic(timed, site, Date.parse(timed.date)), true, timezone);
  }
});

test('activity visibility and topic membership respect language and publication state', () => {
  const topic = document('topic', { kind: 'topic', extra: { id: 'topic' }, taxonomies: {} });
  const article = document('article');
  const thread = document('thread', { kind: 'thread' });
  const english = document('english', { kind: 'thread', lang: 'en' });
  const site = fixture([topic, article, thread, english, document('future-thread', { kind: 'thread', date: '2999-01-01' })]);
  const topicPage = routes(site).find(route => route.path === topic.url);
  assert.deepEqual(topicPage?.items, [article, thread]);
  assert.deepEqual(topics(site, 'zh-CN'), [topic]);
  site.config.extra.activity.enable = false;
  assert.deepEqual(threads(site, 'zh-CN'), []);
  assert.deepEqual(topics(site, 'zh-CN'), []);
  assert.ok(routes(site).every(route => !route.document || route.document.kind === 'article'));
  assert.ok(feeds(site).every(feed => feed.items.every(doc => doc.kind === 'article')));
});

test('activity sorting accepts later published updates and ignores future or older updates', () => {
  const recent = document('recent', { kind: 'thread', date: '2021-01-01' });
  const updated = document('updated', { kind: 'thread', updated: '2022-01-01' });
  const futureUpdate = document('future-update', { kind: 'thread', updated: '2999-01-01' });
  assert.equal(activeTimestamp(document('older-update', { updated: '2019-01-01' })), Date.parse('2020-01-01') / 1000);
  const site = fixture([futureUpdate, recent, updated]);
  assert.deepEqual(threads(site, 'zh-CN').map(doc => doc.id), ['updated', 'recent', 'future-update']);
  assert.deepEqual(feeds(site).find(feed => feed.path === 'threads')!.items.map(doc => doc.id), ['recent', 'future-update', 'updated']);
  assert.equal(events(site, 'zh-CN')[0], recent);
});

test('internal article references resolve visible translations and reject unsupported paths', () => {
  const original = document('original');
  const translation = document('translation', { lang: 'en', relativePath: 'articles/original/index.en.md', url: '/en/articles/original/' });
  const chapter = document('chapter', { kind: 'page', relativePath: 'collections/column/chapter.md' });
  const album = document('album', { kind: 'page', relativePath: 'collections/album/song.md' });
  const site = fixture([original, translation, chapter, album]);
  assert.equal(internalReference(site, original.relativePath, 'en'), translation);
  assert.equal(internalReference(site, translation.relativePath, 'zh-CN'), original);
  translation.draft = true;
  assert.equal(internalReference(site, translation.relativePath, 'en'), original);
  assert.equal(internalReference(site, chapter.relativePath, 'en'), chapter);
  for (const source of [album.relativePath, 'articles/_index.md', 'articles/../secret.md', 'articles\\secret.md', 'https://other.test/article.md']) {
    assert.equal(internalReference(site, source, 'en'), undefined, source);
  }
});

test('references resolve published translations of filenames containing consecutive dots', () => {
  const original = document('release', { relativePath: 'articles/v1..v2.md' });
  const translated = document('release-en', { relativePath: 'articles/v1..v2.en.md', lang: 'en' });
  const site = fixture([original, translated]);
  assert.equal(internalReference(site, original.relativePath, 'en'), translated);
  translated.draft = true;
  assert.equal(internalReference(site, original.relativePath, 'en'), original);
});

test('routes preserve file aliases, custom pagination and nonempty localized taxonomies', () => {
  const site = fixture([document('one', { aliases: ['/old.html'] }), document('two'), document('three')]);
  site.config.taxonomies[0].paginate_path = 'p';
  const result = routes(site);
  assert.ok(result.some(route => route.path === '/old.html' && route.redirect === '/articles/one/'));
  assert.ok(result.some(route => route.path === '/tags/tech/p/2/'));
  assert.ok(result.some(route => route.path === '/tags/tech/p/1/' && route.redirect === '/tags/tech/'));
  assert.ok(!result.some(route => route.path === '/en/tags/'));
  assert.equal(taxonomySlug(site, '中文分类'), 'zhong-wen-fen-lei');
});

test('feeds include dated collection pages and preserve all taxonomy feed filenames', () => {
  const article = document('article');
  const chapter = document('chapter', { kind: 'page', relativePath: 'collections/column/chapter.md', taxonomies: { tags: ['Book'] } });
  const thread = document('thread', { kind: 'thread' });
  const site = fixture([article, chapter, thread, document('undated', { date: undefined, taxonomies: {} })]);
  const result = feeds(site);
  const combined = result.find(feed => feed.path === 'rss')!.items;
  assert.deepEqual(combined.map(doc => doc.id), ['article', 'chapter', 'thread']);
  assert.deepEqual(result.find(feed => feed.path === 'atom')!.items, combined);
  assert.deepEqual(result.filter(feed => feed.path.startsWith('tags/book/')).map(feed => feed.kind).sort(), ['articles', 'atom', 'rss', 'threads', 'timeline']);
  assert.deepEqual(result.find(feed => feed.path === 'tags/book/atom')!.items, [chapter]);
  assert.deepEqual(result.find(feed => feed.path === 'tags/book/threads')!.items, []);
  assert.deepEqual(result.find(feed => feed.path === 'tags/book/timeline')!.items, [chapter]);
  assert.deepEqual(result.find(feed => feed.path === 'tags/tech/threads')!.items, [thread]);
});

test('feed generation is opt-in, locale switches are honored and hidden sections can expose feeds', () => {
  const section = document('collection', { kind: 'section', relativePath: 'collections/_index.md', url: '/collections/', path: '/collections/', render: false, frontmatter: { generate_feeds: true } });
  const chapter = document('chapter', { kind: 'page', relativePath: 'collections/chapter.md', ancestors: [section.relativePath], taxonomies: {} });
  const site = fixture([chapter], [section]);
  delete site.config.generate_feeds;
  assert.deepEqual(feeds(site).map(feed => feed.path), ['collections/atom', 'collections/rss', 'collections/articles', 'collections/threads', 'collections/timeline']);
  const rss = renderFeed(site, feeds(site).find(feed => feed.kind === 'rss')!);
  assert.ok(rss.includes('<link>https://example.test/</link>'));
  assert.ok(rss.includes('href="https://example.test/collections/rss.xml" rel="self"'));
  site.config.generate_feeds = true;
  site.config.languages.en.generate_feeds = false;
  assert.ok(!feeds(site).some(feed => feed.path.startsWith('en/')));
  const root = document('home', { kind: 'section', relativePath: '_index.md', url: '/', path: '/', frontmatter: { generate_feeds: true } });
  site.sections.push(root);
  assert.equal(feeds(site).filter(feed => feed.path === 'atom').length, 1);
});

test('section feeds include transparent descendants without pulling in independent subsections', () => {
  const section = document('collection', { kind: 'section', relativePath: 'collections/_index.md', url: '/collections/', frontmatter: { generate_feeds: true } });
  const nested = document('nested', { kind: 'section', relativePath: 'collections/nested/_index.md', ancestors: [section.relativePath] });
  const chapter = document('chapter', { kind: 'page', relativePath: 'collections/nested/chapter.md', ancestors: [section.relativePath, nested.relativePath] });
  const site = fixture([chapter], [section, nested]);
  assert.deepEqual(feeds(site).find(feed => feed.path === 'collections/atom')!.items, []);
  nested.transparent = true;
  assert.deepEqual(feeds(site).find(feed => feed.path === 'collections/atom')!.items, [chapter]);
});

test('feed rendering respects locale, XML escaping, limits, authors and full-content preference', () => {
  const site = fixture([document('A < B', { title: 'A < B', description: 'One & two', html: '<p>Complete body</p>', frontmatter: { authors: ['Writer & Editor'] } }), document('second')]);
  site.config.languages.en.base_url = 'https://unused.example';
  site.config.feed_limit = 1;
  const atom = feeds(site).find(feed => feed.path === 'atom')!;
  const rendered = renderFeed(site, atom);
  assert.equal((rendered.match(/<entry\b/g) || []).length, 1);
  assert.match(rendered, /<title>A &lt; B<\/title>/);
  assert.match(rendered, /<name>Writer &amp; Editor<\/name>/);
  assert.match(rendered, /One &amp; two/);
  assert.doesNotMatch(rendered, /<content /);
  site.config.extra.feed.full_content_in_feed = true;
  assert.match(renderFeed(site, atom), /&lt;p&gt;Complete body&lt;\/p&gt;/);
  const english = renderFeed(site, feeds(site).find(feed => feed.path === 'en/atom')!);
  assert.match(english, /hreflang="zh-CN" href="https:\/\/example.test\/atom.xml"/);
  const rss = () => renderFeed(site, feeds(site).find(feed => feed.path === 'rss')!);
  assert.match(rss(), /hreflang="en" href="https:\/\/example.test\/en\/rss.xml"/);
  site.config.languages.en.feed_filenames = ['atom.xml'];
  assert.doesNotMatch(rss(), /hreflang="en"/);
  assert.ok(english.includes('https://example.test/en/atom.xml'));
  assert.ok(!english.includes('unused.example'));
  assert.match(english, /<title>English<\/title>/);
  assert.match(english, /<subtitle>English summary<\/subtitle>/);
  assert.match(english, /xml:lang="en"/);
});

test('feed limits and Atom updates preserve subsecond publication times', () => {
  const newer = document('z', { date: '2020-01-01T00:00:00.200Z' });
  const older = document('a', { date: '2020-01-01T00:00:00.100Z' });
  const site = fixture([older, newer]);
  site.config.languages.en.base_url = 'https://unused.example';
  site.config.feed_limit = 1;
  for (const feed of feeds(site).filter(feed => ['rss', 'atom'].includes(feed.path))) {
    const source = renderFeed(site, feed);
    assert.match(source, /<title>z<\/title>/);
    assert.doesNotMatch(source, /<title>a<\/title>/);
    if (feed.kind === 'atom') assert.ok(source.includes(`<updated>${newer.date}</updated>`));
  }
});

test('feed readers receive literal summary text, HTML excerpts and entry-relative links', () => {
  const doc = document('summary', { description: 'Use <label> & text' });
  const site = fixture([doc]);
  const at = (name: string) => renderFeed(site, feeds(site).find(feed => feed.path === name)!);
  assert.ok(at('rss').includes('Use &amp;lt;label&amp;gt; &amp;amp; text</description>'));
  assert.ok(at('atom').includes('<summary type="text">Use &lt;label&gt; &amp; text</summary>'));
  doc.description = '';
  doc.html = '<p>A &amp; B</p>';
  assert.ok(at('atom').includes('<summary type="text">A &amp; B</summary>'));
  doc.excerpt = '<a href="#note">Note</a>';
  doc.html = doc.excerpt + '<span id="continue-reading"></span><p>After</p>';
  const atom = at('atom');
  assert.ok(atom.includes('<entry xml:base="https://example.test/articles/summary/">'));
  assert.ok(atom.includes('<summary type="html">&lt;a href=&quot;#note&quot;&gt;Note&lt;/a&gt;</summary>'));
  assert.doesNotMatch(atom, /After/);
});

test('untitled feed entries use the excerpt boundary and readable HTML text', () => {
  const doc = document('untitled', { title: '', description: '', html: '<p>Beyond the marker</p>', excerpt: '' });
  const site = fixture([doc]);
  const render = (kind: string) => renderFeed(site, feeds(site).find(feed => feed.path === kind)!);
  for (const kind of ['rss', 'articles', 'atom']) {
    assert.ok(render(kind).includes(`<title>${doc.url}</title>`));
    assert.doesNotMatch(render(kind), /Beyond the marker/);
  }
  doc.excerpt = '<p title="a > b">Read <em>me</em></p>';
  assert.ok(render('rss').includes('<title>Read me</title>'));
  delete doc.excerpt;
  doc.html = '<style>p{color:red}</style><p hidden>Draft note</p><p>Sun<strong>set</strong></p><p><img alt="A &amp; B" src="sky.png"></p>';
  assert.ok(render('rss').includes('<title>Sunset A &amp; B</title>'));
  assert.ok(render('atom').includes('<summary type="text">Sunset A &amp; B</summary>'));
  doc.kind = 'thread';
  doc.excerpt = '<img alt="Sun &amp; sky" src="sky.png">';
  for (const kind of ['rss', 'atom', 'threads', 'timeline']) assert.ok(render(kind).includes('<title>Sun &amp; sky</title>'));
});

test('feed titles parse quoted attributes and image alternatives in both formats', () => {
  const doc = document('cover', { title: '', excerpt: '<p title="a > b">A &amp; B <img alt="Sun &amp; sky"></p>' });
  const site = fixture([doc]);
  for (const kind of ['rss', 'atom']) {
    const output = renderFeed(site, feeds(site).find(feed => feed.kind === kind)!);
    assert.ok(output.includes('<title>A &amp; B Sun &amp; sky</title>'));
  }
});

test('Atom automatic summaries use visible text and limit Unicode code points', () => {
  const prefix = '😀'.repeat(159) + '🌱';
  const doc = document('long', { title: '', description: '', html: '<p hidden>Hidden</p><p>' + prefix + '⚡</p>' });
  const site = fixture([doc]);
  const atom = feeds(site).find(feed => feed.kind === 'atom')!;
  assert.ok(renderFeed(site, atom).includes('<summary type="text">' + prefix + '</summary>'));
  site.config.extra.feed.full_content_in_feed = true;
  const full = renderFeed(site, atom);
  assert.ok(!full.includes('<summary'));
  assert.ok(full.includes(prefix + '⚡'));
});

test('default RSS timelines apply opt-outs before limits and keep localized collection membership', () => {
  const section = document('series', { kind: 'section', layout: 'collection-detail', relativePath: 'collections/s/_index.md', url: '/custom-series/' });
  const chapter = document('chapter', { kind: 'page', relativePath: 'collections/s/nested/chapter.md', ancestors: [section.relativePath, 'collections/s/nested/_index.md'] });
  const article = document('article', { date: '2020-02-01' });
  const thread = document('thread', { kind: 'thread', date: '2020-03-01' });
  const excluded = document('excluded', { extra: { in_feed: false }, date: '2020-04-01', ancestors: [section.relativePath] });
  const translation = document('translation', { lang: 'en', date: '2020-04-01' });
  const site = fixture([article, thread, chapter, excluded, translation], [section]);
  delete site.config.feed_filenames;
  site.config.feed_limit = 2;
  const result = feeds(site);
  const at = (path: string) => result.find(feed => feed.path === path)!;
  assert.deepEqual(at('rss').items, [thread, article, chapter]);
  assert.deepEqual(at('timeline').items, at('rss').items);
  assert.deepEqual(at('threads').items, [thread]);
  assert.deepEqual(at('articles').items, [article, chapter]);
  assert.deepEqual(at('en/rss').items, [translation]);
  assert.deepEqual(at('custom-series/rss').items, [chapter]);
  assert.ok(result.every(feed => !feed.items.includes(excluded)));
  assert.ok(events(site, 'zh-CN').includes(excluded));
  const rss = renderFeed(site, at('rss'));
  assert.equal((rss.match(/<item>/g) || []).length, 2);
  assert.match(rss, /<guid isPermaLink="true">https:\/\/example.test\/articles\/thread\/<\/guid>/);
  assert.doesNotMatch(rss, /chapter|excluded/);
  section.frontmatter.generate_feeds = false;
  assert.ok(!feeds(site).some(feed => feed.path === 'custom-series/rss'));
});

test('a dated standalone page is excluded from site and tag feeds in both formats', () => {
  const page = document('about', { kind: 'page', relativePath: 'pages/about.md' });
  const site = fixture([page, document('article')]);
  for (const feed of feeds(site).filter(feed => feed.lang === site.defaultLanguage)) {
    assert.equal(feed.items.includes(page), false, feed.path);
  }
});

test('feed metadata tracks generation even when the last item is removed', () => {
  const thread = document('thread', { kind: 'thread', title: '', html: '<p>A &amp; B &lt;3 &#x1f4f0;</p>' });
  const site = fixture([thread, document('article')]);
  const rss = () => renderFeed(site, feeds(site).find(feed => feed.path === 'rss')!);
  assert.ok(rss().includes('<title>A &amp; B &lt;3 📰</title>'));
  site.documents.forEach(doc => { doc.extra.in_feed = false; });
  assert.doesNotMatch(rss(), /<item>|lastBuildDate/);
  const before = Date.now();
  const atom = renderFeed(site, feeds(site).find(feed => feed.path === 'atom')!);
  const updated = Date.parse(/<updated>([^<]+)<\/updated>/.exec(atom)![1]);
  assert.ok(updated >= before && updated <= Date.now());
});

test('thread feeds count English words and Chinese graphemes and mark only truncated previews', () => {
  const english = document('english', { kind: 'thread', lang: 'en', title: '' });
  const chinese = document('chinese', { kind: 'thread', title: '', html: '<p>早上👩‍💻好</p>' });
  const site = fixture([english, chinese]);
  site.config.extra.feed.thread_title_length = 3;
  site.config.extra.locale = { en: { feed: { thread_title_prefix: '[Thread] ' } } };
  const render = (path: string) => renderFeed(site, feeds(site).find(feed => feed.path === path)!);
  const summary = 'One &amp; two ' + 'word '.repeat(67) + 'seventy';
  english.html = '<p>' + summary + ' more</p>';
  for (const path of ['en/rss', 'en/threads', 'en/timeline']) {
    const item = render(path).split('<item>')[1];
    assert.ok(item.includes('<title>[Thread] One &amp; two…</title>'));
    assert.ok(item.includes(`<atom:summary type="text">${summary}…</atom:summary>`));
    assert.doesNotMatch(item, /<description/);
    assert.ok(item.includes('seventy more'));
  }
  assert.ok(render('en/atom').includes(`<summary type="text">${summary}…</summary>`));
  english.html = '<p>' + summary + '</p>';
  english.title = 'Keep my full title';
  assert.ok(render('en/rss').includes(`<atom:summary type="text">${summary}</atom:summary>`));
  assert.ok(render('en/atom').includes('<title>Keep my full title</title>'));
  assert.ok(render('rss').includes('<title>早上👩‍💻…</title>'));
  assert.ok(render('atom').includes('<summary type="text">早上👩‍💻好</summary>'));
});

test('RSS shares only public references that allow syndication', () => {
  const target = document('target', { title: 'Book & notes' });
  const hidden = document('hidden', { draft: true });
  const excluded = document('excluded', { extra: { in_feed: false } });
  const thread = document('share', { kind: 'thread', title: '', body: '', html: '', description: '', extra: { references: [
    ...[hidden, excluded, target].map(doc => ({ kind: 'internal', path: doc.relativePath })),
    { kind: 'external', url: 'https://reader.test/?a=1&b=2', title: '<Book>' },
    { kind: 'external', url: 'https://user@private.test/' },
    { kind: 'external', url: 'data:text/plain,invalid' },
  ] } });
  const site = fixture([target, hidden, excluded, thread]);
  for (const feed of feeds(site).filter(feed => ['threads', 'rss', 'timeline'].includes(feed.path))) {
    const source = renderFeed(site, feed);
    assert.ok(source.includes('https://reader.test/?a=1&amp;amp;b=2'));
    assert.ok(source.includes('&amp;lt;Book&amp;gt;'));
    assert.ok(source.includes('Book &amp;amp; notes'));
    assert.doesNotMatch(source, /hidden|excluded|private.test|data:text/);
  }
});

test('subscription links prefer a public page in the current language and fall back to an enabled feed', () => {
  const page = document('subscribe', { url: '/subscribe/' });
  const translation = document('订阅', { lang: 'en', url: '/en/follow/' });
  page.translations = [translation];
  const site = fixture([page, translation]);
  assert.equal(subscriptionUrl(site, 'en'), '/en/follow/');
  translation.draft = true;
  site.config.languages.en.feed_filenames = ['atom.xml'];
  assert.equal(subscriptionUrl(site, 'en'), '/en/atom.xml');
  site.config.languages.en.generate_feeds = false;
  assert.equal(subscriptionUrl(site, 'en'), undefined);
  assert.equal(subscriptionUrl(site, site.defaultLanguage), '/subscribe/');
});

test('explicit zero disables pagination without changing the defaults on article and thread lists', () => {
  for (const [layout, kind, defaultSize] of [['index', 'article', 8], ['threads', 'thread', 12]] as const) {
    const section = document('listing', {kind: 'section', layout, url: '/list/'});
    const documents = Array.from({length: defaultSize + 1}, (_, index) => document(String(index), {kind}));
    const site = fixture(documents, [section]);
    const pages = () => routes(site).filter(route => route.document === section);
    assert.equal(pages().find(route => route.page === 1)?.items?.length, defaultSize);
    assert.equal(pages().find(route => route.page === 2)?.items?.length, 1);
    section.frontmatter.paginate_by = 0;
    assert.deepEqual(pages().map(route => [route.path, route.items?.length]), [['/list/', documents.length]]);
  }
});

test('pagination sizes preserve whole pages and identify invalid content or taxonomy settings', () => {
  assert.equal(paginationSize(undefined, 'articles/_index.md'), 0);
  assert.equal(paginationSize('2', 'articles/_index.md'), 2);
  for (const value of [-1, 0.5, Infinity, 'many', '', '  ']) {
    assert.throws(() => paginationSize(value, 'articles/_index.md'), /Invalid paginate_by in articles\/_index\.md/);
  }
  const site = fixture([document('first')]);
  site.config.taxonomies[0].paginate_by = 0.25;
  assert.throws(() => routes(site), /Invalid paginate_by in \/tags\//);
  site.documents = [];
  assert.throws(() => routes(site), /Invalid paginate_by in \/tags\//);
});

test('activity routes paginate visible members of each filter and rank topics across all pages', () => {
  const timeline = document('timeline', {kind: 'section', layout: 'timeline', url: '/news/'});
  const topics = document('topics', {kind: 'section', layout: 'topics', url: '/topics/', paginateBy: 1});
  const topic = document('topic', {kind: 'topic', url: '/topics/design/', extra: {id: 'topic'}, paginateBy: 1});
  const empty = document('empty', {kind: 'topic', extra: {id: 'empty'}, date: '2024-01-01'});
  const collection = document('books', {kind: 'section', layout: 'collection-detail', url: '/books/', paginateBy: 1});
  const articles = Array.from({length: 13}, (_, i) => document(`post-${String(i).padStart(2, '0')}`));
  const newest = document('thread', {kind: 'thread', date: '2023-03-01', extra: {topics: ['topic', 'topic']}});
  const hidden = document('private', {draft: true});
  const foreign = document('translation', {lang: 'en'});
  const site = fixture([topic, empty, newest, hidden, foreign, ...articles], [timeline, topics, collection]);
  timeline.frontmatter.paginate_path = 'p';

  const paths = new Map(routes(site).map(route => [route.path, route]));
  assert.deepEqual(paths.get('/news/')?.items, [newest, ...articles.slice(0, 11)]);
  assert.deepEqual(paths.get('/news/filter/article/p/2/')?.items, articles.slice(12));
  assert.deepEqual(paths.get('/news/filter/article/p/2/')?.activityViews?.map(view => [view.kind, view.count]),
    [['all', 14], ['article', 13], ['thread', 1]]);
  assert.deepEqual(paths.get('/topics/design/')?.activityViews?.map(view => view.count), [14, 13, 1]);
  assert.equal(paths.get('/news/filter/article/p/1/')?.redirect, '/news/filter/article/');
  assert.deepEqual(paths.get('/topics/')?.items, [topic]);
  assert.deepEqual(paths.get('/topics/page/2/')?.items, [empty]);
  assert.deepEqual(paths.get('/topics/design/filter/article/page/2/')?.items, [articles[1]]);
  assert.deepEqual(paths.get('/topics/design/filter/thread/')?.items, [newest]);
  assert.deepEqual(paths.get(empty.url)?.items, []);
  assert.ok(!paths.has(empty.url + 'filter/article/'));
  assert.ok(!paths.has('/books/page/1/'));

  topic.paginateBy = 0;
  topic.frontmatter.paginate_by = 0;
  const unpaged = routes(site).filter(route => route.document === topic);
  assert.deepEqual(unpaged.map(route => route.path), [topic.url, topic.url + 'filter/article/', topic.url + 'filter/thread/']);
  assert.deepEqual(unpaged[1].items, articles);
});

test('campaign links merge queries, separate QR attribution and work without an analytics provider', () => {
  const site = fixture();
  const link = {
    name: 'Download', code: 'app', enabled: true,
    url: 'https://app.example.test/get?id=123&utm_campaign=v1#install',
    utm: { utm_campaign: 'v2', utm_id: 'launch' },
    parameters: [{ key: 'plan', value: 'A&B' }],
  };
  site.data.shortlinks = {
    sites: [{ name: 'App', domain: 'app.example.test', mode: 'mapped' }],
    channels: [{ name: 'WeChat', code: 'wx', source: 'wechat', medium: 'social' }],
    aliases: { utm_source: 'src', utm_campaign: 'campaign' },
    links: [link], track_opens: true,
  };
  assert.equal(shortLinkTracking(site), undefined);
  const custom = { enable: true, script: ' ', shortlinks: true };
  const analytics = { umami: { enable: true, js: '/legacy.js', id: 'site' }, custom };
  site.config.extra.site = { analytics };
  assert.equal(shortLinkTracking(site), undefined);
  custom.script = '<script src="/stats.js"></script>';
  custom.shortlinks = false;
  assert.equal(shortLinkTracking(site), undefined);
  custom.shortlinks = true;
  assert.equal(shortLinkTracking(site), custom.script);
  custom.enable = false;
  assert.equal(shortLinkTracking(site), undefined);
  const paths = routes(site);
  const qr = paths.find(route => route.path === '/s/app/wx/qr/')!.shortLink!;
  const target = new URL(qr.destination);
  assert.equal(target.hash, '#install');
  assert.deepEqual([...target.searchParams], [
    ['id', '123'], ['src', 'wechat'], ['utm_medium', 'social'], ['campaign', 'v2'],
    ['utm_content', 'app-wx-qr'], ['utm_id', 'launch'], ['plan', 'A&B'],
  ]);
  assert.equal(qr.event.utm_source, 'wechat');
  assert.equal(paths.find(route => route.path === '/s/app/wx/')?.shortLink?.event.utm_content, 'app-wx-link');
  const settings = site.data.shortlinks;
  settings.aliases.utm_id = 'id';
  assert.throws(() => routes(site), /同名参数/);
  // An explicit mode wins over the old domain setting, even on the same host.
  settings.links = [{ ...link, mode: 'standard' }, { ...link, code: 'signed', mode: 'none' }];
  settings.forward = 'id';
  const updated = routes(site);
  const standard = updated.find(route => route.path === '/s/app/wx/')!.shortLink!;
  const standardUrl = new URL(standard.destination);
  assert.equal(standardUrl.searchParams.get('id'), '123');
  assert.equal(standardUrl.searchParams.get('utm_source'), 'wechat');
  assert.deepEqual(standard.forward, ['id']);
  const unchanged = updated.find(route => route.path === '/s/signed/wx/')!.shortLink!;
  assert.equal(unchanged.destination, link.url);
  assert.deepEqual(unchanged.forward, []);

  link.url = 'https://other.example.test/get';
  settings.links = [link];
  const other = routes(site).find(route => route.path === '/s/app/wx/')!.shortLink!;
  assert.equal(other.event.target_host, 'other.example.test');
  assert.equal(new URL(other.destination).searchParams.get('utm_source'), 'wechat');
  settings.links = [{ ...link, mode: 'invalid' }];
  assert.throws(() => routes(site), /参数模式/);
  settings.links = [{ ...link, url: 'http://app.example.test/get' }];
  assert.throws(() => routes(site), /https:\/\//i);
});
