import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loadSite, loadSiteAssets, localeConfig, parseFrontmatter } from '../src/lib/content';
import { loadPageSite } from '../src/lib/page-site';
import { readingAnalytics, renderMarkdown, resolveContentUrl } from '../src/lib/markdown';
import { slugify } from '../src/lib/slugify';

const repository = path.resolve(import.meta.dirname, '../../../examples/demo');
const config = { base_url: 'https://example.com', markdown: { render_emoji: true, external_links_target_blank: true, external_links_no_follow: true } };
const context = { config, document: { path: '/articles/example/', relativePath: 'articles/example/index.md', lang: 'zh-CN' }, documentsBySource: new Map([['articles/other/index.md', { path: '/articles/other/' }]]), insertAnchorLinks: 'heading' };

test('TOML frontmatter preserves typed metadata, dates, body and useful diagnostics', () => {
  const parsed = parseFrontmatter('+++\r\ntitle = "Example"\r\ndate=2026-01-02\r\ndraft=false\r\n+++\r\n# Body');
  assert.equal(parsed.data.title, 'Example');
  assert.equal(parsed.data.draft, false);
  assert.equal(parsed.body, '# Body');
  assert.throws(() => parseFrontmatter('+++\ntitle =\n+++', 'broken.md'), /broken\.md/);
  const empty = parseFrontmatter('+++\n+++\nBody');
  assert.deepEqual(Object.keys(empty.data), []);
  assert.equal(empty.body, 'Body');
  const multiline = parseFrontmatter('+++\ntitle="""First\n+++\nLast"""\n+++  \nBody');
  assert.equal(multiline.data.title, 'First\n+++\nLast');
  assert.equal(multiline.body, 'Body');
  assert.throws(() => parseFrontmatter('# No header'), /frontmatter/);
});

test('source links, bundle paths and external links retain their destinations', () => {
  assert.equal(resolveContentUrl('@/articles/other/index.md#heading', context), '/articles/other/#heading');
  assert.equal(resolveContentUrl('@/articles/other/index.md?q=a%26b#part%23two', context), '/articles/other/?q=a%26b#part%23two');
  const encoded = { ...context, documentsBySource: new Map([['pages/Q#A?.md', { path: '/questions/' }]]) };
  assert.equal(resolveContentUrl('@/pages/Q%23A%3F.md#answer', encoded), '/questions/#answer');
  assert.equal(resolveContentUrl('image%201.png', context), '/articles/example/image%201.png');
  assert.equal(resolveContentUrl('/img/pic.svg', context), '/img/pic.svg');
  assert.equal(resolveContentUrl('https://example.org/a', context), 'https://example.org/a');
  assert.throws(() => resolveContentUrl('@/missing.md', context), /Unknown content reference/);
  const { html } = renderMarkdown('[本站](@/articles/other/index.md)\n\n[外站](https://other.test/)\n\n![图片](cover.png)', context);
  assert.match(html, /href="\/articles\/other\/"/);
  assert.match(html, /target="_blank" rel="noopener nofollow"/);
  assert.match(html, /src="\/articles\/example\/cover.png"[^>]*loading="lazy"/);
});

test('articles including draft translations need a publication date during a build', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'wondershine-article-date-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = path.join(root, 'content/articles');
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(root, 'config.toml'), 'default_language = "en"\n[languages.fr]\n');
  await writeFile(path.join(folder, '_index.md'), '+++\ntitle = "Archive"\n+++\n');
  const article = path.join(folder, 'story.fr.md');
  for (const field of ['', 'date = ""']) {
    await writeFile(article, `+++\ndraft = true\n${field}\n+++\n`);
    await assert.rejects(loadSite({ root }), /article date in content\/articles\/story\.fr\.md/);
  }
  for (const field of [
    'date = "invalid"', 'date = "2026-02-30"', 'date = 2026-02-30',
    'date = "2025-02-29T23:15:00-08:00"', 'date = 2025-02-29T23:15:00-08:00',
    'date = 2024-02-29\nupdated = "2024-04-31"',
  ]) {
    await writeFile(article, '+++\ndraft = true\n' + field + '\n+++\n');
    await assert.rejects(loadSite({root}), (error: Error) => {
      assert.match(error.message, /articles\/story\.fr\.md/);
      assert.ok(error.message.includes(field.split(' = ').at(-1)!.replaceAll('"', '')), error.message);
      return true;
    });
  }
  await writeFile(article, '+++\ndate = 2020-02-29\nupdated = "2024-02-29T23:15:00-08:00"\ntitle = "Example: 2026-02-30"\n# 2025-02-29\n+++\n');
  const site = await loadSite({ root });
  assert.equal(site.documents.length, 1);
  assert.equal(site.sections.length, 1);
  assert.equal(site.documents[0].date, '2020-02-29');
  assert.equal(site.documents[0].updated, '2024-02-29T23:15:00-08:00');
});

test('public Markdown references warn once per unpublished target or fail in strict mode', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'wondershine-content-links-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const articles = path.join(root, 'content', 'articles');
  await mkdir(articles, { recursive: true });
  const configFile = path.join(root, 'config.toml');
  await writeFile(configFile, '');
  const sourceFile = path.join(articles, 'source.md');
  const links = [
    '[draft](@/articles/draft.md?q=1#part)', '[again](@/articles/draft.md#other)',
    '[scheduled](@/articles/future.md)', '[published](@/articles/live.md)',
  ];
  await writeFile(sourceFile, '+++\ndate = 2020-01-01\n+++\n' + links.join('\n\n'));
  await writeFile(path.join(articles, 'draft.md'), '+++\ndate = 2020-01-01\ndraft = true\n+++\n');
  await writeFile(path.join(articles, 'future.md'), '+++\ndate = 2999-01-01\n+++\n[hidden](@/articles/hidden.md)');
  await writeFile(path.join(articles, 'hidden.md'), '+++\ndate = 2020-01-01\nrender = false\n+++\n');
  await writeFile(path.join(articles, 'live.md'), '+++\ndate = 2020-01-01\n+++\n');

  const warnings: string[] = [];
  t.mock.method(console, 'warn', (message: string) => warnings.push(message));
  const expected = [
    'Unpublished content reference: content/articles/source.md -> content/articles/draft.md',
    'Unpublished content reference: content/articles/source.md -> content/articles/future.md',
  ].join('\n');
  const site = await loadSite({ root });
  assert.deepEqual(warnings, [expected]);
  const source = site.documents.find(doc => doc.relativePath === 'articles/source.md');
  assert.ok(source);
  assert.match(source.html, /href="\/articles\/draft\/\?q=1#part"/);

  await writeFile(configFile, '[markdown]\nstrict_content_links = true\n');
  await assert.rejects(loadSite({ root }), { message: expected });
  await loadSiteAssets(root);
  await writeFile(sourceFile, '+++\ndate = 2020-01-01\n+++\n[published](@/articles/live.md)');
  await loadSite({ root });
  assert.deepEqual(warnings, [expected]);
});

test('external link settings follow the URL origin', () => {
  const { html } = renderMarkdown('[Local](//example.com/post) [External](https://example.com.other.test/post)', context);
  assert.match(html, /href="\/\/example\.com\/post">Local/);
  assert.match(html, /href="https:\/\/example\.com\.other\.test\/post" target="_blank" rel="noopener nofollow"/);
});

test('heading anchors remain compatible with existing Chinese URLs and duplicate headings', () => {
  assert.equal(slugify('背景'), 'bei-jing');
  const result = renderMarkdown('# 背景\n\n## 内容\n\n# 背景\n\n# 填坑 {#填坑}', context);
  assert.deepEqual(result.toc.map(item => item.id), ['bei-jing', 'bei-jing-1', '填坑']);
  assert.equal(result.toc[0].children[0].id, 'nei-rong');
  assert.match(result.html, /class="heading-anchor" href="#bei-jing"/);
  assert.doesNotMatch(result.html, /\{#填坑\}/);
});

test('headings with authored links retain separate navigable permalinks', () => {
  for (const label of ['[Guide](/guide/)', '<a href="/guide/">Guide</a>']) {
    const { html, toc } = renderMarkdown('## Read ' + label, context);
    assert.equal(toc[0].id, 'read-guide');
    assert.match(html, /<a href="\/guide\/">Guide<\/a>\s*<a class="heading-anchor" href="#read-guide"/);
  }
});

test('explicit heading IDs retain document-wide Markdown references', () => {
  const { html, toc } = renderMarkdown('## [Guide][docs] {#manual}\n\n## Note[^n] {#note}\n\n[docs]: /guide/\n\n[^n]: More text', context);
  assert.deepEqual(toc.map(entry => [entry.title, entry.id]), [['Guide', 'manual'], ['Note', 'note']]);
  assert.match(html, /id="manual"><a href="\/guide\/">Guide<\/a>\s*<a class="heading-anchor" href="#manual"/);
  assert.match(html, /id="note">Note<sup class="footnote-ref">/);
  assert.equal(html.match(/class="footnote-backref"/g)?.length, 1);
});

test('punctuation headings have a usable permalink without renaming other anchors', () => {
  const result = renderMarkdown('# ???\n\n# Section\n\n# !!!\n\n# Next {#section-1}', {
    ...context, config: { ...config, headingAliases: { [context.document.path]: { section: 'section-2' } } },
  });
  assert.deepEqual(result.toc.map(item => item.id), ['section-3', 'section', '-1', 'section-1']);
  assert.match(result.html, /id="section-3"><a class="heading-anchor" href="#section-3"/);
  assert.match(result.html, /id="section-2" class="legacy-anchor"/);
});

test('shortcodes render outside code while code samples and raw HTML remain intact', () => {
  const result = renderMarkdown('{{ image(img_name="pic.png", width=300, alt="A & B") }}\n\n`{{ image(img_name="literal.png") }}`\n\n```tera\n{{ image(img_name="code.png") }}\n{% if foo %}{{ secrets.TOKEN }}{% endif %}\n```\n\n<iframe src="https://example.org/embed"></iframe>\n\n:smile:', context);
  assert.match(result.html, /max-width:300px/);
  assert.match(result.html, /src="\/articles\/example\/pic.png"/);
  assert.match(result.html, /alt="A &amp; B"/);
  assert.match(result.html, /<code>\{\{ image/);
  assert.match(result.html, /class="language-tera" data-lang="tera"/);
  assert.match(result.html, /\{\{ secrets.TOKEN \}\}/);
  assert.doesNotMatch(result.html, /src="[^\"]*(literal|code)\.png"/);
  assert.match(result.html, /<iframe src="https:\/\/example.org\/embed"><\/iframe>/);
  assert.match(result.html, /😄/);
});

test('table, footnote and subscription shortcode output is usable', () => {
  const { html } = renderMarkdown('| A | B |\n| - | - |\n| 1 | 2 |\n\nText[^note]\n\n[^note]: Footnote\n\n{{ subscribe_list() }}', { ...context, wechatPage: '/wechat/' });
  assert.match(html, /<table>/);
  assert.match(html, /footnote/);
  assert.match(html, /rss-plan-list/);
  assert.match(html, /公众号订阅/);
});

test('feed excerpts end at an authored marker and preserve literal examples', () => {
  const examples = '`<!-- more -->`\n\n```html\n<!-- more -->\n```';
  const code = renderMarkdown(examples, context);
  assert.equal(code.excerpt, undefined);
  assert.equal(code.html.match(/&lt;!-- more --&gt;/g)?.length, 2);
  const nested = renderMarkdown(examples + '\n\n- **Intro <!-- more -->after**', context);
  assert.ok(nested.excerpt?.endsWith('<li><strong>Intro </strong></li></ul>'));
  assert.ok(nested.html.includes('<strong>Intro <span id="continue-reading"></span>after</strong>'));
  const raw = renderMarkdown('<div data-example="<!-- more -->">Before<!--more-->After</div>', context);
  assert.ok(raw.html.includes('data-example="<!-- more -->"'));
  assert.ok(raw.excerpt?.endsWith('>Before</div>'));
  const block = renderMarkdown('Intro\n\n<!-- more -->\n\nAfter', context);
  assert.equal(block.excerpt, '<p>Intro</p>');
  const legacy = renderMarkdown('Intro<span id="continue-reading"></span>After', context);
  assert.equal(legacy.excerpt, '<p>Intro</p>');
});

test('subscription URLs follow the configured default language and explicit overrides', () => {
  const english = { ...context, config: { ...config, generate_feeds: true, default_language: 'en' }, document: { ...context.document, lang: 'en' } };
  const defaultHtml = renderMarkdown('{{ subscribe_list() }}', english).html;
  assert.doesNotMatch(defaultHtml, /href="\/wechat\/"/);
  assert.match(defaultHtml, /href="\/rss.xml"/);
  assert.doesNotMatch(defaultHtml, /href="\/en\//);
  const translatedHtml = renderMarkdown('{{ subscribe_list() }}', { ...english, wechatPage: '/en/follow/', config: { ...english.config, default_language: 'zh-CN' } }).html;
  assert.match(translatedHtml, /href="\/en\/follow\/"/);
  assert.match(translatedHtml, /href="\/en\/rss.xml"/);
  const atomOnly = renderMarkdown('{{ subscribe_list() }}', { ...english, config: { ...english.config, feed_filenames: ['atom.xml'] } }).html;
  assert.match(atomOnly, /href="\/atom.xml"/);
  assert.doesNotMatch(atomOnly, /href="\/rss.xml"/);
  assert.doesNotMatch(renderMarkdown('{{ subscribe_list() }}', context).html, /rss-plan-item rss-plan-rss/);
  const customHtml = renderMarkdown('{{ subscribe_list() }}', { ...english, config: { ...english.config, extra: { subscribe: { rss_url: 'https://rss.test/feed' } } } }).html;
  assert.match(customHtml, /href="https:\/\/rss.test\/feed"/);
  const unsafe = renderMarkdown('{{ subscribe_list() }}', { ...english, config: { ...english.config, extra: { subscribe: { rss_url: 'javascript:alert(1)' } } } }).html;
  assert.doesNotMatch(unsafe, /javascript:/);
  assert.match(unsafe, /href="\/rss.xml"/);
});

test('reading analytics preserve Zola Unicode counting and its 200-word reading speed', () => {
  assert.deepEqual(readingAnalytics('  '), { wordCount: 0, readingTime: 0 });
  assert.deepEqual(readingAnalytics(' Hello world'.repeat(1000)), { wordCount: 2000, readingTime: 10 });
  assert.deepEqual(readingAnalytics('hello world ``` code goes here ``` goodbye world ``` dangling fence'), { wordCount: 4, readingTime: 1 });
  assert.deepEqual(readingAnalytics('你好世界 Hello can’t 32.3'), { wordCount: 7, readingTime: 1 });
  assert.equal(readingAnalytics('word '.repeat(201)).readingTime, 2);
});

test('draft ancestors are private while metadata, explicit HTML aliases and locale paths survive', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astro-content-'));
  try {
    await mkdir(path.join(root, 'content', 'private', 'bundle', 'images'), { recursive: true });
    await writeFile(path.join(root, 'config.toml'), 'base_url="https://example.com"\ndefault_language="zh-CN"\n[languages.en]\ntitle="English"\n[slugify]\npaths="safe"');
    await writeFile(path.join(root, 'content', '_index.md'), '+++\ntitle="Home"\n+++\n');
    await writeFile(path.join(root, 'content', 'private', '_index.md'), '+++\ndraft=true\nchild_layout="post"\n+++\n');
    await writeFile(path.join(root, 'content', 'private', 'bundle', 'index.md'), '+++\ntitle="Private"\npath="custom"\naliases=["old.html"]\n+++\nHello');
    await writeFile(path.join(root, 'content', 'private', 'bundle', 'index.en.md'), '+++\ntitle="English"\npath="en/custom"\n+++\nHello');
    await writeFile(path.join(root, 'content', 'private', 'bundle', 'images', 'cover.png'), 'test-image');
    const published = await loadSite({ root });
    assert.equal(published.documents.length, 0);
    assert.equal(published.sections.length, 2);
    assert.equal(published.assets.length, 0);
    const preview = await loadSite({ root, includeDrafts: true });
    assert.equal(preview.documents.length, 2);
    assert.ok(preview.documents.every(doc => doc.draft));
    assert.ok(preview.documents.find(doc => doc.lang === 'zh-CN')!.aliases.includes('/old.html'));
    assert.equal(preview.documents[0].translations.length, 1);
    assert.deepEqual(preview.assets.map(asset => asset.path).sort(), ['/custom/images/cover.png', '/en/custom/images/cover.png']);
  } finally { await rm(root, { recursive: true, force: true }); }
});


test('page routes share a build snapshot and reload on the next build or in dev', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astro-page-site-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const originalEnv = process.env;
  process.env = { ...originalEnv, ASTRO_SITE_ROOT: root, WONDERSHINE_BUILD_ID: 'first' };
  t.after(() => { process.env = originalEnv; });
  await mkdir(path.join(root, 'content'));
  const configFile = path.join(root, 'config.toml');
  await assert.rejects(loadPageSite(), { code: 'ENOENT' });
  await writeFile(configFile, 'title="First"');
  const first = loadPageSite();
  assert.equal(loadPageSite(), first);
  assert.equal((await first).config.title, 'First');
  await writeFile(configFile, 'title="Updated"');
  process.env.WONDERSHINE_BUILD_ID = 'next';
  assert.equal((await loadPageSite()).config.title, 'Updated');
  delete process.env.WONDERSHINE_BUILD_ID;
  assert.notEqual(await loadPageSite(), await loadPageSite());
});

test('deployment URL override reaches the content configuration used by feeds and metadata', async () => {
  const previous=process.env.ASTRO_SITE_URL;
  try {
    process.env.ASTRO_SITE_URL='https://preview.example.test/';
    const site=await loadSite({root:repository});
    assert.equal(site.config.base_url,'https://preview.example.test');
    assert.equal(localeConfig(site,'en').base_url,'https://preview.example.test');
  } finally {
    if(previous===undefined)delete process.env.ASTRO_SITE_URL;
    else process.env.ASTRO_SITE_URL=previous;
  }
});

test('Markdown task lists retain disabled checkboxes until a page enables interaction', () => {
  const {html}=renderMarkdown('- [ ] One\n- [x] Two\n  - [ ] Nested',context);
  assert.equal([...html.matchAll(/type="checkbox"/g)].length,3);
  assert.match(html,/checked=""/);
  assert.match(html,/disabled=""/);
  assert.doesNotMatch(html,/<li>\[ \]/);
});


test('site-owned heading aliases remain inside headings without duplication', () => {
  const constructor = renderMarkdown('## Constructor', context);
  assert.equal(constructor.toc[0].id, 'constructor');
  assert.doesNotMatch(constructor.html, /legacy-anchor/);
  const ctx={...context,config:{...config,headingAliases:{'/articles/example/':{'new-heading':'old-heading'}}}};
  assert.match(renderMarkdown('## New heading',ctx).html,/<h2[^>]*><span id="old-heading"/);
  assert.equal([...renderMarkdown('# Existing {#old-heading}\n\n## New heading',ctx).html.matchAll(/id="old-heading"/g)].length,1);
});


test('non-default language case is preserved in URLs and translation links', async () => {
  const site = await loadSite({root: repository});
  const source = site.documents.find(doc => doc.relativePath === 'articles/welcome/index.md')!;
  const translation = source.translations.find(doc => doc.lang === 'zh-CN')!;
  assert.equal(translation.url, '/zh-CN/articles/welcome/');
  assert.ok(site.sections.some(doc => doc.url === '/zh-CN/articles/'));
  assert.ok([...site.documents, ...site.sections].every(doc => !doc.url.startsWith('/zh-cn/')));
});

test('draft translations resolve tag and category IDs against the effective language index', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'wondershine-terms-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = path.join(root, 'content/articles');
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(root, 'config.toml'), 'default_language="en"\n[languages.fr]\n');
  await writeFile(path.join(root, 'data.toml'), 'post.tags=["design"]\npost.categories=[{id="notes",name="Notes"}]\n');
  await writeFile(path.join(folder, 'story.fr.md'), '+++\ndate=2020-01-01\ndraft=true\n[taxonomies]\ntags=["design"]\ncategories=["notes"]\nseries=["custom"]\n+++\n');
  await loadSite({ root });
  for (const [kind, id] of [['tags', 'design'], ['categories', 'notes']]) {
    await writeFile(path.join(root, 'data.fr.toml'), 'post.' + kind + '=[]\n');
    await assert.rejects(loadSite({ root }), error => error instanceof Error &&
      error.message.includes('taxonomies.' + kind) && error.message.includes(id) && error.message.includes('content/articles/story.fr.md'));
  }
});
