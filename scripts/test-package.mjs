import assert from 'node:assert/strict';
import { mkdtemp, cp, readFile, writeFile, appendFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const root=process.cwd(), temporary=await mkdtemp(path.join(tmpdir(),'wondershine-package-'));
function run(args,cwd=root){const r=spawnSync('npm',args,{cwd,encoding:'utf8',maxBuffer:32*1024*1024,timeout:240000});assert.ifError(r.error);assert.equal(r.status,0,r.stdout+r.stderr);return r.stdout;}
try {
 run(['run','build:theme']);
 await writeFile('packages/theme/dist/stale-build-probe.mjs', 'export const stale = true;');
 await writeFile('packages/theme/assets/dist/stale-build-probe.css', 'body { color: red; }');
 const [packed]=JSON.parse(run(['pack','./packages/theme','--pack-destination',temporary,'--json']));
 const names=packed.files.map(f=>f.path);
 assert.ok(!names.some(name=>name.includes('stale-build-probe')), 'prepack must remove stale generated output');
 for(const name of ['integration.mjs','dist/assets.mjs','assets/dist/css/global.css','defaults/config.toml','locales/theme.toml','src/pages/[...path].astro'])assert.ok(names.includes(name),name);
 assert.ok(!names.some(name=>/^(?:examples|apps|tests|content)\//.test(name)));
 const site=path.join(temporary,'site');
 await cp('examples/starter',site,{recursive:true,filter:file=>!/(?:^|\/)(?:node_modules|dist|\.astro|\.astro-assets)(?:\/|$)/.test(file)});
 const p=JSON.parse(await readFile(path.join(site,'package.json'),'utf8'));
 p.dependencies['@wondershine/theme']='file:'+path.join(temporary,packed.filename);
 await writeFile(path.join(site,'package.json'),JSON.stringify(p,null,2));
 run(['install','--no-audit','--no-fund','--fetch-retries=1','--fetch-timeout=30000'],site);
 await writeFile(path.join(site,'content/articles/summary-check.md'), '+++\ntitle="Summary check"\ndate=2025-01-01\ntaxonomies.tags=["New term"]\n+++\nA & B\n\nSecond paragraph. <span hidden>Hidden detail</span>');
 await appendFile(path.join(site,'config.toml'), '\n[[taxonomies]]\nname="series"\ndisplay_name="Book series"\n[[languages.zh-CN.taxonomies]]\nname="series"\ndisplay_name="丛书"\n');
 for (const suffix of ['', '.zh-CN']) {
   await writeFile(path.join(site,`content/articles/book${suffix}.md`), '+++\ntitle="Book"\ndate=2025-01-01\ntaxonomies.series=["Notes"]\n+++\nBody');
 }
 const futureDirectory = path.join(site,'content/collections/field-notes/scheduled');
 await mkdir(futureDirectory);
 await writeFile(path.join(futureDirectory,'_index.md'), '+++\ntitle="Future group probe"\ndate=2999-01-01\n+++\n');
 run(['run','build'],site);
 const built = page => readFile(path.join(site,'dist',page,'index.html'),'utf8');
 for (const [prefix,label] of [['','Book series'], ['zh-CN/','丛书']]) {
   assert.ok((await built(prefix+'series/notes')).includes(`class="category-bar-more" href="/${prefix}series/">${label}</a>`));
 }
 assert.match(await built('tags'), /href="\/tags\/new-term\/" id="New term"/);
 assert.match(await built('tags/new-term'), /<div class="content">A &amp; B Second paragraph\.<\/div>/);
 assert.doesNotMatch(await built('collections/field-notes'), /Future group probe/);
 for(const page of ['index.html','zh-CN/index.html','articles/welcome/index.html','zh-CN/articles/welcome/index.html','threads/11111111-2222-4333-8444-555555555555/index.html','collections/field-notes/first/index.html','sitemap.xml'])assert.ok((await readFile(path.join(site,'dist',page))).length,page);
 const html=await readFile(path.join(site,'dist/index.html'),'utf8');
 const localized=await readFile(path.join(site,'dist/zh-CN/index.html'),'utf8');
 for (const [page, prefix] of [[html, ''], [localized, '/zh-CN']]) {
   const link = page.match(/<a class="footer-bar-link" href="([^"]+)">(?:Subscribe|订阅)<\/a>/);
   assert.equal(link?.[1], prefix + '/rss.xml');
   assert.match(await readFile(path.join(site, 'dist', link[1]), 'utf8'), /<rss version="2.0"/);
 }
 assert.match(html,/class="home-carousel"[\s\S]+id="home-threads-title"/);
 assert.match(localized,/class="home-carousel"[\s\S]+id="home-threads-title"/);
 assert.match(html,/id="home-threads-title"[^>]*>.*?Recent threads<\/h2>/);
 assert.match(localized,/id="home-threads-title"[^>]*>.*?最近动态<\/h2>/);
 assert.doesNotMatch(html,/blog\.jiaxiang\.wang|89889813571729408/);
 await mkdir('temp',{recursive:true});await cp(path.join(temporary,packed.filename),path.join('temp',packed.filename));
 console.log(JSON.stringify({package:packed.filename,files:names.length,bytes:packed.size,installedBuild:'passed',languages:['en','zh-CN']},null,2));
} finally { await rm(temporary,{recursive:true,force:true}); }
