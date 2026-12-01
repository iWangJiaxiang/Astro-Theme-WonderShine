import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { createApp } from '../../server/app.ts';
import { hashPassword } from '../../server/password.ts';
import { LocalRepository } from '../../server/repository.ts';
import { FileState } from '../../server/state.ts';
import { chooser, revealField } from './controls.mjs';
import { prepareCapture } from './ux-capture.mjs';
import { clickButton } from './ux-workspace.mjs';

export async function captureExtraEditor({ browser, base, studio, capture, password }) {
  // Run the production API and client against the disposable demo with deterministic local providers.
  const site = join(base, 'site'), repo = new LocalRepository(site);
  const source = 'content/articles/studio-extra-review/index.md';
  const target = source.replace('index.md', 'index.zh-CN.md');
  const original = '+++\ntitle="Riverside walk"\ndescription="Saturday afternoon"\ndraft=true\ndate=2026-11-30\n+++\n\nWalk along the river.\n';
  await mkdir(dirname(join(site, source)), { recursive: true });
  await writeFile(join(site, source), original, { flag: 'wx' });
  let translationCalls = 0, coverCalls = 0, deleteCalls = 0, singleLanguage = false;
  const model = { baseUrl:'https://fixture.invalid/v1', model:'studio-fixture', apiKey:'fixture-only' };
  const context = await browser.createBrowserContext();
  let app;
  const server = serve({ fetch: request => app.fetch(request), port: 0, hostname: '127.0.0.1' });
  try {
    if (!server.listening) await new Promise(resolve => server.once('listening', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    app = createApp({
      config: { origin, secureCookies:false, sessionSecret:randomBytes(32).toString('hex'), sessionSeconds:3600,
        username:'owner', passwordHash:await hashPassword(password), translation:model, imageGeneration:{ ...model, size:'1024x1024' } },
      state: new FileState(join(base, 'extra-editor-state')), repository:repo,
      translationFetch: async (url, init) => {
        assert.equal(url, model.baseUrl + '/chat/completions');
        assert.equal(JSON.parse(JSON.parse(init.body).messages[1].content).title, 'Riverside walk');
        translationCalls++;
        return Response.json({ choices:[{ message:{ content:JSON.stringify({ title:'河畔散步', description:'星期六下午', body:'沿着河岸走了一段路。' }) } }] });
      },
      aiFetch: async url => {
        assert.equal(url, model.baseUrl + '/images/generations');
        if (++coverCalls === 1) return new Response(null, { status:503 });
        const bytes = await readFile(join(site, 'public/img/logo.webp'));
        return Response.json({ data:[{ b64_json:bytes.toString('base64') }] });
      },
    });
    app.get('/*', serveStatic({ root:join(studio, 'dist/client') }));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const shot = name => capture(name, { page });
    const nav = label => clickButton(page, '.sidebar nav button', label);
    await prepareCapture(page);
    await page.evaluateOnNewDocument(() => Object.defineProperty(navigator, 'languages', { get: () => ['zh-CN'] }));
    await page.setViewport({ width:1440, height:900 });
    await page.setRequestInterception(true);
    page.on('request', req => {
      const url = new URL(req.url());
      if (url.protocol === 'data:' || url.protocol === 'blob:') return req.continue();
      if (url.origin !== origin) return req.abort();
      if (singleLanguage && url.pathname === '/api/content-languages') {
        return req.respond({contentType:'application/json', body:JSON.stringify({ defaultLanguage:'en', languages:['en'] })});
      }
      if (req.method() === 'DELETE') {
        if (url.pathname !== '/api/document' || JSON.parse(req.postData()).path !== target) return req.abort();
        if (++deleteCalls === 1) return req.respond({ status:503, contentType:'application/json', body:JSON.stringify({ error:'测试服务暂时不可用，请重试。' }) });
      }
      return req.continue();
    });
    await page.goto(origin);
    await page.locator('[name=username]').fill('owner');
    await page.locator('[name=password]').fill(password);
    await page.locator('.login-panel form button.primary').click();
    await page.waitForSelector('.thread-composer .markdown-source');

    const settings = '.settings-page[data-settings-group=appearance]';
    await page.locator('.sidebar .studio-preferences > summary').click();
    await page.locator('.sidebar .appearance-link').click();
    await page.waitForSelector(settings);
    const beforeConfig = await readFile(join(site, 'config.toml'), 'utf8');
    const previous = await page.evaluate(() => localStorage.getItem('studio-appearance'));
    await page.evaluate(() => {
      const originalSet = Storage.prototype.setItem;
      window.restoreAppearanceStorage = () => { Storage.prototype.setItem = originalSet; delete window.restoreAppearanceStorage; };
      Storage.prototype.setItem = function (key, value) {
        if (this === localStorage && key === 'studio-appearance') throw new DOMException('Fixture quota', 'QuotaExceededError');
        return originalSet.call(this, key, value);
      };
    });
    await chooser(page)('extra.style.color_scheme', 'dark');
    await page.waitForSelector(settings + ' [role=alert]');
    assert.equal(await page.$eval('html', node => node.dataset.theme), 'dark');
    assert.equal(await page.evaluate(() => localStorage.getItem('studio-appearance')), previous);
    await shot('appearance-storage-failed');
    await page.evaluate(() => window.restoreAppearanceStorage());
    await page.locator(settings + ' .page-heading button.secondary').click();
    await page.waitForSelector(settings + ' .page-heading button:disabled');
    await page.waitForSelector(settings + ' [role=alert]', { hidden:true });
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('studio-appearance'))), {});
    assert.equal(await readFile(join(site, 'config.toml'), 'utf8'), beforeConfig);
    await shot('appearance-defaults-restored');

    const openOriginal = async () => {
      await nav('文章');
      await page.locator('.content-row[data-path="' + source + '"]').click();
      await page.waitForSelector('.editor-page .markdown-source');
    };
    await openOriginal();
    await page.locator('.language-version-bar > button[aria-expanded]').click();
    await page.select('.language-target select', 'zh-CN');
    await page.locator('.language-version-create button.primary').click();
    await page.waitForFunction(() => document.querySelector('.markdown-source')?.value.includes('沿着河岸'));
    const translated = await repo.read(target);
    assert.ok(translated && translationCalls === 1);
    await page.waitForSelector('.ai-review .badge.draft');
    await shot('translation-ai-draft-created');

    const cover = '.ai-cover-action';
    await revealField(page, cover);
    await page.locator(cover).click();
    const dialog = '.ai-assistant-dialog[open]';
    const prompt = dialog + ' textarea';
    await page.locator(prompt).fill('河边的一盏路灯');
    await clickButton(page, dialog + ' .ai-step-heading button', '生成图片');
    await page.waitForSelector(dialog + ' [role=alert]');
    assert.equal(await page.$eval(prompt, node => node.value), '河边的一盏路灯');
    await shot('cover-generation-error');
    await clickButton(page, dialog + ' .ai-step-heading button', '生成图片');
    await page.waitForFunction(() => document.querySelector('.ai-image-preview img')?.naturalWidth > 0);
    await page.waitForSelector(dialog + ' [role=alert]', { hidden:true });
    assert.equal(coverCalls, 2);
    await shot('cover-generation-recovered');
    await page.keyboard.press('Escape');
    await page.waitForSelector(dialog, { hidden:true });

    await page.locator('.editor-file-location > summary').click();
    await page.locator('.editor-file-actions .danger').click();
    const deletion = '.delete-content-dialog[open]';
    await page.locator(deletion + ' .delete-content-confirm:enabled').click();
    await page.waitForSelector(deletion + ' [role=alert]');
    assert.equal((await repo.read(target)).revision, translated.revision);
    await shot('delete-error-retains-document');
    await page.locator(deletion + ' .delete-content-confirm:enabled').click();
    await page.waitForSelector(deletion, {hidden:true});
    assert.equal(deleteCalls, 2);
    assert.equal(await repo.read(target), null);
    assert.equal((await repo.read(source)).text, original);
    await page.waitForSelector('.content-library');
    await shot('delete-retry-complete');

    singleLanguage = true;
    await openOriginal();
    await page.waitForSelector('.language-versions > p.muted.small', {visible:true});
    assert.equal(await page.$$('.language-version-bar > button[aria-expanded]').then(nodes => nodes.length), 0);
    assert.equal(await page.$$eval('.language-version-tabs [role=tab]', nodes => nodes.length), 1);
    await shot('translation-single-language');
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
    await new Promise(resolve => server.close(resolve));
  }
}
