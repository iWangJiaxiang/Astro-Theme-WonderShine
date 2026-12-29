import assert from 'node:assert/strict';
import sharp from 'sharp';
import { appendFile, mkdtemp, cp, readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
const root=process.cwd(), temporary=await mkdtemp(path.join(tmpdir(),'wondershine-package-'));
function run(args, cwd = root, env = process.env) {
  const result = spawnSync('npm', args, { cwd, env, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: 240000 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result.stdout;
}
try {
 // npm pack runs prepack. Seed its cleanup probes without building twice.
 await mkdir('packages/theme/dist', { recursive: true });
 await mkdir('packages/theme/assets/dist', { recursive: true });
 await writeFile('packages/theme/dist/stale-build-probe.mjs', 'export const stale = true;');
 await writeFile('packages/theme/assets/dist/stale-build-probe.css', 'body { color: red; }');
 const [packed]=JSON.parse(run(['pack','./packages/theme','--pack-destination',temporary,'--json']));
 const [cli] = JSON.parse(run(['pack', './packages/cli', '--pack-destination', temporary, '--json']));
 assert.equal(cli.version, packed.version);
 const names=packed.files.map(f=>f.path);
 assert.ok(!names.some(name=>name.includes('stale-build-probe')), 'prepack must remove stale generated output');
 for(const name of ['integration.mjs','dist/assets.mjs','assets/dist/css/global.css','defaults/config.toml','locales/theme.toml','src/pages/[...path].astro'])assert.ok(names.includes(name),name);
 assert.ok(!names.some(name=>/^(?:examples|apps|tests|content)\//.test(name)));
 for (const sheet of ['base', 'fancybox', 'global', 'index', 'post', 'about', 'archive', 'equipment', 'friend', 'collection', 'taxonomy', 'wechat', '404']) {
   assert.ok(packed.files.some(file => file.path === `assets/dist/css/${sheet}.css` && file.size > 0), sheet);
 }
 const site=path.join(temporary,'site');
 await cp('examples/starter',site,{recursive:true,filter:file=>!/(?:^|\/)(?:node_modules|dist|\.astro|\.astro-assets)(?:\/|$)/.test(file)});
 const p=JSON.parse(await readFile(path.join(site,'package.json'),'utf8'));
 p.dependencies['@wondershine/cli'] = 'file:' + path.join(temporary, cli.filename);
 p.dependencies['@wondershine/theme']='file:'+path.join(temporary,packed.filename);
 await writeFile(path.join(site,'package.json'),JSON.stringify(p,null,2));
 run(['install','--no-audit','--no-fund','--fetch-retries=1','--fetch-timeout=30000'],site);
 // Use the installed binary so a template omitted from the npm archive fails here.
 const initCi = ['exec', '--offline', '--', 'wondershine', 'ci', 'init', '--platform'];
 for (const [platform, target] of [
   ['github', '.github/workflows/wondershine.yml'],
   ['gitlab', '.gitlab-ci.yml'],
   ['cnb', '.cnb.yml'],
   ['forgejo', '.forgejo/workflows/wondershine.yml'],
   ['jenkins', 'Jenkinsfile'],
 ]) {
   const preview = run([...initCi, platform, '--print'], site);
   assert.match(preview, /npm ci[\s\S]+npx --no-install wondershine verify/);
   run([...initCi, platform], site);
   assert.equal(await readFile(path.join(site, target), 'utf8'), preview);
 }
 const customConfig = path.join(site, '.cnb.yml');
 await writeFile(customConfig, '# custom pipeline\n');
 assert.throws(() => run([...initCi, 'cnb'], site), /Refusing to overwrite/);
 assert.equal(await readFile(customConfig, 'utf8'), '# custom pipeline\n');

 // Validate the published CLI against the installed theme, with no example threads.
 const threadPath = 'threads/11111111-2222-4333-8444-555555555555/';
 const threads = path.join(site, 'content', threadPath);
 await rm(threads, { recursive: true });
 // Retired providers cannot enable analytics or delay a redirect on an upgraded site.
 await appendFile(path.join(site, 'config.toml'), `
[extra.site.analytics.umami]
enable = true
js = "/unused-tracker.js"
id = "inactive"
[extra.site.analytics.clarity]
enable = true
id = "legacy"
`);
 await appendFile(path.join(site, 'data.toml'), `
[shortlinks]
track_opens = true
aliases = { utm_source = "src" }
channels = [{ name = "WeChat", code = "wx", source = "wechat", medium = "social" }]
links = [{ name = "Install", code = "app", enabled = true, mode = "standard", url = "https://app.example.com/get?id=123&utm_campaign=old#install", utm = { utm_campaign = "spring" } }]
`);
 console.log(run(['run', 'verify'], site).trim().split('\n').at(-1));
 const destination = 'https://app.example.com/get?id=123&utm_campaign=spring&utm_source=wechat&utm_medium=social&utm_content=app-wx-link#install';
 const redirects = await readFile(path.join(site, 'dist/_redirects'), 'utf8');
 assert.ok(redirects.includes('/s/app/wx/ ' + destination + ' 302'));
 const fallback = await readFile(path.join(site, 'dist/s/app/wx/index.html'), 'utf8');
 assert.match(fallback, /location\.replace/);
 assert.doesNotMatch(fallback, /data-event=|data-website=/);
 const landing = await readFile(path.join(site, 'dist/articles/welcome/index.html'), 'utf8');
 assert.match(landing, /window\.wondershineCampaign/);
 assert.doesNotMatch(landing, /data-analytics-events|unused-tracker\.js|clarity\.ms/);
 // The same check must fail on a missing fragment and identify its source.
 await appendFile(path.join(site, 'dist/index.html'), '<a href="/#missing-cli-anchor">broken</a>');
 const invalid = spawnSync('npm', ['run', 'check:site'], { cwd: site, encoding: 'utf8', timeout: 60000 });
 assert.ifError(invalid.error);
 assert.equal(invalid.status, 1, invalid.stdout + invalid.stderr);
 assert.match(invalid.stderr, /\/ -> \/#missing-cli-anchor/);
 await cp('examples/starter/content/threads', path.join(site, 'content/threads'), { recursive: true });

 await appendFile(path.join(site, 'config.toml'), [
   '', '[extra.comments]', 'enable = true', '[extra.comments.twikoo]', 'env_id = "https://comments.invalid"',
   '[extra.comments.barrage]', 'enable = true', '[extra.locale.zh-CN.comments]', 'system = "legacy"', '',
 ].join('\n'));
 // Exercise the installed theme with a custom page segment and asymmetric language sizes.
 for (const [file, settings] of [
   ['timeline/_index.md', 'paginate_by = 1\npaginate_path = "p"'],
   ['timeline/_index.zh-CN.md', 'paginate_by = 1'],
   ['topics/t_design/index.md', 'paginate_by = 1'],
   ['collections/field-notes/_index.md', 'paginate_by = 1'],
 ]) {
   const source = path.join(site, 'content', file);
   const content = await readFile(source, 'utf8');
   await writeFile(source, content.replace('+++\n', '+++\n' + settings + '\n'));
 }
 await writeFile(path.join(site, 'content/articles/older.md'), [
   '+++', 'title = "Earlier article"', 'date = "2020-01-01"', '[extra]', 'topics = ["t_design"]', '+++', 'Older text.',
 ].join('\n'));
 const sourcePath = 'src/assets/equipments/keyboard.webp';
 await mkdir(path.dirname(path.join(site, sourcePath)), { recursive: true });
 await cp(path.join('examples/demo', sourcePath), path.join(site, sourcePath));
 await cp('examples/demo/content/pages/equipment.md', path.join(site, 'content/pages/equipment.md'));
 await appendFile(path.join(site, 'data.toml'), [
   '', '[[equipment.groups]]', 'name = "Devices"',
   '[[equipment.groups.items]]', 'name = "Keyboard"', `img = "${sourcePath}"`, '',
 ].join('\n'));
 // The optional EdgeOne configuration must still build a static site without
 // the adapter installed. Reuse it for the server build below.
 await cp('examples/edgeone/astro.config.mjs', path.join(site, 'edgeone.mjs'));
 await writeFile(path.join(site, 'astro.config.mjs'), "export { default } from './edgeone.mjs';\n");
 run(['run','build'],site);
 const builtPage = route => readFile(path.join(site, 'dist', route, 'index.html'), 'utf8');
 assert.match(await builtPage('articles/welcome'), /href="\/js\/abstract\/local\.js"/);
 assert.doesNotMatch(await builtPage('articles/older'), /href="\/js\/abstract\/local\.js"/);
 assert.doesNotMatch(await builtPage('collections/field-notes/first'), /(?:href|src)="\/js\/abstract\//);
 const equipment = await builtPage('equipment');
 const [keyboard] = equipment.match(/<picture\b[^>]*equipment-item-content-item-image[^>]*>[\s\S]*?<\/picture>/g) || [];
 const avif = keyboard?.match(/<source\b(?=[^>]*type="image\/avif")[^>]*srcset="([^"]+)"/)?.[1];
 const webp = keyboard?.match(/<img\b[^>]*src="([^"]+)"/)?.[1];
 assert.match(avif ?? '', /^\/_astro\/.+\.avif$/);
 assert.match(webp ?? '', /^\/_astro\/.+\.webp$/);
 assert.match(keyboard, /<source[^>]+><img[^>]*alt="Keyboard"/);
 assert.match(keyboard, /loading="lazy"/);
 assert.match(keyboard, /decoding="async"/);
 for (const [url, format] of [[avif, 'heif'], [webp, 'webp']]) {
   assert.equal((await sharp(path.join(site, 'dist', url)).metadata()).format, format, url);
 }
 const filtered = await builtPage('timeline/filter/article/p/2/');
 assert.match(filtered, /class="timeline-title"[^>]*>\s*<a href="\/articles\/older\/"/);
 assert.equal((filtered.match(/class="timeline-event"/g) || []).length, 1);
 assert.match(filtered, /rel="canonical" href="[^"]*\/timeline\/filter\/article\/p\/2\/"/);
 assert.match(filtered, /href="\/timeline\/filter\/article\/" rel="prev"/);
 assert.doesNotMatch(filtered, /rel="alternate" hreflang="zh-CN"/);
 const timelinePage = await builtPage('timeline/p/2/');
 assert.match(timelinePage, /hreflang="zh-CN" href="[^"]*\/zh-CN\/timeline\/page\/2\/"/);
 const topicPage = await builtPage('topics/t-design/filter/article/');
 assert.match(topicPage, /2 entries/);
 assert.match(topicPage, /data-kind="article"/);
 assert.doesNotMatch(topicPage, /class="timeline-event" data-kind="thread"/);
 assert.match(await builtPage('timeline/filter/article/p/1/'), /content="0;url=\/timeline\/filter\/article\/"/);
 await assert.rejects(builtPage('collections/field-notes/page/1/'), {code: 'ENOENT'});
 const thread = await readFile(path.join(site, 'dist', threadPath, 'index.html'), 'utf8');
 assert.ok(thread.includes('data-comment-path="/' + threadPath + '"'));
 for (const marker of ['id="twikoo-wrap"', 'id="comment-barrage-template"', 'src="/js/comment/twikoo.js"']) {
   assert.ok(thread.includes(marker), marker);
 }
 const translatedArticle = await readFile(path.join(site, 'dist/zh-CN/articles/welcome/index.html'), 'utf8');
 assert.doesNotMatch(translatedArticle, /id="(?:post-comment|newcomm|to_comment|comment-barrage-template)"/);

 for(const page of ['index.html','zh-CN/index.html','articles/welcome/index.html','zh-CN/articles/welcome/index.html','threads/11111111-2222-4333-8444-555555555555/index.html','collections/field-notes/first/index.html','sitemap.xml'])assert.ok((await readFile(path.join(site,'dist',page))).length,page);
 for (const asset of ['twikoo/twikoo.all.min.js', 'jquery/jquery-3.7.1.min.js', 'katex/fonts/KaTeX_Main-Regular.woff2', 'prism/themes/prism-one-dark.css', 'aplayer/Meting2.min.js']) {
   assert.ok((await readFile(path.join(site, 'dist/libs', asset))).length, asset);
 }
 const robots = await readFile(path.join(site, 'dist/robots.txt'), 'utf8');
 const sitemap = await readFile(path.join(site, 'dist/sitemap.xml'), 'utf8');
 const sitemapUrl = new URL(robots.match(/^Sitemap: (.+)$/m)?.[1]);
 assert.equal(sitemapUrl.pathname, '/sitemap.xml');
 assert.ok(sitemap.includes(`<loc>${sitemapUrl.origin}/</loc>`));
 const html=await readFile(path.join(site,'dist/index.html'),'utf8');
 const localized=await readFile(path.join(site,'dist/zh-CN/index.html'),'utf8');
 for (const [page, prefix] of [[html, ''], [localized, '/zh-CN']]) {
   const language = prefix ? 'zh-CN' : 'en';
   const articles = '/_wondershine/articles/' + language + '.json';
   assert.ok(page.includes('var ASTRO_ARTICLES=' + JSON.stringify(articles)));
   const urls = JSON.parse(await readFile(path.join(site, 'dist', articles), 'utf8'));
   assert.ok(urls.includes(prefix + '/articles/welcome/'));
   const months = [...page.matchAll(/class="card-archive-list-link" href="([^"#]+)#(\d{4}-\d{2})"/g)];
   assert.ok(months.length, 'the installed theme links from the month list to its archive');
   for (const [, archive, month] of months) {
     assert.ok(archive.startsWith(prefix + '/articles/'), archive);
     const content = await readFile(path.join(site, 'dist', archive, 'index.html'), 'utf8');
     assert.equal(content.split('id="' + month + '"').length - 1, 1, archive + '#' + month);
   }
   const link = page.match(/<a class="footer-bar-link" href="([^"]+)">(?:Subscribe|订阅)<\/a>/);
   assert.equal(link?.[1], prefix + '/rss.xml');
   assert.match(await readFile(path.join(site, 'dist', link[1]), 'utf8'), /<rss version="2.0"/);
 }
 assert.match(html,/class="home-carousel"[\s\S]+id="home-threads-title"/);
 assert.match(localized,/class="home-carousel"[\s\S]+id="home-threads-title"/);
 assert.match(html,/id="home-threads-title"[^>]*>.*?Recent threads<\/h2>/);
 assert.match(localized,/id="home-threads-title"[^>]*>.*?最近动态<\/h2>/);
 assert.doesNotMatch(html,/blog\.jiaxiang\.wang|89889813571729408/);
 const dataFile = path.join(site, 'data.toml');
 const equipmentData = await readFile(dataFile, 'utf8');
 const { publishSite, isEdgeOneCacheablePath } = await import(pathToFileURL(path.join(site, 'node_modules/@wondershine/theme/dist/publish.mjs')));
 for (const invalidPath of ['src/assets/equipments/missing.webp', '/img/equipments/keyboard.webp']) {
   await writeFile(dataFile, equipmentData.replace(sourcePath, invalidPath));
   const build = spawnSync('npm', ['run', 'build'], { cwd: site, encoding: 'utf8', timeout: 240000 });
   assert.ifError(build.error);
   assert.equal(build.status, 1);
   assert.ok((build.stdout + build.stderr).includes(`Equipment image "${invalidPath}" not found`));
   const emptyStore = new Map();
   await assert.rejects(publishSite({ root: site, store: emptyStore }), /Equipment image .* not found/);
   assert.equal(emptyStore.size, 0);
 }

 // Exercise the packed adapter without a production account or network reads.
 await writeFile(dataFile, equipmentData.replace('[shortlinks]', '[shortlinks]\nforward = "id,ref"'));
 run(['install', '--no-save', '--no-audit', '--no-fund', '@edgeone/astro@1.2.0'], site);
 const fixture = path.join(site, 'fixture.mjs');
 await writeFile(fixture, `
   export function getStore(name) {
     if (name !== 'wondershine-blog') throw new Error('Unexpected store');
     return {
       async get(key, options) {
         if (key === 'current' && options.consistency !== 'strong') throw new Error('Stale pointer');
         globalThis.blogReads.push(key);
         const value = globalThis.blogStore.get(key);
         if (value == null) return null;
         return options.type === 'stream' ? new Response(value).body : value;
       },
     };
   }
 `);
 await writeFile(path.join(site, 'astro.config.mjs'), `
   import config from './edgeone.mjs';
   export default {
     ...config,
     vite: { resolve: { alias: { '@edgeone/pages-blob': ${JSON.stringify(fixture)} } } },
   };
 `);
 run(['run', 'build'], site, { ...process.env, WONDERSHINE_MODE: 'server' });
 const { default: handle } = await import(pathToFileURL(path.join(site, '.edgeone/cloud-functions/ssr-node/handler.js')));
 const request = (url, headers = {}) => handle({ url, method: 'GET', headers: { host: 'blog.example', ...headers } });
 const store = new Map();
 globalThis.blogStore = store;
 globalThis.blogReads = [];
 const unavailable = await request('/');
 assert.equal(unavailable.status, 503);
 assert.equal(unavailable.headers.get('cache-control'), 'no-store');
 const options = { root: site, store, isCacheable: isEdgeOneCacheablePath };
 const draft = path.join(site, 'content/articles/hidden.md');
 await writeFile(draft, '+++\ndate = "2020-01-01"\ndraft = true\n+++\nUnpublished text');
 const bundle = path.join(site, 'content/articles/welcome');
 const uploads = path.join(site, 'public/uploads');
 await mkdir(uploads, { recursive: true });
 await writeFile(path.join(bundle, 'style.css'), 'p { color: blue; }');
 await writeFile(path.join(bundle, 'main.js'), '/* bundle */');
 await writeFile(path.join(bundle, 'module.mjs'), 'export default 1;');
 await writeFile(path.join(uploads, 'main.js'), '/* bundle */');
 const preview = path.join(uploads, 'preview[1].txt');
 await writeFile(preview, 'First preview');
 await publishSite(options);
 const uncached = await request('/uploads/preview[1].txt');
 assert.equal(uncached.status, 200);
 assert.equal(uncached.headers.get('cache-control'), 'no-store');
 assert.equal(uncached.headers.get('eo-cdn-cache-control'), 'no-store');
 assert.equal(await uncached.text(), 'First preview');
 const campaign = await request('/s/app/wx/?id=456&ref=A%26B&utm_campaign=untrusted&other=ignored');
 assert.equal(campaign.status, 302);
 assert.equal(campaign.headers.get('location'), destination.replace('#install', '&ref=A%26B#install'));
 assert.equal(campaign.headers.get('cache-control'), 'no-store');
 assert.equal((await request('/s/app/wx/')).headers.get('location'), destination);
 assert.equal((await request('/s/app/unknown/')).status, 404);
 for (const [url, expectedType] of [
   ['/articles/welcome/style.css', /^text\/css\b/],
   ['/articles/welcome/main.js', /^(text|application)\/javascript\b/],
   ['/zh-CN/articles/welcome/module.mjs', /^(text|application)\/javascript\b/],
   ['/uploads/main.js', /^application\/octet-stream\b/],
 ]) {
   const response = await request(url);
   assert.equal(response.status, 200, url);
   assert.equal(response.headers.get('x-content-type-options'), 'nosniff', url);
   assert.match(response.headers.get('content-type'), expectedType, url);
 }
 const sitemapResponse = await request('/sitemap.xml');
 assert.match(await sitemapResponse.text(), /<urlset/);
 const tag = sitemapResponse.headers.get('etag');
 assert.ok(tag);
 globalThis.blogReads.length = 0;
 assert.equal((await request('/sitemap.xml', { 'if-none-match': tag })).status, 304);
 assert.deepEqual(globalThis.blogReads, ['current']);
 const home = await request('/');
 assert.equal(home.status, 200);
 assert.match(home.headers.get('eo-cdn-cache-control'), /s-maxage=300, stale-while-revalidate=600/);
 assert.match(await home.text(), /A small place for big ideas/);
 assert.equal((await request('/articles/hidden/')).status, 404);
 assert.doesNotMatch(store.get('indexes/' + store.get('current')), /Unpublished text/);
 globalThis.blogReads.length = 0;
 const head = await handle({ url: '/articles/older/', method: 'HEAD', headers: { host: 'blog.example' } });
 assert.equal(head.status, 200);
 assert.match(head.headers.get('content-type'), /text\/html/);
 assert.equal(await head.text(), '');
 assert.deepEqual(globalThis.blogReads, ['current']);
 const variant = await request('/?utm_source=example');
 assert.equal(variant.headers.get('eo-cdn-cache-control'), 'no-store');
 for (let visit = 0; visit < 2; visit++) {
   const article = await (await request('/articles/older/')).text();
   assert.match(article, /Older text/);
   assert.doesNotMatch(article, /href="\/js\/abstract\/local\.js"/);
 }
 assert.equal(globalThis.blogReads.filter(key => key.startsWith('bodies/')).length, 1);
 assert.match(await (await request('/articles/welcome/')).text(), /href="\/js\/abstract\/local\.js"/);
 // Older publishers could leave a queue that EdgeOne would never confirm.
 const legacy = JSON.parse(store.get('publish-state'));
 legacy.pending = ['/notes/*', '/old:entry/', '/uploads/preview[1].txt'];
 store.set('publish-state', JSON.stringify(legacy));
 const unchanged = await publishSite({
   ...options,
   invalidate() { assert.fail('Uncacheable paths should not trigger a purge'); },
 });
 assert.deepEqual(JSON.parse(store.get('publish-state')).pending, []);
 assert.equal(unchanged.rendered, 0);
 assert.equal(unchanged.uploaded, 0);
 const oldUpload = path.join(site, 'static/uploads/main.js');
 await mkdir(path.dirname(oldUpload), { recursive: true });
 await writeFile(oldUpload, '/* static copy */');
 await assert.rejects(publishSite(options), /Static file shadows published file \/uploads\/main\.js/);
 assert.equal(store.get('current'), unchanged.revision);
 await rm(oldUpload);
 await writeFile(preview, 'Second preview');
 await appendFile(path.join(site, 'content/articles/older.md'), '\n\n<!-- more -->\n\nUpdated after deployment.');
 const first = store.get('current');
 const broken = {
   get: key => store.get(key),
   set() { throw new Error('storage unavailable'); },
 };
 await assert.rejects(publishSite({ ...options, store: broken }), /storage unavailable/);
 assert.equal(store.get('current'), first);
 await assert.rejects(publishSite({ ...options, invalidate() { throw new Error('purge failed'); } }), /purge failed/);
 const retry = await publishSite({
   ...options,
   invalidate(paths) {
     assert.ok(paths.includes('/articles/older/'));
     assert.ok(paths.includes('/'));
     assert.ok(!paths.includes('/uploads/preview[1].txt'));
     assert.ok(!paths.includes('/zh-CN/'));
   },
 });
 assert.equal(retry.uploaded, 0);
 assert.equal(await (await request('/uploads/preview[1].txt')).text(), 'Second preview');
 assert.match(await (await request('/articles/older/')).text(), /Updated after deployment/);

 // A folder can group visible chapters without publishing its own page or metadata.
 const folder = path.join(site, 'content/collections/field-notes/part');
 await mkdir(folder);
 await writeFile(path.join(folder, '_index.md'), [
   '+++', 'title = "Part one"', 'render = false', 'description = "Private folder data"', '+++', 'Hidden folder text',
 ].join('\n'));
 await writeFile(path.join(folder, 'chapter.md'), '+++\ntitle = "Public chapter"\n+++\nChapter text');
 await writeFile(path.join(folder, 'private.txt'), 'Private folder data');
 const referenced = path.join(site, 'content/articles/older.md');
 const threadSource = path.join(threads, 'index.md');
 const source = await readFile(threadSource, 'utf8');
 await writeFile(threadSource, source.replace('articles/welcome/index.md', 'articles/older.md'));
 await publishSite({ ...options, invalidate(paths) {
   assert.ok(paths.includes('/collections/field-notes/'));
 } });
 assert.match(await (await request('/collections/field-notes/')).text(), /Public chapter/);
 assert.equal((await request('/collections/field-notes/part/')).status, 404);
 assert.equal((await request('/collections/field-notes/part/private.txt')).status, 404);
 assert.doesNotMatch(store.get('indexes/' + store.get('current')), /Private folder data|Hidden folder text/);
 const threadWithPreview = await (await request('/' + threadPath)).text();
 assert.match(threadWithPreview, /Earlier article/);
 assert.match(threadWithPreview, /Older text/);
 assert.doesNotMatch(threadWithPreview, /Updated after deployment/);
 // Withdrawing the article must invalidate every cached copy of its reference.
 const articleSource = await readFile(referenced, 'utf8');
 await writeFile(referenced, articleSource.replace('+++\n', '+++\ndraft = true\n'));
 await publishSite({ ...options, invalidate(paths) {
   assert.ok(paths.includes('/' + threadPath));
   assert.ok(paths.includes('/threads/'));
   assert.ok(paths.includes('/collections/field-notes/part/chapter/'));
   assert.ok(!paths.includes('/zh-CN/'));
 } });
 assert.doesNotMatch(await (await request('/' + threadPath)).text(), /Earlier article/);
 // The custom snippet is the only script activated alongside the old settings.
 await appendFile(path.join(site, 'config.toml'), `
[extra.site.analytics.custom]
enable = true
shortlinks = true
script = '<script src="/local-stats.js" defer></script>'
`);
 await publishSite(options);
 const trackedArticle = await (await request('/' + threadPath)).text();
 assert.match(trackedArticle, /src="\/local-stats\.js"/);
 assert.match(trackedArticle, /data-analytics-events/);
 assert.doesNotMatch(trackedArticle, /unused-tracker\.js|clarity\.ms/);
 const tracked = await request('/s/app/wx/qr/?id=456&ref=test');
 assert.equal(tracked.status, 200);
 assert.equal(tracked.headers.get('cache-control'), 'no-store');
 const trackingPage = await tracked.text();
 assert.match(trackingPage, /data-event=/);
 assert.match(trackingPage, /src="\/local-stats\.js"/);
 assert.match(trackingPage, /ref=test#install/);
 assert.doesNotMatch(trackingPage, /unused-tracker\.js|data-website=|id=456/);
 const linkData = await readFile(dataFile, 'utf8');
 await writeFile(dataFile, linkData.replace('app.example.com/get', 'app.example.com/download'));
 await publishSite({ ...options, invalidate(paths) {
   assert.ok(!paths.includes('/'));
   assert.ok(!paths.includes('/s/app/wx/'));
 } });
 assert.match(await (await request('/s/app/wx/')).text(), /app\.example\.com\/download/);

 // A template-only update must wait for deployment and purge old HTML even
 // when the index is identical. Retry just the unconfirmed batches.
 const current = store.get('current');
 const beforeDeployment = store.get('publish-state');
 const automatic = { ...options, deployment: { id: 'new-template', confirmed: false } };
 await assert.rejects(publishSite(automatic), /Deploy the updated site first/);
 assert.equal(store.get('publish-state'), beforeDeployment);
 const confirmed = [];
 await assert.rejects(publishSite({
   ...options, deployment: { id: 'new-template', confirmed: true }, invalidateBatchSize: 2,
   invalidate(paths) {
     if (confirmed.length) throw new Error('second batch failed');
     confirmed.push(...paths);
   },
 }), /second batch failed/);
 assert.equal(confirmed.length, 2);
 const pending = JSON.parse(store.get('publish-state')).pending;
 assert.ok(pending.length > 0);
 assert.ok(confirmed.every(url => !pending.includes(url)));
 assert.ok([...confirmed, ...pending].includes('/'));
 assert.ok(!pending.includes('/sitemap.xml'));
 const resumed = await publishSite({ ...automatic, invalidate(paths) { assert.deepEqual(paths, pending); } });
 assert.equal(resumed.invalidated, pending.length);
 assert.equal(resumed.revision, current);
 assert.equal(resumed.uploaded, 0);
 assert.deepEqual(JSON.parse(store.get('publish-state')).pending, []);
 delete globalThis.blogStore;
 delete globalThis.blogReads;

 await mkdir('temp',{recursive:true});await cp(path.join(temporary,packed.filename),path.join('temp',packed.filename));
 await cp(path.join(temporary, cli.filename), path.join('temp', cli.filename));
 console.log(JSON.stringify({cli:cli.filename,package:packed.filename,files:names.length,bytes:packed.size,installedBuild:'passed',languages:['en','zh-CN']},null,2));
} finally { await rm(temporary,{recursive:true,force:true}); }
