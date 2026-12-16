import { acceptStudioConfirmations } from './studio-prompts.mjs';
import { expandQuickThread } from './dashboard-actions.mjs';
import assert from 'node:assert/strict';
import { chooser } from './controls.mjs';
import { clickButton } from './ux-workspace.mjs';
import { prepareCapture } from './ux-capture.mjs';

// Exercise account, device preferences and browser-only drafts in a fresh cookie/storage partition.
export async function captureSessionStates({ browser, origin, capture, password }) {
  const context = await browser.createBrowserContext();
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await prepareCapture(page);
    await page.evaluateOnNewDocument(() => Object.defineProperty(navigator, 'languages', { get: () => ['zh-CN'] }));
    await page.setViewport({ width: 1440, height: 900 });
    let documentWrites = 0;
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => dialog.accept());
    await acceptStudioConfirmations(page);
    await page.setRequestInterception(true);
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.protocol === 'data:' || url.protocol === 'blob:') return request.continue();
      if (url.origin !== origin) return request.abort();
      if (/^\/api\/document(?:\/|$)/.test(url.pathname) && !['GET', 'HEAD'].includes(request.method())) {
        documentWrites++;
        return request.abort();
      }
      return request.continue();
    });
    const shot = name => capture(name, { page });
    const navigate = label => clickButton(page, '.sidebar nav button', label);
    const source = '.thread-composer .markdown-source';
    async function submit(scope, secret, status) {
      await page.locator(scope + ' [name="username"]').fill('owner');
      await page.locator(scope + ' [name="password"]').fill(secret);
      const [response] = await Promise.all([
        page.waitForResponse(response => response.url() === origin + '/api/auth/login' && response.request().method() === 'POST'),
        page.keyboard.press('Enter'),
      ]);
      assert.equal(response.status(), status, 'Form submission returns the expected login result');
    }

    await page.goto(origin);
    await page.waitForSelector('.login-panel form');
    await page.locator('.login-help summary').click();
    await page.waitForSelector('.login-help[open] p', { visible: true });
    await shot('login-help-expanded');
    await page.locator('.login-panel form button').click();
    await page.waitForFunction(() => document.activeElement?.matches('input[name=username]:invalid') &&
      document.activeElement.validity.valueMissing);
    await shot('login-required');
    await submit('.login-panel', 'wrong-fixture-value', 401);
    await page.waitForFunction(() => document.querySelector('.login-panel [role=alert]')?.innerText.includes('账号或密码错误'));
    await page.locator('.login-panel [name=password]').fill('');
    await shot('login-password-error');
    await submit('.login-panel', password, 200);
    await page.waitForSelector(source);

    await page.locator('.guide-toggle').click();
    await page.waitForSelector('.guide-toggle[aria-expanded=true]');
    await page.waitForSelector('.guide-step', { visible: true });
    await shot('dashboard-guide-expanded');
    await page.locator('.getting-started .guide-heading > .text-button').click();
    await page.waitForSelector('.getting-started', { hidden: true });
    await page.reload({ waitUntil: 'networkidle0' });
    await page.waitForSelector(source);
    assert.equal(await page.$('.getting-started'), null);
    await shot('dashboard-guide-dismissed');
    await navigate('使用指南');
    await page.locator('.guide-page .guide-step').click();
    await page.waitForSelector('.settings-page[data-settings-group=site] .settings-grid');

    const prefs = '.sidebar .studio-preferences';
    if (!await page.$eval(prefs, node => node.open)) await page.locator(prefs + ' summary').click();
    await page.locator(prefs + ' .appearance-link').click();
    await page.waitForSelector('.settings-page[data-settings-group=appearance]');
    const choose = chooser(page);
    await choose('extra.style.color_scheme', 'dark');
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    await shot('appearance-device-dark');
    await page.reload({ waitUntil: 'networkidle0' });
    await page.waitForSelector(source);
    assert.equal(await page.$eval('html', node => node.dataset.theme), 'dark');
    if (!await page.$eval(prefs, node => node.open)) await page.locator(prefs + ' summary').click();
    await page.locator(prefs + ' .theme-switch').click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');

    const draft = '傍晚整理了三张照片，想留到明天再写。';
    await expandQuickThread(page);
    await page.locator(source).fill(draft);
    await navigate('文章');
    await page.waitForSelector('.content-library');
    await navigate('工作台');
    await page.waitForSelector('.composer-recovery');
    await shot('dashboard-local-draft-found');
    await page.locator('.composer-recovery button:first-of-type').click();
    await page.waitForFunction((selector, expected) => document.querySelector(selector)?.value === expected, {}, source, draft);
    await page.waitForSelector('.composer-recovery', { hidden: true });
    await shot('dashboard-local-draft-restored');

    await navigate('文章');
    await page.locator('.content-row[data-path="content/articles/welcome/index.md"]').click();
    const editor = '.editor-page .markdown-source';
    await page.locator(editor).fill(draft);
    await page.locator('.editor-file-location > summary').click();
    await page.locator('.editor-file-actions .danger').click();
    const deletion = '.delete-content-dialog[open]';
    await page.waitForSelector(deletion + ' .delete-content-confirm:enabled');
    const logoutStatus = await page.evaluate(async () => {
      const session = await (await fetch('/api/auth/session')).json();
      return (await fetch('/api/auth/logout', { method: 'POST', headers: { 'X-CSRF-Token': session.csrf } })).status;
    });
    assert.equal(logoutStatus, 200);
    // A read of the other language versions after logout opens reauthentication above the review.
    const scope = deletion + ' .delete-content-scope select';
    await page.focus(scope);
    await page.select(scope, 'all');
    const reauth = '.reauth-backdrop[open]';
    await page.waitForSelector(reauth + ' [name=username]');
    for (const key of ['Tab', 'Escape']) {
      await page.keyboard.press(key);
      assert.equal(await page.$eval(reauth, node => node.matches(':modal') && node.contains(document.activeElement)), true);
    }
    assert.equal(await page.$eval('.studio-shell', node => node.inert), true);
    await shot('session-expired-over-review');
    await submit(reauth, password, 200);
    await page.waitForSelector(reauth, { hidden: true });
    await page.waitForFunction(selector => document.querySelector(selector)?.contains(document.activeElement), {}, deletion);
    assert.equal(await page.$eval(editor, field => field.value), draft);
    await shot('session-review-focus-restored');
    await page.keyboard.press('Escape');
    await page.waitForSelector(deletion, { hidden: true });
    assert.equal(await page.$eval(editor, field => field.value), draft);
    assert.equal(documentWrites, 0, 'The review and local draft flow never write a content document');
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}
