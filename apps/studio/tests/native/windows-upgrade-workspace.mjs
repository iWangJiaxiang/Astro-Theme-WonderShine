// Drive the installed WebView2 release on the isolated Windows acceptance runner.
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';

const [stage, id] = process.argv.slice(2);
assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted');
const browserURL = 'http://127.0.0.1:9222';
let browser;
for (let i = 0; i < 60 && !browser; i++) {
  browser = await puppeteer.connect({ browserURL, defaultViewport: null }).catch(() => undefined);
  if (!browser) await delay(1000);
}
assert.ok(browser, 'Installed Studio WebView2 did not start');
try {
  const pages = await browser.pages();
  const page = pages.find(p => new URL(p.url()).hostname === 'tauri.localhost');
  assert.ok(page, 'Studio WebView not found');
  if (stage === 'baseline') {
    await page.evaluate(id => localStorage.setItem('wondershine.native.workspaces.v1', JSON.stringify([{
      id, label: 'Upgrade fixture', provider: 'generic', url: 'https://fixture.invalid/blog.git',
      branch: 'main', username: '', authorName: 'QA', authorEmail: 'qa@example.invalid',
    }])), id);
    await page.reload();
  } else {
    const record = `[data-workspace-id="${id}"] button`;
    await page.waitForSelector(record);
    await page.click(record);
  }
  const submit = '.native-connect form button[type="submit"]';
  await page.waitForSelector(submit, { visible: true });
  await page.click(submit);
  await page.waitForSelector('.studio-shell');
  async function clickText(labels) {
    const node = await page.waitForFunction(labels =>
      [...document.querySelectorAll('button, a, [role="button"]')].find(el =>
        el.getClientRects().length && labels.some(label => el.textContent.trim() === label)), {}, labels);
    await node.asElement().click();
  }
  await clickText(['Posts', '文章']);
  await page.waitForFunction(() => document.body.innerText.includes('Upgrade check'));
  console.log(stage + ': opened the saved workspace and found its draft in the post library');
} finally {
  browser.disconnect();
}
