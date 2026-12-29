import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { hashPassword } from '../../server/password.ts';

test('a packaged Web server creates a blog, supports offline prompt copy and reopens the site', async t => {
  const studio = fileURLToPath(new URL('../../', import.meta.url));
  const base = await mkdtemp(join(tmpdir(), 'studio-setup-'));
  const root = join(base, '第一座博客');
  const origin = 'http://127.0.0.1:5199';
  const password = randomBytes(18).toString('hex');
  const server = spawn(process.execPath, ['dist/server.mjs'], {
    cwd: studio,
    env: {
      ...process.env, STUDIO_ORIGIN: origin, STUDIO_HOST: '127.0.0.1', PORT: '5199',
      STUDIO_STATE: 'file', STUDIO_STATE_DIR: join(base, 'state'), STUDIO_SITE_ROOT: root,
      STUDIO_INIT_SITE: '1', STUDIO_GIT_URL: '', STUDIO_OIDC_ISSUER: '',
      STUDIO_ADMIN_USER: 'owner', STUDIO_ADMIN_PASSWORD_HASH: await hashPassword(password),
      STUDIO_SESSION_SECRET: randomBytes(32).toString('hex'),
    },
  });
  t.after(async () => {
    server.kill();
    await rm(base, { recursive: true, force: true });
  });
  await once(server.stdout, 'data', { signal: AbortSignal.timeout(15000) });
  const browser = await puppeteer.launch({ executablePath: process.env.STUDIO_TEST_BROWSER });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewport({ width: 320, height: 720, hasTouch: true });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  await page.goto(origin);
  await page.waitForSelector('input[name=username]');
  await page.type('input[name=username]', 'owner');
  await page.type('input[name=password]', password);
  await page.keyboard.press('Enter');
  await page.waitForSelector('.new-site-form');
  await page.select('.language-switcher select', 'en');
  await page.type('input[name=title]', 'Summer reading');
  await page.type('input[name=author]', 'Lin');
  await page.click('.new-site-form summary');
  await page.type('input[name=address]', 'https://reader.pages.dev/blog');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.name), 'address');
  await page.$eval('input[name=address]', input => {
    input.value = 'https://reader.pages.dev';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.keyboard.press('Enter');
  await page.waitForSelector('#guide-title:focus');
  await page.waitForSelector('.launch-review li', { visible: true });
  assert.equal(await page.evaluate(() => window.scrollY), 0, 'The guide starts above the first launch checklist');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.match(await readFile(join(root, 'config.toml'), 'utf8'), /Summer reading/);
  assert.equal(await page.$('.launch-review [role=switch]'), null, 'An empty site cannot confirm its first published article');
  const saved = await page.evaluate(async () => {
    const session = await fetch('/api/auth/session').then(response => response.json());
    const response = await fetch('/api/document', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': session.csrf },
      body: JSON.stringify({
        path: 'content/articles/first/index.md', revision: null, body: 'My first post',
        changes: { title: 'First post', draft: false, date: '2020-01-01' },
      }),
    });
    return response.status;
  });
  assert.equal(saved, 200);
  await page.click('.launch-review h2 + button');
  await page.waitForSelector('.launch-review [role=switch]');
  await page.click('.guide-page [data-section="start"]');
  await page.locator('.guide-steps + .row button').click();
  await page.waitForSelector('.guide-deploy:focus');
  assert.ok(await page.evaluate(() => {
    const navigation = document.querySelector('.guide-page .section-nav');
    const prompt = document.querySelector('.guide-deploy');
    return prompt.getBoundingClientRect().top >= navigation.getBoundingClientRect().bottom;
  }), 'The English guide navigation must not cover the deployment prompt');
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
  await page.click('.guide-publish .guide-deploy button');
  await page.waitForSelector('.guide-deploy textarea');
  assert.match(await page.$eval('.guide-deploy textarea', field => field.value), /GitHub Pages/);
  await page.$eval('.launch-review [role=switch]', field => field.scrollIntoView({ block: 'center' }));
  await page.click('.launch-review [role=switch]');
  await page.waitForSelector('.launch-review [role=switch][aria-checked=true]');
  await mkdir(join(studio, 'test-results'), { recursive: true });
  await page.screenshot({ path: join(studio, 'test-results/first-blog-web.png'), fullPage: true });
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('.home-grid');
  assert.equal(await page.$('.new-site-form'), null);
  assert.deepEqual(errors, []);
});
