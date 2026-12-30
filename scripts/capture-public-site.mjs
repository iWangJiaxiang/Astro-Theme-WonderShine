import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parse } from 'parse5';
import puppeteer from 'puppeteer-core';
import { analyticsScriptUrl } from '../apps/public-sites.mjs';
import { readDocumentHeader } from '../packages/theme/src/lib/document-header.ts';

const websiteRequire = createRequire(new URL('../apps/website/package.json', import.meta.url));
const { unzipSync, strFromU8 } = websiteRequire('fflate');
const origin = 'http://127.0.0.1:4178';
const output = 'temp/site-browser';
const draft = {
  thread: '山下的路灯亮了。',
  title: '下山后的 "蓝调时刻"',
  story: '回程多走了一公里。\n\n在桥上等到了最后一班车。',
};
await mkdir(output, { recursive: true });

function* elements(node) {
  if (node.tagName) yield node;
  for (const child of node.childNodes ?? []) yield* elements(child);
}

// Inspect the combined CI preview without relying on either site's routing code.
const files = new Set(await readdir('temp/public', { recursive: true }));
const productionOrigin = URL.parse(process.env.WEBSITE_URL)?.origin;
const anchors = new Map();
const links = [];
for (const file of files) {
  if (!file.endsWith('index.html')) continue;
  const route = '/' + file.slice(0, -'index.html'.length);
  const page = parse(await readFile('temp/public/' + file, 'utf8'));
  const ids = new Set();
  let canonical;
  anchors.set(route, ids);
  for (const element of elements(page)) {
    if (element.tagName === 'link' && element.attrs.some(attr => attr.name === 'rel' && attr.value === 'canonical')) {
      canonical = element.attrs.find(attr => attr.name === 'href')?.value;
    }
    for (const attribute of element.attrs) {
      if (attribute.name === 'id') ids.add(attribute.value);
      if (attribute.name !== 'href' && attribute.name !== 'src') continue;
      const url = new URL(attribute.value, origin + route);
      if (url.origin === origin) links.push({ route, url });
    }
  }
  if (productionOrigin) assert.equal(canonical, productionOrigin + route, 'Unexpected canonical URL for ' + route);
}
for (const { route, url } of links) {
  const path = decodeURIComponent(url.pathname);
  const target = path.endsWith('/') ? path + 'index.html' : path;
  assert(files.has(target.slice(1)), route + ' links to missing ' + target);
  if (url.hash && anchors.has(path)) {
    assert(anchors.get(path).has(decodeURIComponent(url.hash.slice(1))), route + ' links to missing ' + url.href);
  }
}

async function readDownload(downloadPath, filename) {
  const archive = join(downloadPath, filename);
  // Chrome renames the temporary download once the file is complete.
  for (let attempt = 0; attempt < 100 && !existsSync(archive); attempt++) {
    await delay(50);
  }
  return unzipSync(await readFile(archive));
}

function checkDrafts(entries) {
  const paths = Object.keys(entries).filter(path => !path.endsWith('/')).sort();
  assert.equal(paths.length, 2);
  const [articlePath, threadPath] = paths;
  assert.equal(articlePath, 'content/articles/post-' + threadPath.split('/')[2].slice(0, 8) + '/index.md');
  assert.match(threadPath, /^content\/threads\/[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}\/index\.md$/i);

  const article = readDocumentHeader(strFromU8(entries[articlePath]));
  const thread = readDocumentHeader(strFromU8(entries[threadPath]));
  assert.equal(article.issue, undefined);
  assert.equal(thread.issue, undefined);
  assert.equal(article.metadata.draft, true);
  assert.equal(thread.metadata.draft, true);
  assert.equal(article.metadata.layout, 'post');
  assert.equal(thread.metadata.layout, 'thread');
  assert.equal(article.metadata.title, draft.title);
  assert.equal(article.body.trim(), draft.story);
  assert.equal(thread.body.trim(), draft.thread);
  assert.equal(thread.metadata.extra.kind, 'thread');
  assert.equal(thread.metadata.extra.id, threadPath.split('/')[2]);
  assert.equal(thread.metadata.path, 'threads/' + thread.metadata.extra.id);
  const references = thread.metadata.extra.references;
  assert.equal(references.length, 1);
  assert.equal(references[0].kind, 'internal');
  assert.equal(references[0].path, articlePath.slice('content/'.length));
}

async function checkViewport(browser, width, height) {
  const downloadPath = await mkdtemp(resolve('temp/site-drafts-'));
  const context = await browser.createBrowserContext({ downloadBehavior: { policy: 'allow', downloadPath } });
  const page = await context.newPage();
  const problems = [];
  const mobileWebsite = width <= 860;
  const reducedMotion = { name: 'prefers-reduced-motion', value: 'reduce' };
  function readWriter() {
    return page.$$eval('#writer textarea, #writer input', fields => fields.map(field => field.value));
  }
  function readText(selector) {
    return page.$eval(selector, element => element.textContent);
  }
  function checkWriterRequest(request) {
    const url = new URL(request.url());
    if (url.protocol === 'blob:' || url.protocol === 'data:') return;
    const asset = ['image', 'font', 'stylesheet', 'script'].includes(request.resourceType());
    if (!asset || request.method() !== 'GET' || url.origin !== origin || url.search) {
      problems.push('Unexpected network request while writing: ' + request.url());
    }
  }
  async function capture(name) {
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(Array.from(document.images, image => {
        if (image.loading === 'lazy') image.loading = 'eager';
        return image.decode();
      }));
    });
    await page.screenshot({
      path: output + '/' + name + '-' + width + '.png',
      fullPage: ['home', 'studio', 'download', 'docs'].includes(name),
    });
    const overflow = await page.evaluate(() => {
      const root = document.documentElement;
      return root.scrollWidth - root.clientWidth;
    });
    assert(overflow <= 0, name + ' overflows by ' + overflow + 'px');
    assert.deepEqual(problems, []);
  }
  async function captureExample(name, selector) {
    await page.$eval(selector, panel => {
      const example = panel.closest('#playground');
      const target = example.offsetHeight > window.innerHeight ? panel : example;
      target.scrollIntoView({ behavior: 'instant', block: 'center' });
    });
    await capture(name);
  }
  async function visit(route, name) {
    const response = await page.goto(origin + route, { waitUntil: 'networkidle0' });
    assert.equal(response.status(), 200, route);
    await capture(name);
  }
  async function followNavigation(route, name, selector = 'header nav a') {
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle0' }),
      page.locator(selector + '[href="' + route + '"]').click(),
    ]);
    assert.equal(page.url(), origin + route);
    await capture(name);
  }
  try {
    await page.setViewport({ width, height, isMobile: mobileWebsite, hasTouch: mobileWebsite });
    await page.setCacheEnabled(false);
    await page.setBypassServiceWorker(true);
    // Keep automated visits out of production analytics.
    await page.setRequestInterception(true);
    page.on('request', request => {
      if (request.url() === analyticsScriptUrl) return request.abort();
      return request.continue();
    });
    page.on('pageerror', error => problems.push(String(error)));
    page.on('response', response => {
      if (response.status() >= 400) problems.push(response.status() + ' ' + response.url());
    });
    // The coast keeps moving after the illustration fills in. Capture its finished still.
    if (width === 320) {
      await page.emulateMediaFeatures([reducedMotion, { name: 'prefers-color-scheme', value: 'dark' }]);
      await visit('/', 'home');
      await visit('/download/', 'download');
      return;
    }
    await page.emulateMediaFeatures([reducedMotion]);
    await visit('/', 'home');
    assert.equal(await page.$eval('#coast', coast => coast.animationsPaused()), true);
    await page.locator('#motion').click();
    assert.equal(await page.$eval('#coast', coast => coast.animationsPaused()), false);
    await page.$eval('#playground', section => section.scrollIntoView({ behavior: 'instant' }));
    await page.waitForFunction(() => document.getElementById('coast').animationsPaused());
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForFunction(() => !document.getElementById('coast').animationsPaused());
    await page.locator('#motion').click();
    await page.emulateMediaFeatures([reducedMotion, { name: 'prefers-color-scheme', value: 'dark' }]);
    await page.locator('.backlink').click();
    await page.waitForSelector('.reference', { visible: true });
    await page.locator('.reference').click();
    await captureExample('article-dark', '#journal');
    await page.emulateMediaFeatures([reducedMotion]);
    page.on('request', checkWriterRequest);
    await page.locator('[data-open-writer]').click();
    await page.waitForSelector('#thread', { visible: true });
    const original = await readWriter();
    await page.locator('#reference > summary').click();
    await page.locator('#story-title').fill(draft.title);
    await page.locator('#story-body').fill(draft.story);
    await page.locator('#thread-body').fill(draft.thread);
    await captureExample('writing', '#writer');
    await page.locator('#writer [data-export]').click();
    checkDrafts(await readDownload(downloadPath, 'wondershine-drafts.zip'));
    await page.locator('#writer [type="submit"]').click();
    await page.locator('.backlink').click();
    assert.equal(await readText('#message'), draft.thread);
    assert.equal(await readText('.reference strong'), draft.title);
    await page.locator('.reference').click();
    await page.waitForSelector('#reader', { visible: true });
    assert.equal(await readText('#headline'), draft.title);
    assert.equal(await readText('#excerpt'), draft.story);
    assert.equal(await readText('.backlink strong'), draft.thread);
    await page.locator('#products [data-start]').click();
    await page.locator('#site-name').fill('海边手记');
    await page.locator('#starter-form [type="submit"]').click();
    const starter = await readDownload(downloadPath, 'my-blog.zip');
    assert(starter['.gitignore'] && starter['package.json'] && starter['astro.config.mjs']);
    const sourceManifest = JSON.parse(await readFile('examples/starter/package.json', 'utf8'));
    const downloadedManifest = JSON.parse(strFromU8(starter['package.json']));
    assert.deepEqual(downloadedManifest.dependencies, sourceManifest.dependencies, 'Starter must pin the verified dependencies');
    assert.match(strFromU8(starter['config.toml']), /^title = "海边手记"$/m);
    const draftEntries = Object.entries(starter).filter(([path, data]) =>
      path.startsWith('content/') && path.endsWith('/index.md') &&
      readDocumentHeader(strFromU8(data)).metadata?.draft === true);
    checkDrafts(Object.fromEntries(draftEntries));
    await page.locator('#start .close').click();
    if (mobileWebsite) await page.locator('[data-view="writer"]').click();
    await page.locator('#writer [type="reset"]').click();
    assert.deepEqual(await readWriter(), original);
    page.off('request', checkWriterRequest);
    assert.deepEqual(problems, []);
    await page.emulateMediaFeatures([]);
    if (mobileWebsite) await page.locator('header .menu').click();
    await followNavigation('/studio/', 'studio');
    await followNavigation('/download/', 'download', 'main .action');
    await followNavigation('/docs/', 'docs', mobileWebsite ? 'header .mobile-docs' : 'header nav a');
    await page.locator('site-search [data-open-modal]').click();
    const input = 'site-search dialog input';
    await page.waitForSelector(input, { visible: true });
    await page.type(input, '导入官网试写的草稿');
    await page.waitForSelector('site-search a[href*="getting-started"]', { visible: true });
    await capture('search');
    await visit('/docs/studio-first-thread/', 'thread-guide');
    await visit('/docs/studio-first-article/', 'article-guide');
    await visit('/docs/reader-access/', 'reader-access');
    await visit('/docs/on-demand/', 'on-demand');
    await page.waitForSelector('.ws-flow[data-flow="edge"][data-ready]');
    await visit('/docs/getting-started/', 'start');
    if (width < 768) {
      await page.focus('mobile-starlight-toc summary');
      await page.keyboard.press('Enter');
      await page.waitForSelector('mobile-starlight-toc details[open]');
      await capture('contents');
    }

    // Exercise the first descent with motion enabled and the real lazy player.
    await page.goto(origin + '/', { waitUntil: 'networkidle0' });
    if (mobileWebsite) {
      await page.tap('.flow-link');
    } else {
      await page.mouse.move(width / 2, height / 2);
      await page.mouse.wheel({ deltaY: Math.round(height / 3) });
    }
    await page.waitForFunction(() => {
      const diagram = document.querySelector('.ws-flow[data-scene]');
      return diagram && Math.abs(document.getElementById('products').getBoundingClientRect().top) < 1 &&
        diagram.getBoundingClientRect().bottom <= window.innerHeight;
    });
    await capture('publishing');
  } catch (error) {
    await page.screenshot({ path: output + '/failure-' + width + '.png' });
    throw error;
  } finally {
    await context.close();
  }
}

const browser = await puppeteer.launch({ executablePath: process.env.STUDIO_TEST_BROWSER, headless: true });
try {
  const failures = [];
  for (const [width, height] of [[320, 700], [390, 844], [1440, 900]]) {
    try {
      await checkViewport(browser, width, height);
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length) throw new AggregateError(failures, 'Public site review failed');
} finally {
  await browser.close();
}
