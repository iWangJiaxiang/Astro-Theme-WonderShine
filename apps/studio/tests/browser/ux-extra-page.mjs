import assert from 'node:assert/strict';
import {prepareCapture} from './ux-capture.mjs';

export async function withExtraPage({browser, origin, password}, run, intercept, loginPending) {
  const context = await browser.createBrowserContext();
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    let pending;
    page.on('pageerror', error => errors.push(error.message));
    await prepareCapture(page);
    await page.evaluateOnNewDocument(() => Object.defineProperty(navigator, 'languages', {get: () => ['zh-CN']}));
    await page.setViewport({width:1440, height:900});
    await page.setRequestInterception(true);
    page.on('request', async request => {
      const url = new URL(request.url());
      if (url.protocol === 'data:' || url.protocol === 'blob:') return request.continue();
      if (url.origin !== origin) return request.abort();
      if (loginPending && url.pathname === '/api/auth/login' && !pending) { pending = request; return; }
      if (await intercept?.(request, url)) return;
      return request.continue();
    });
    await page.goto(origin);
    await page.locator('[name=username]').fill('owner');
    await page.locator('[name=password]').fill(password);
    await page.locator('.login-panel form button').click();
    if (loginPending) {
      await page.waitForSelector('.login-panel form button:disabled');
      await loginPending(page);
      assert.ok(pending);
      await pending.continue();
    }
    await page.waitForSelector('.thread-composer textarea');
    await run(page);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}
