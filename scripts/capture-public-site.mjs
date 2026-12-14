import assert from 'node:assert/strict';
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { parse } from 'parse5';
import puppeteer from 'puppeteer-core';

const origin = 'http://127.0.0.1:4178';
const output = 'temp/site-browser';
await mkdir(output, { recursive: true });

function* elements(node) {
  if (node.tagName) yield node;
  for (const child of node.childNodes ?? []) yield* elements(child);
}

// Inspect the combined CI preview without relying on either site's routing code.
const files = new Set(await readdir('temp/public', { recursive: true }));
const anchors = new Map();
const links = [];
for (const file of files) {
  if (!file.endsWith('index.html')) continue;
  const route = '/' + file.slice(0, -'index.html'.length);
  const page = parse(await readFile('temp/public/' + file, 'utf8'));
  const ids = new Set();
  anchors.set(route, ids);
  for (const element of elements(page)) {
    for (const attribute of element.attrs) {
      if (attribute.name === 'id') ids.add(attribute.value);
      if (attribute.name !== 'href' && attribute.name !== 'src') continue;
      const url = new URL(attribute.value, origin + route);
      if (url.origin === origin) links.push({ route, url });
    }
  }
}
for (const { route, url } of links) {
  const path = decodeURIComponent(url.pathname);
  const target = path.endsWith('/') ? path + 'index.html' : path;
  assert(files.has(target.slice(1)), route + ' links to missing ' + target);
  if (url.hash && anchors.has(path)) {
    assert(anchors.get(path).has(decodeURIComponent(url.hash.slice(1))), route + ' links to missing ' + url.href);
  }
}

async function checkViewport(browser, width, height) {
  const page = await browser.newPage();
  const problems = [];
  async function capture(name) {
    await page.evaluate(() => document.fonts.ready.then(() => true));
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
    await page.$eval(selector, async panel => {
      panel.closest('#playground').scrollIntoView({ behavior: 'instant', block: 'center' });
      await Promise.all(panel.getAnimations().map(animation => animation.finished));
    });
    await capture(name);
  }
  async function visit(route, name) {
    const response = await page.goto(origin + route, { waitUntil: 'networkidle0' });
    assert.equal(response.status(), 200, route);
    await capture(name);
  }
  try {
    await page.setViewport({ width, height });
    await page.setCacheEnabled(false);
    await page.setBypassServiceWorker(true);
    page.on('pageerror', error => problems.push(String(error)));
    page.on('response', response => {
      if (response.status() >= 400) problems.push(response.status() + ' ' + response.url());
    });
    await visit('/', 'home');
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
    await page.click('.reference');
    await captureExample('article-dark', '#reader');
    await page.emulateMediaFeatures([]);
    await page.click('[data-view="writer"]');
    await page.focus('#story-title');
    await page.keyboard.down('Control');
    await page.keyboard.press('a');
    await page.keyboard.up('Control');
    await page.keyboard.type('Hello WonderShine');
    await captureExample('writing', '#writer');
    await page.click('#writer [type="submit"]');
    assert.equal(await page.$eval('.reference strong', element => element.textContent), 'Hello WonderShine');
    await page.click('.reference');
    await page.waitForSelector('#reader', { visible: true });
    assert.equal(await page.$eval('#headline', element => element.textContent), 'Hello WonderShine');
    await visit('/studio/', 'studio');
    await visit('/download/', 'download');
    await visit('/docs/', 'docs');
    await page.click('site-search [data-open-modal]');
    const input = 'site-search dialog input';
    await page.waitForSelector(input, { visible: true });
    await page.type(input, '连接创作中心');
    await page.waitForSelector('site-search a[href*="getting-started"]', { visible: true });
    await capture('search');
    await visit('/docs/studio-first-thread/', 'thread-guide');
    await visit('/docs/getting-started/', 'start');
    if (width < 768) {
      await page.focus('mobile-starlight-toc summary');
      await page.keyboard.press('Enter');
      await page.waitForSelector('mobile-starlight-toc details[open]');
      await capture('contents');
    }
  } catch (error) {
    await page.screenshot({ path: output + '/failure-' + width + '.png' });
    throw error;
  } finally {
    await page.close();
  }
}

const browser = await puppeteer.launch({ executablePath: process.env.STUDIO_TEST_BROWSER, headless: true });
try {
  const failures = [];
  for (const [width, height] of [[390, 844], [1440, 900]]) {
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
