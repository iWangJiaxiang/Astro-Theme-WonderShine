// Drive the installed WebView2 release on the isolated Windows acceptance runner.
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';

const [stage, id] = process.argv.slice(2);
assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted');
const appUrl = url => /^(?:https?:\/\/tauri\.localhost|tauri:\/\/localhost)(?:\/|$)/.test(url);
const browserURL = 'http://127.0.0.1:9222';
let browser;
for (let i = 0; i < 60 && !browser; i++) {
  browser = await puppeteer.connect({ browserURL, defaultViewport: null, _isPageTarget: target => target.type() === 'page' || target.type() === 'webview' || appUrl(target.url()) }).catch(() => undefined);
  if (!browser) await delay(1000);
}
assert.ok(browser, 'Installed Studio WebView2 did not start');
try {
  // WebView2 may attach the window before its first navigation commits.
  const target = await browser.waitForTarget(target => appUrl(target.url()), { timeout: 60_000 }).catch(async error => {
    const targets = await fetch(browserURL + '/json/list').then(r => r.json());
    console.error('WebView2 targets:', targets.map(t => [t.type, new URL(t.url).origin]));
    throw error;
  });
  const page = await target.asPage();
  if (stage === 'baseline') {
    await page.evaluate(id => localStorage.setItem('wondershine.native.workspaces.v1', JSON.stringify([{
      id, label: 'Upgrade fixture', provider: 'generic', url: 'https://fixture.invalid/blog.git',
      branch: 'main', username: '', authorName: 'QA', authorEmail: 'qa@example.invalid',
    }])), id);
    await page.reload();
    // Older baseline releases still require manual selection.
    const record = `[data-workspace-id="${id}"] button`;
    const submit = '.native-connect form button[type="submit"]';
    await page.waitForSelector(`.studio-shell, ${record}, ${submit}`);
    if (!await page.$('.studio-shell')) {
      if (!await page.$(submit)) await page.click(record);
      await page.waitForSelector(submit, { visible: true });
      await page.click(submit);
    }
  }
  await page.waitForSelector('.studio-shell');
  async function clickText(labels) {
    const node = await page.waitForFunction(labels =>
      [...document.querySelectorAll('button, a, [role="button"]')].find(el =>
        el.getClientRects().length && labels.some(label => el.textContent.trim() === label)), {}, labels);
    await node.asElement().click();
  }
  await clickText(['Posts', '文章']);
  await page.waitForFunction(() => document.body.innerText.includes('Upgrade check')).catch(async error => {
    console.error(stage + ' post library:', await page.evaluate(() => document.body.innerText.slice(-4000)));
    throw error;
  });
  console.log(stage + ': opened the saved workspace and found its draft in the post library');
} finally {
  browser.disconnect();
}
