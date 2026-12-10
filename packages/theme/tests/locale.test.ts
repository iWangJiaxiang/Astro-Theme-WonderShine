import assert from 'node:assert/strict';
import test from 'node:test';
import {localizeConfig,localizeData,localizeUrl,languageDestinations,t} from '../src/lib/locale';
import type {Site,Document} from '../src/lib/types';

function document(overrides:Partial<Document>={}):Document {
  return {id:'source',relativePath:'articles/custom/index.md',path:'/custom/',url:'/custom/',lang:'zh-CN',title:'原文',description:'',draft:false,extra:{},taxonomies:{},body:'',html:'',toc:[],aliases:[],translations:[],kind:'article',slug:'custom',weight:0,render:true,transparent:false,paginateBy:0,ancestors:[],frontmatter:{},assets:[],wordCount:0,readingTime:0,...overrides};
}
function site(overrides:Partial<Site>={}):Site {
  return {root:'/nonexistent-isolated-site',config:{title:'中文站',default_language:'zh-CN',languages:{en:{title:'English site'}},extra:{site:{author:{name:'作者'}},locale:{en:{site:{author:{name:'Author'}}}}}},data:{menu:{nav_menu:[{name:'默认'}]}},localizedData:{en:{menu:{nav_menu:[{name:'Isolated fixture'}]}}},documents:[],sections:[],languages:['zh-CN','en'],defaultLanguage:'zh-CN',assets:[],...overrides};
}
test('language config merges defaults and locale properties without mutating source',()=>{
  const source = site();
  source.config.languages.en.extra = { site: { logo: '/english.svg', author: { name: 'Language default' } } };
  const english = localizeConfig(source, 'en');
  assert.equal(english.extra.site.logo, '/english.svg');
  assert.equal(english.title,'English site');assert.equal(english.extra.site.author.name,'Author');
  assert.ok(english.extra.site.logo);assert.ok(english.extra.post.abstract);
  assert.equal(source.config.extra.site.author.name,'作者');
});
test('language data uses the loaded site snapshot rather than the current repository',()=>{
  const source=site();assert.equal(localizeData(source,'en'),source.localizedData.en);
});
test('custom translated paths preserve query and fragment while assets remain unchanged',()=>{
  const original=document(),translation=document({id:'translation',url:'/en/custom-translated/',path:'/en/custom-translated/',lang:'en'});
  original.translations=[translation];const source=site({documents:[original,translation]});
  assert.equal(localizeUrl('/custom/?q=a#heading','en',source),'/en/custom-translated/?q=a#heading');
  assert.equal(localizeUrl('/img/cover.webp','en',source),'/img/cover.webp');
  assert.equal(localizeUrl('https://example.org','en',source),'https://example.org');
  assert.equal(localizeUrl('/','en',source),'/en/');
});
test('language menu falls back to home for missing or unpublished translations',()=>{
  const original=document();original.translations=[document({lang:'en',draft:true,url:'/en/private/'})];
  const destinations=languageDestinations(site(),'zh-CN',original);
  assert.equal(destinations[0].url,'/custom/');assert.equal(destinations[0].current,true);
  assert.equal(destinations[1].url,'/en/');assert.equal(destinations[1].translated,false);
});
test('language links never expose future, hidden or disabled activity translations',()=>{
  for(const overrides of [{date:'2999-01-01'}, {render:false}, {kind:'thread' as const}]) {
    const original=document(), translation=document({id:'translation',lang:'en',url:'/en/private/',...overrides});
    original.translations=[translation];
    const source=site({documents:[original,translation]});
    assert.equal(localizeUrl('/custom/','en',source),'/custom/');
    assert.equal(languageDestinations(source,'zh-CN',original)[1].url,'/en/');
    assert.equal(languageDestinations(source,'en',translation)[1].translated,false);
  }
});
test('taxonomy navigation uses public translated terms and their generated slugs',()=>{
  const translated=document({lang:'en',taxonomies:{tags:['Chinese 中文']}});
  const source=site({documents:[translated]});
  assert.equal(localizeUrl('/tags/chinese-zhong-wen/', 'en', source), '/tags/chinese-zhong-wen/');
  source.config.languages.en.taxonomies = [{ name: 'tags' }];
  assert.equal(localizeUrl('/tags/chinese-zhong-wen/other/', 'en', source), '/tags/chinese-zhong-wen/other/');
  assert.equal(localizeUrl('/tags/chinese-zhong-wen/','en',source),'/en/tags/chinese-zhong-wen/');
  source.config.languages.en.taxonomies[0].paginate_by = 1;
  source.documents.push(document({ lang: 'en', url: '/en/second/', taxonomies: translated.taxonomies }));
  assert.equal(localizeUrl('/tags/chinese-zhong-wen/page/2/?q=1', 'en', source), '/en/tags/chinese-zhong-wen/page/2/?q=1');
  assert.equal(localizeUrl('/tags/chinese-zhong-wen/page/3/', 'en', source), '/tags/chinese-zhong-wen/page/3/');
  source.documents.pop();
  source.config.slugify = { taxonomies: 'safe' };
  source.config.languages.en.taxonomies = [{ name: 'series' }, { name: 'tags' }];
  translated.taxonomies.series = ['100%'];
  assert.equal(localizeUrl('/series/100%/', 'en', source), '/en/series/100%/');
  assert.equal(localizeUrl('/series/100%25/', 'en', source), '/en/series/100%25/');
  translated.date='2999-01-01';
  assert.equal(localizeUrl('/tags/','en',source),'/tags/');
});
test('framework catalog falls back to bundled labels and respects site overrides',()=>{
  const source=site();assert.equal(t('home','zh-CN',source),'返回博客主页');
  source.config.languages.en.translations={theme_home:'Custom home'};
  assert.equal(t('home','en',source),'Custom home');
  assert.match(t('built_with','en',source),/Astro/);
  for (const language of ['zh', 'zh-CN', 'zh-HK']) {
    assert.equal(t('threads', language, source, 'activity'), '动态');
  }
  assert.equal(t('entries','en',source,'activity',1),'entry');
  assert.equal(t('entries','en',source,'activity',2),'entries');
  source.config.languages.en.translations.activity_entries='items in this topic';
  assert.equal(t('entries','en',source,'activity',1),'items in this topic');
});

test('editing a translation catalog invalidates its cached labels',async()=>{
  const fs=await import('node:fs/promises');const os=await import('node:os');const path=await import('node:path');
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'astro-locale-'));
  try{
    const source=site({root});source.config.extra.i18n={catalog_path:'labels.toml'};
    await fs.writeFile(path.join(root,'labels.toml'),'[en]\nhome="Before"\n');
    assert.equal(t('home','en',source),'Before');
    await fs.writeFile(path.join(root,'labels.toml'),'[en]\nhome="Updated label"\n');
    assert.equal(t('home','en',source),'Updated label');
  }finally{await fs.rm(root,{recursive:true,force:true})}
});

test('bundled Chinese and English catalogs expose the same keys and interpolation fields', async () => {
  const { readFile, readdir } = await import('node:fs/promises');
  const { parse } = await import('smol-toml');
  const directory = new URL('../locales/', import.meta.url);
  for (const file of (await readdir(directory)).filter(name => name.endsWith('.toml'))) {
    const catalog = parse(await readFile(new URL(file, directory), 'utf8'));
    const entries = (locale: string) => {
      const labels = catalog[locale];
      assert.ok(labels && typeof labels === 'object' && !Array.isArray(labels), file + ': ' + locale);
      return Object.entries(labels).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => {
        assert.equal(typeof value, 'string', file + ': ' + key);
        return [key, String(value).match(/\$?\{\w+\}/g)?.sort() ?? []];
      });
    };
    assert.deepEqual(entries('en'), entries(catalog['zh-CN'] ? 'zh-CN' : 'zh'), file);
  }
});

test('configured menu links translate generated filters and page segments only when the target exists', () => {
  const timeline = document({kind: 'section', layout: 'timeline', url: '/news/', paginateBy: 1});
  const translated = document({
    kind: 'section', lang: 'en', layout: 'timeline', url: '/en/updates/', paginateBy: 1,
    frontmatter: {paginate_path: 'part'},
  });
  timeline.translations = [translated];
  const documents = [
    document({url: '/first/'}), document({url: '/second/'}), document({url: '/third/'}),
    document({lang: 'en', url: '/en/first/'}), document({lang: 'en', url: '/en/second/'}),
  ];
  const source = site({documents, sections: [timeline, translated]});
  assert.equal(localizeUrl('/news/filter/article', 'en', source), '/en/updates/filter/article/');
  assert.equal(localizeUrl('/news/filter/article/page/2/?ref=menu#content-inner', 'en', source),
    '/en/updates/filter/article/part/2/?ref=menu#content-inner');
  assert.equal(localizeUrl('/news/page/2/', 'en', source), '/en/updates/part/2/');
  assert.equal(localizeUrl('/news/filter/article/page/3/', 'en', source), '/news/filter/article/page/3/');
});
