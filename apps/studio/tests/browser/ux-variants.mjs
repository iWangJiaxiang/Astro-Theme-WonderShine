import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chooser, revealField } from './controls.mjs';
import { prepareCapture } from './ux-capture.mjs';
import { clickButton } from './ux-workspace.mjs';

export async function prepareUxVariants(site) {
  // Both fixtures live in the runner's disposable copy of the demo.
  for (const [slug, layout, title, body] of [
    ['studio-custom', 'custom-layout', '自定义模板示例', '说明与正文。'],
    ['studio-music-feed', 'music', '每周歌单', '{{ subscribe_list() }}'],
  ]) {
    const document = `+++\ntitle = "${title}"\nlayout = "${layout}"\npath = "${slug}"\n+++\n\n${body}\n`;
    await writeFile(join(site, 'content/pages', slug + '.md'), document, { flag: 'wx' });
  }
}

export async function captureUxVariants({ page, capture, click }) {
  const choose = chooser(page);
  async function openSettings(slug) {
    await click('页面');
    const row = `.content-row[data-path="content/pages/${slug}.md"]`;
    await page.waitForSelector(row, { visible: true });
    await page.waitForFunction(selector => {
      const button = document.querySelector(selector);
      button.scrollIntoView({ block: 'center', behavior: 'instant' });
      const bounds = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2));
    }, {}, row);
    await page.click(row);
    await page.waitForSelector('.page-editor-tabs');
    await click('页面设置');
  }

  await openSettings('studio-custom');
  await page.waitForFunction(() => document.querySelector('.template-intro')?.textContent.includes('此模板暂无专属设置'));
  assert.equal(await page.$('.embedded-settings'), null);
  await capture('page-custom-template');

  await openSettings('studio-music-feed');
  const tabs = '.settings-group-tabs button';
  await page.waitForSelector('.embedded-settings[data-settings-group="page-music"] .settings-grid');
  assert.deepEqual(await page.$$eval(tabs, buttons => buttons.map(node => node.textContent.trim())), ['播放器', '订阅入口']);
  await click('订阅入口');
  const follow = '.embedded-settings input[name="extra.subscribe.follow_url"]';
  await revealField(page, follow);
  const original = await page.$eval(follow, node => node.value);
  await page.locator(follow).fill('/studio-ux/weekly/');
  const music = '.settings-group-tabs button:first-child';
  await page.waitForSelector(music + ':disabled');
  await capture('page-subscribe-appended-dirty', {
    beforeEvidence: () => page.waitForSelector(music + ':disabled'),
  });
  await page.locator('.embedded-settings .settings-discard').click();
  await page.waitForSelector(music + ':enabled');
  assert.equal(await page.$eval(follow, node => node.value), original);

  await click('合集管理');
  const create = '.content-library .page-heading button.primary';
  await page.locator(create).click();
  const modal = '.creation-dialog[open]';
  await choose('content-type', 'collection');
  await choose('create-language', 'zh-CN');
  await choose('collection-parent', 'docs');
  const title = modal + ' input[name="creation-title"]';
  await page.locator(title).fill('工作室周记');
  await page.locator(modal + ' input[placeholder="my-first-story"]').fill('studio-weekly');
  await page.waitForSelector(modal + ' .primary.wide:enabled');
  await page.keyboard.press('Escape');
  await page.waitForSelector(modal, { hidden: true });
  await page.locator(create).click();
  await page.waitForSelector(title, { visible: true });
  assert.equal(await page.$eval(title, node => node.value), '工作室周记');
  assert.equal(await page.$eval(modal + ' [name="create-language"]:checked', node => node.value), 'zh-CN');
  await page.waitForSelector(modal + ' .primary.wide:enabled');
  await capture('create-series-resumed');
  await choose('content-type', 'chapter');
  await page.waitForSelector(modal + ' .primary.wide:disabled');
  await capture('create-chapter-needs-parent');
  await choose('collection-parent', 'docs/user');
  await page.waitForSelector(modal + ' .primary.wide:enabled');
  await page.keyboard.press('Escape');
  await page.waitForSelector(modal, { hidden: true });

  await click('站点信息');
  const toggle = '.settings-page[data-settings-group="site"] .save-button-toggle';
  await page.locator(toggle).click();
  const menu = '.save-mode-menu';
  await page.waitForSelector(menu + ' [role="radio"][value="local"][aria-checked="true"]');
  await page.waitForSelector(menu + ' [role="radio"][value="branch"]:disabled');
  await capture('save-options-file', {
    beforeEvidence: () => page.waitForSelector(menu + ' [role="radio"][value="branch"]:disabled'),
  });
  await page.keyboard.press('Escape');
  await page.waitForSelector(menu, { hidden: true });
  assert.ok(await page.$eval(toggle, node => node === document.activeElement));
  await captureVariantFlows(page, capture);
}

async function captureVariantFlows(primaryPage, capture) {
  const page = await primaryPage.browserContext().newPage();
  const origin = new URL(primaryPage.url()).origin;
  const path = 'content/articles/welcome/index.zh-CN.md';
  const summary = '这份示例摘要已准备好供编辑审核。';
  let generationAttempts = 0, saveAttempts = 0, manualCopies = 0;
  let mediaState = 'empty';
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(15000);
  const json = (request, body, status = 200) =>
    request.respond({ status, contentType: 'application/json', body: JSON.stringify(body) });
  const shot = name => capture(name, { page });
  const navigation = label => clickButton(page, '.sidebar nav button', label);
  try {
    await prepareCapture(page);
    await page.evaluateOnNewDocument(() => Object.defineProperty(navigator, 'languages', { get: () => ['zh-CN'] }));
    await page.setViewport({ width: 1440, height: 900 });
    await page.setRequestInterception(true);
    page.on('request', request => {
      const url = new URL(request.url());
      if (['blob:', 'data:'].includes(url.protocol)) return request.continue();
      if (url.origin !== origin) return request.abort();
      if (url.pathname === '/api/media' && mediaState === 'empty') return json(request, {items: [], truncated: false});
      if (url.pathname === '/api/media' && mediaState === 'failed') return json(request, {error:'暂时无法读取图片列表，请重试。'}, 503);
      if (url.pathname === '/api/ai/config') return json(request, {text:true, image:false});
      if (url.pathname === '/api/ai/text') {
        generationAttempts++;
        if (generationAttempts === 1) return;
        return json(request, {text:summary});
      }
      if (url.pathname === '/api/translation/manual' && request.method() === 'POST') manualCopies++;
      if (url.pathname === '/api/document' && request.method() === 'PUT') {
        if (JSON.parse(request.postData()).path !== path) return request.abort();
        saveAttempts++;
        if (saveAttempts === 1) return json(request, {error:'暂时无法保存，请重试。'}, 503);
      }
      return request.continue();
    });
    await page.goto(origin, { waitUntil: 'networkidle0' });
    await page.waitForSelector('.studio-shell', {visible:true});
    if (await page.$eval('html', node => node.lang) !== 'zh-CN') {
      await page.select('.language-switcher select', 'zh-CN');
      await page.waitForFunction(() => document.documentElement.lang === 'zh-CN');
    }
    for (const [name, label] of [['thread', '动态'], ['topic', '话题管理']]) {
      await navigation(label);
      const library = '.' + name + '-library';
      const search = library + ' .search-box input';
      await page.waitForSelector(library + ' .library-row');
      await page.locator(search).fill('no-matching-fixture');
      await page.waitForSelector(library + ' .empty-state');
      await shot(name + '-filter-empty');
      if ((process.env.STUDIO_UX_STAGE || 'before') === 'before') {
        await page.$eval(search, field => { field.focus(); field.select(); });
        await page.keyboard.press('Backspace');
      } else {
        await page.locator(library + ' .empty-state button').click();
        await page.waitForFunction(selector => document.activeElement?.matches(selector), {}, search);
      }
      await page.waitForSelector(library + ' .library-row');
      assert.equal(await page.$eval(search, input => input.value), '');
      await shot(name + '-filter-recovered');
    }

    await navigation('媒体库');
    await page.waitForSelector('.media-results .empty-state');
    await shot('media-empty-list');
    const refresh = '.navigation-refresh[aria-label="刷新仓库"]';
    mediaState = 'failed';
    await page.locator(refresh).click();
    await page.waitForSelector('.media-results [role="alert"]');
    await shot('media-read-failed');
    mediaState = 'live';
    await page.locator(refresh).click();
    await page.waitForSelector('[data-media-path="public/img/logo.webp"]');
    await page.waitForSelector('.media-results [role="alert"]', {hidden:true});
    await shot('media-read-recovered');

    await navigation('文章');
    const source = '.content-row[data-path="content/articles/welcome/index.md"]';
    await page.locator(source).click();
    await page.waitForSelector('.markdown-source');
    const original = await page.$eval('.markdown-source', input => input.value);
    await page.locator('.language-version-bar > button[aria-expanded]').click();
    await page.select('.language-target select', 'zh-CN');
    await page.locator('.language-version-create button.secondary').click();
    await page.waitForFunction(path => document.querySelector('.path-label')?.textContent === path, {}, path);
    await page.waitForFunction(value => document.querySelector('.markdown-source')?.value === value, {}, original);
    assert.equal(manualCopies, 1);
    await shot('article-manual-translation');

    const dialog = '.ai-assistant-dialog[open]';
    const generate = dialog + ' .ai-step-heading button';
    await page.locator('.summary-heading .ai-action').click();
    const pending = page.waitForRequest(request => new URL(request.url()).pathname === '/api/ai/text');
    await page.locator(generate).click();
    const firstRequest = await pending;
    await page.waitForSelector(dialog + ' [aria-busy=true]');
    await shot('ai-summary-generating');
    await json(firstRequest, {error:'示例文本服务暂时无法连接，请重试。'}, 503);
    await page.waitForSelector(dialog + ' [role=alert]');
    await shot('ai-summary-generation-error');
    await page.locator(generate).click();
    await page.waitForFunction(value => document.querySelector('.ai-assistant-dialog textarea')?.value === value, {}, summary);
    assert.equal(generationAttempts, 2);
    await shot('ai-summary-generated');
    await page.locator(dialog + ' .selection-footer button.primary').click();
    await page.waitForSelector(dialog, {hidden:true});
    assert.equal(await page.$eval('#article-description', input => input.value), summary);

    // Marking this disposable translation as AI-assisted exposes the production review controls.
    await clickButton(page, '.metadata-card label.form-switch', 'AI 翻译');
    await page.waitForSelector('.ai-review .badge.draft');
    await shot('translation-awaiting-review');
    await page.locator('.ai-review button').click();
    await page.waitForSelector('.ai-review .badge:not(.draft)');
    await shot('translation-reviewed-draft');
    const save = '.editor-save-actions .save-button-main';
    await page.locator(save).click();
    await page.waitForSelector('.editor-page > [role=alert]');
    assert.equal(await page.$eval('#article-description', input => input.value), summary);
    await shot('editor-save-error-retains-draft');
    await page.locator(save).click();
    await page.waitForSelector('.editor-page > .notice.success');
    const doc = await page.evaluate(async path => {
      const response = await fetch('/api/document?path=' + encodeURIComponent(path));
      return (await response.json()).metadata;
    }, path);
    assert.equal(saveAttempts, 2);
    assert.equal(doc.description, summary);
    assert.equal(doc.draft, true);
    assert.equal(doc.extra.translation_reviewed, true);
    await shot('editor-save-recovered');

    await page.locator('.editor-save-actions .save-button-toggle').click();
    await page.waitForSelector('.save-mode-menu [value="local"][aria-checked="true"]');
    assert.equal(await page.$eval('.save-mode-menu [value="branch"]', button => button.disabled), true);
    await shot('editor-save-options-file');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.save-mode-menu', {hidden:true});
    assert.deepEqual(errors, []);
  } catch (error) {
    console.error('Variant state:', await page.evaluate(() => ({
      lang:document.documentElement.lang, signedIn:!!document.querySelector('.studio-shell'),
      heading:document.querySelector('.main-content h1')?.textContent,
      nav:[...document.querySelectorAll('.sidebar nav button')].map(node => node.textContent.trim()),
      alerts:[...document.querySelectorAll('[role=alert] .error-summary')].map(node => node.textContent.trim()),
    })));
    throw error;
  } finally {
    await page.close();
  }
}
