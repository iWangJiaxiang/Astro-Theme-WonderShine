import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const site = fileURLToPath(new URL('../apps/site/', import.meta.url));
const out = fileURLToPath(new URL('../temp/site-browser/', import.meta.url));
const requireSite = createRequire(join(site, 'package.json'));
const { default: puppeteer } = await import(pathToFileURL(requireSite.resolve('puppeteer-core')));
const astro = join(dirname(requireSite.resolve('astro/package.json')), 'bin/astro.mjs');
const origin = 'http://127.0.0.1:4178';
const base = `${(process.env.SITE_BASE || '/').replace(/\/+$/, '')}/`;
const fixture = process.env.SITE_I18N_FIXTURE === '1';
const chrome = process.env.STUDIO_TEST_BROWSER;
assert.ok(chrome, 'Provide the Chrome executable installed by CI');

async function checkViewport(browser, width, height) {
  const page = await browser.newPage();
  const issues = [];
  let step = 'open browser';
  const shot = name => page.screenshot({ path: join(out, `${name}-${width}.png`) });
  try {
    await page.setViewport({ width, height });
    // Verify fresh responses on repeat visits and across viewport captures.
    await page.setCacheEnabled(false);
    await page.setBypassServiceWorker(true);
    await page.setRequestInterception(true);
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.origin === origin || url.protocol === 'data:') return request.continue();
      issues.push(`Blocked external ${request.resourceType()}: ${url.href}`);
      return request.abort();
    });
    page.on('requestfailed', r => {
      // Navigating away can cancel an in-flight lazy image after a link scrolls into view.
      const reason = r.failure()?.errorText;
      if (r.resourceType() !== 'image' || reason !== 'net::ERR_ABORTED') issues.push(`${reason}: ${r.url()}`);
    });
    page.on('response', r => { if (r.status() >= 400) issues.push(`HTTP ${r.status()}: ${r.url()}`); });
    page.on('pageerror', error => issues.push(String(error)));

    async function capture(name) {
      const size = await page.evaluate(async () => {
        await document.fonts.ready;
        return { content: document.documentElement.scrollWidth, viewport: document.documentElement.clientWidth };
      });
      assert.ok(size.content <= size.viewport, `Horizontal overflow: ${size.content}px > ${size.viewport}px`);
      await shot(name);
      assert.deepEqual(issues, [], 'Unexpected page or network errors');
    }
    async function visit(route, name, clickSelector) {
      step = `${clickSelector ? `click ${clickSelector} → ` : ''}${base}${route}`;
      const url = origin + base + route;
      const options = { waitUntil: 'networkidle0' };
      const response = clickSelector
        ? (await Promise.all([page.waitForNavigation(options), page.click(clickSelector)]))[0]
        : await page.goto(url, options);
      assert.equal(response?.status(), 200, step);
      assert.equal(page.url(), url);
      assert.equal(await page.$eval('html', el => el.lang), route.startsWith('en/') ? 'en' : 'zh-CN');
      await capture(name);
    }

    async function search(prefix, query, countText, emptyText) {
      const name = prefix ? 'en-docs' : 'docs';
      const input = 'input[type="search"]';
      const start = `${base}${prefix}docs/getting-started/`;
      const results = () => page.$$eval('#guide-list li', rows => rows.filter(row => row.getClientRects().length)
        .map(row => row.querySelector('a').pathname));
      const status = () => page.$eval('[role="status"]', el => el.innerText.trim());
      await visit(`${prefix}docs/`, name);
      await page.waitForSelector(input, { visible: true });
      const original = await results();
      if (prefix) assert.deepEqual(original, [start], 'Only the translated guide should be listed');
      else assert.ok(original.includes(start) && original.length > 1, 'Expected the Chinese guide catalog');

      step = `${name}: search for ${query}`;
      await page.click(input);
      await page.keyboard.type(query);
      assert.deepEqual(await results(), [start]);
      assert.match(await status(), countText);
      await capture(`${name}-match`);

      step = `${name}: zero results`;
      await page.keyboard.type(' nonexistent-wondershine-98765');
      assert.deepEqual(await results(), []);
      assert.match(await status(), emptyText);
      await capture(`${name}-empty`);

      step = `${name}: clear query`;
      await page.keyboard.down('Control');
      await page.keyboard.press('a');
      await page.keyboard.up('Control');
      await page.keyboard.press('Backspace');
      assert.equal(await page.$eval(input, el => el.value), '');
      assert.deepEqual(await results(), original);
      assert.equal(await status(), '');
    }

    await visit('', 'home');
    await search('', '准备目录和环境', /1\s*篇/, /没有找到/);
    await visit('docs/studio-first-article/', 'first-article', `#guide-list a[href="${base}docs/studio-first-article/"]`);
    if (process.env.GITHUB_SHA) {
      assert.equal(await page.$eval('.docs-source', el => el.href),
        `https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/blob/${process.env.GITHUB_SHA}/docs/studio-first-article.md`);
    }
    await visit('docs/getting-started/', 'start', `.docs-prose a[href="${base}docs/getting-started/"]`);
    step = 'Use the chapter contents with the keyboard';
    const toc = '.docs-toc';
    assert.equal(await page.$eval(toc, el => el.open), width > 768);
    await page.focus(`${toc} summary`);
    await page.keyboard.press('Enter');
    assert.equal(await page.$eval(toc, el => el.open), width <= 768);
    const englishSwitch = 'header a[hreflang="en"]';
    if (fixture) {
      await visit('en/docs/getting-started/', 'en-start', englishSwitch);
      await visit('docs/getting-started/', 'start-return', 'header a[hreflang="zh-CN"]');
      await search('en/', 'NOTEBOOK', /matching guides:\s*1/i, /no matching guides/i);
      await visit('en/', 'en-home');
      await visit('docs/migration/', 'migration', `a[hreflang="zh-CN"][href="${base}docs/migration/"]`);
    }
    // A page without a translation must not offer a switch to a missing route.
    assert.equal(await page.$(englishSwitch), null, step);
    assert.deepEqual(issues, []);
  } catch (error) {
    const context = `${width}x${height}, ${step}, URL: ${page.url()}\n${error.stack}\n${issues.join('\n')}`;
    await writeFile(join(out, `failure-${width}.txt`), context);
    await shot('failure').catch(() => {});
    throw new Error(context, { cause: error });
  } finally {
    await page.close();
  }
}

await mkdir(out, { recursive: true });
const server = spawn(process.execPath, [astro, 'preview', '--host', '127.0.0.1', '--port', '4178'], {
  cwd: site, stdio: 'inherit', env: { ...process.env, ASTRO_PREVIEW_BACKGROUND: '1' },
});
const closed = once(server, 'close');
let browser;
try {
  for (let i = 0; ; i++) {
    assert.equal(server.exitCode, null, 'Astro preview exited');
    if (await fetch(origin + base, { redirect: 'error' }).then(r => r.ok, () => false)) break;
    if (i >= 149) throw new Error(`Astro preview did not start at ${origin}${base}`);
    await delay(100);
  }
  browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--disable-background-networking'] });
  const failures = [];
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    try { await checkViewport(browser, width, height); } catch (error) { failures.push(error); }
  }
  if (failures.length) throw new AggregateError(failures, `Public site checks failed at ${origin}${base}`);
} finally {
  try { await browser?.close(); } finally { server.kill(); await closed; }
}
