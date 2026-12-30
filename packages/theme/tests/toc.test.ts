import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { createContext, runInContext, runInNewContext } from 'node:vm';
import test from 'node:test';
import { browserConfig } from '../src/components/shell/config';
import type { Site } from '../src/lib/types';

const site: Site = {
  root: process.cwd(), config: { title: 'Test', default_language: 'zh-CN' },
  data: {}, localizedData: {}, documents: [], sections: [], languages: ['zh-CN'], defaultLanguage: 'zh-CN', assets: [],
};
const bundle = readFileSync(resolve(import.meta.dirname, '../assets/js/bundle.js'), 'utf8');
const tocSource = bundle.slice(bundle.indexOf('var tocFn = function ()'), bundle.indexOf('// 分类展开'));
const initializerStart = bundle.indexOf('const abstractHandlers = new Map()');
const initializerEnd = bundle.indexOf("document.addEventListener('DOMContentLoaded'", initializerStart);
const initializerSource = bundle.slice(initializerStart, initializerEnd);

function initializePage(pageType: string, options: { card?: boolean; library?: boolean; headings?: number; abstract?: boolean } = {}) {
  const { card = true, library = true, headings = 2, abstract = true } = options;
  const calls: string[] = [];
  let selector = '';
  const noOp = () => {};
  const window: { initBlogLazy?: () => void; runPostAbstract?: () => void; getScript: () => Promise<void> } = {
    async getScript() {
      if (!abstract) throw new Error('Unavailable');
      window.runPostAbstract = () => calls.push('abstract');
    },
  };
  const tocContent = { addEventListener: noOp };
  const tocCard = {
    querySelector: () => tocContent,
    getElementsByClassName: () => [tocContent],
    classList: { remove: noOp },
    remove: () => calls.push('remove-toc'),
  };
  const context = {
    GLOBAL_CONFIG: browserConfig(site, 'zh-CN', pageType, 'Chapter'),
    window,
    getComputedStyle: () => ({ scrollMarginTop: '100px' }),
    runOnce: () => (callback: () => void) => callback,
    document: {
      querySelector: () => ({ querySelectorAll: () => Array.from({ length: headings }, () => ({ id: 'heading' })) }),
      getElementById: (id: string) => id === 'card-toc' ? card ? tocCard : null : id === 'rightside' ? { addEventListener: noOp } : null,
    },
    ...(library ? { tocbot: { init: (settings: { contentSelector: string }) => { calls.push('toc'); selector = settings.contentSelector; } } } : {}),
    initializePageWidgets: noOp,
    setPostDate: noOp,
    wjx: { qrcodeCreate: () => calls.push('qrcode') },
    toggleCardCategory: () => calls.push('categories'), setPostDateList: noOp,
    addTableWrap: noOp, clickFnOfTagHide: noOp,
    tabsFn: { clickFnOfTabs: noOp, backToTop: noOp }, jqLoadAndRun: noOp, clickFnOfSubMenu: noOp,
  };
  runInNewContext(tocSource + '\n' + initializerSource, context);
  context.window.initBlogLazy!();
  return { calls, selector, config: context.GLOBAL_CONFIG };
}

test('article and collection reading pages initialize TOC and sharing before optional summaries', async () => {
  for (const type of ['post', 'collection-content', 'collection-detail']) {
    const { calls, selector, config } = initializePage(type);
    assert.equal(config.isPost, true, type);
    assert.equal(config.htmlType, 'post', type);
    assert.deepEqual(calls, ['toc', 'qrcode'], type);
    await setImmediate();
    const expected = type === 'post' ? ['toc', 'qrcode', 'abstract'] : ['toc', 'qrcode'];
    assert.deepEqual(calls, expected, type);
    assert.equal(selector, '.post-content', type);
  }
});

test('collection listings retain listing behavior and do not initialize article TOC', () => {
  for (const type of ['index', 'collection-list', 'collection-category']) {
    const { calls, config } = initializePage(type);
    assert.equal(config.isPost, false, type);
    assert.deepEqual(calls, ['categories'], type);
  }
});

test('reading pages without the optional abstract library still initialize TOC and sharing', async () => {
  const { calls } = initializePage('post', { abstract: false });
  await setImmediate();
  assert.deepEqual(calls, ['toc', 'qrcode']);
});

test('summary scripts register once and late loads never initialize a different article', async () => {
  const calls: string[] = [];
  const loads: string[] = [];
  const pending = new Map<string, () => void>();
  const document = { body: {} };
  const context = createContext({
    calls, document,
    getScript(url: string) {
      loads.push(url);
      const { promise, resolve } = Promise.withResolvers<void>();
      pending.set(url, resolve);
      return promise;
    },
  });
  const loader = initializerSource.slice(0, initializerSource.indexOf('window.initBlogLazy'));
  const initialize = runInContext('const window = globalThis;\n' + loader + '\ninitializePostAbstract', context);
  const first = initialize('custom.js');
  document.body = {};
  const second = initialize('local.js');
  document.body = {};
  const third = initialize('custom.js');
  runInContext("const label = 'custom'; function runPostAbstract() { calls.push(label); }", context);
  pending.get('custom.js')!();
  await Promise.all([first, third]);
  assert.deepEqual(calls, ['custom']);
  runInContext("function runPostAbstract() { calls.push('local'); }", context);
  pending.get('local.js')!();
  await second;
  assert.deepEqual(calls, ['custom']);

  document.body = {};
  await initialize('local.js');
  document.body = {};
  await initialize('custom.js');
  assert.deepEqual(loads, ['custom.js', 'local.js']);
  assert.deepEqual(calls, ['custom', 'local', 'custom']);
});

test('only an enabled external article summary receives its browser key', () => {
  const key = 'example-summary-browser-key';
  function publicConfig(pageType: string, mode: string, enable = true) {
    const extra = { post: { abstract: { key, mode, enable } } };
    const blog = { ...site, config: { ...site.config, extra } };
    return browserConfig(blog, 'zh-CN', pageType, 'Page');
  }

  for (const page of ['index', 'collection-detail', 'collection-content']) {
    const config = publicConfig(page, 'tianli');
    assert.equal(config.source.postAi.enabled, false);
    assert.equal(config.source.postAi.script, undefined);
    assert.equal(JSON.stringify(config).includes(key), false);
  }
  assert.equal(JSON.stringify(publicConfig('post', 'tianli', false)).includes(key), false);
  assert.equal(JSON.stringify(publicConfig('post', 'local')).includes(key), false);
  assert.equal(publicConfig('post', 'tianli').source.postAi.keys, key);
  assert.equal(publicConfig('post', 'tianli').source.postAi.script, '/js/abstract/local.js');
  assert.equal(publicConfig('post', 'my-mode').source.postAi.script, '/js/abstract/my-mode.js');
  const invalid = publicConfig('post', '../custom').source.postAi;
  assert.equal(invalid.modeName, 'local');
  assert.equal(invalid.keys, undefined);
});

test('Tianli waits for consent, restores the author summary and discards late results', async () => {
  const clicks = new Map<string, () => void | Promise<void>>();
  const labels = { confirm: 'Send to Tianli?', none: 'No links', loading: 'Loading', failed: 'Unavailable', tianli_intro: 'About Tianli' };
  const container = {
    dataset: { labels: JSON.stringify(labels), home: '/en/' },
    hidden: false,
    isConnected: true,
    querySelector: (selector: string) => ({
      setAttribute() {},
      addEventListener: (_event: string, click: () => void) => clicks.set(selector, click),
    }),
  };
  const output = {
    childNodes: ['Author summary'],
    textContent: '',
    replaceChildren(...nodes: string[]) { this.textContent = nodes.join(''); },
  };
  const document = Object.assign(new EventTarget(), {
    title: 'Article',
    getElementById: (id: string) => id === 'abstract-container' ? container : output,
    querySelector: () => ({ querySelectorAll: () => [{innerText: 'Excerpt https://private.test/'}] }),
    querySelectorAll: () => [{ title: 'Current', origin: 'https://site.test', pathname: '/article/', href: 'https://site.test/article/' }],
    createElement: () => ({ childElementCount: 0 }),
    createTextNode: (text: string) => text,
  });
  let consent = false;
  let destination = '';
  const requests: { signal: AbortSignal; body: string; respond: (response: Response) => void }[] = [];
  const read = (name: string) => readFileSync(new URL(`../assets/js/abstract/${name}.js`, import.meta.url), 'utf8');
  const scripts: string[] = [];
  const provider = Promise.withResolvers<void>();
  const context = createContext({
    document, AbortController, setTimeout, clearTimeout,
    getScript(url: string) {
      scripts.push(url);
      return provider.promise;
    },
    location: new URL('https://site.test/article/?private=1#secret'),
    GLOBAL_CONFIG: { source: { postAi: { modeName: 'tianli', keys: 'public' } } },
    matchMedia: () => ({ matches: true }),
    pjax: { loadUrl: (path: string) => { destination = path; } },
    confirm: (message: string) => consent && message === labels.confirm,
    fetch: (_url: string, options: { signal: AbortSignal; body: string }) => {
      const { promise, resolve } = Promise.withResolvers<Response>();
      requests.push({ ...options, respond: resolve });
      return promise;
    },
  });
  runInContext(`const window = globalThis;\n${read('local')}\nrunPostAbstract();`, context);
  const click = (name: string) => clicks.get('#abstract-' + name)!();
  assert.equal(output.textContent, 'Author summary');
  click('intro');
  assert.equal(output.textContent, labels.tianli_intro);
  click('recommend');
  assert.equal(output.textContent, labels.none);
  await click('generate');
  assert.equal(requests.length, 0);
  assert.deepEqual(scripts, []);

  consent = true;
  const interrupted = click('refresh');
  assert.deepEqual(scripts, ['/js/abstract/tianli.js']);
  click('toggle');
  runInContext(read('tianli'), context);
  provider.resolve();
  await interrupted;
  assert.equal(requests.length, 0);
  click('toggle');
  const first = click('refresh');
  assert.equal(requests.length, 1);
  assert.equal(JSON.parse(requests[0].body).url, 'https://site.test/article/');
  assert.doesNotMatch(requests[0].body, /private|secret/);
  click('toggle');
  assert.equal(requests[0].signal.aborted, true);
  requests[0].respond(Response.json({ summary: 'Late' }));
  await first;
  assert.equal(output.textContent, 'Author summary');
  await click('generate');
  assert.equal(output.textContent, 'Author summary');
  click('toggle');
  assert.equal(requests.length, 1);

  const failed = click('generate');
  requests[1].respond(Response.error());
  await failed;
  assert.match(output.textContent, /Unavailable.*Author summary/);
  const success = click('generate');
  requests[2].respond(Response.json({ summary: 'Generated' }));
  await success;
  assert.equal(output.textContent, 'Generated');
  click('home');
  assert.equal(destination, '/en/');

  const pending = click('generate');
  document.dispatchEvent(new Event('pjax:send'));
  assert.equal(requests[3].signal.aborted, true);
  requests[3].respond(Response.json({ summary: 'Stale' }));
  await pending;
  assert.equal(output.textContent, 'Loading');
  click('hide');
  assert.equal(container.hidden, true);
});

test('missing TOC library, omitted widget and heading-free chapters preserve subsequent initialization', () => {
  for (const options of [{ library: false }, { card: false }]) {
    assert.deepEqual(initializePage('collection-content', options).calls, ['qrcode']);
  }
  assert.deepEqual(initializePage('collection-content', { headings: 0 }).calls, ['remove-toc', 'qrcode']);
});

test('theme document classes remain independent from route-specific behavior', () => {
  for (const route of ['index', 'archives', 'taxonomy', 'taxonomy-list', 'about', 'equipment', 'links', 'wechat', 'music', 'collection-list', 'threads', 'timeline', '404']) {
    const config = browserConfig(site, 'zh-CN', route, 'Page');
    assert.equal(config.htmlType, 'page', route);
    assert.equal(config.isHome, route === 'index', route);
    assert.equal(config.isMusic, route === 'music', route);
    assert.equal(config.isPost, false, route);
  }
  for (const route of ['post', 'collection-detail', 'collection-content']) {
    const config = browserConfig(site, 'zh-CN', route, 'Article');
    assert.equal(config.htmlType, 'post', route);
    assert.equal(config.isPost, true, route);
  }
});
