// Inspect Android's real IME, system font scale and WebView on a disposable emulator.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';

assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted');
const app = 'wang.jiaxiang.wondershine_studio';
const output = 'apps/studio/test-results/android-accessibility';
const artifacts = 'temp/studio-artifacts';
const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', timeout: args[0] === 'install' ? 120000 : 30000 }).trim();
async function waitFor(read, label) {
  for (let i = 0; i < 60; i++) {
    if (await read()) return;
    await delay(500);
  }
  throw Error('Timed out waiting for ' + label);
}
mkdirSync(output, { recursive: true });
const oldScale = adb('shell', 'settings', 'get', 'system', 'font_scale');
const oldKeyboard = adb('shell', 'settings', 'get', 'secure', 'show_ime_with_hard_keyboard');
function restore(group, key, value) {
  if (value === 'null') adb('shell', 'settings', 'delete', group, key);
  else adb('shell', 'settings', 'put', group, key, value);
}
const rows = [];
try {
  adb('install', '-r', join(artifacts, readdirSync(artifacts).find(name => name.endsWith('.apk'))));
  adb('shell', 'settings', 'put', 'secure', 'show_ime_with_hard_keyboard', '1');
  for (const scale of ['1.0', '1.5']) {
    adb('shell', 'settings', 'put', 'system', 'font_scale', scale);
    adb('shell', 'am', 'force-stop', app);
    adb('shell', 'monkey', '-p', app, '1');
    const url = 'http://127.0.0.1:9222';
    await waitFor(async () => {
      const pid = adb('shell', 'pidof ' + app + ' || true');
      if (!pid) return false;
      adb('forward', 'tcp:9222', 'localabstract:webview_devtools_remote_' + pid);
      return fetch(url + '/json/list').then(r => r.json()).then(list => list.some(t => t.url.includes('tauri.localhost'))).catch(() => false);
    }, 'Studio WebView');
    const browser = await puppeteer.connect({ browserURL: url, defaultViewport: null });
    try {
      const page = (await browser.pages()).find(p => p.url().includes('tauri.localhost'));
      const field = '.connection-url input';
      await page.waitForSelector(field, { visible: true });
      async function capture(state) {
        const name = 'font-' + scale + '-' + state;
        await page.evaluate(() => document.fonts.ready.then(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
        // ADB captures the last frame presented by the system compositor.
        await delay(500);
        writeFileSync(join(output, name + '.png'), execFileSync('adb', ['exec-out', 'screencap', '-p']));
        const metrics = await page.evaluate(selector => {
          const rect = el => el.getBoundingClientRect().toJSON();
          const heading = document.querySelector('h1'), input = document.querySelector(selector);
          const text = document.createRange(); text.selectNodeContents(heading);
          text.setEnd(heading.firstChild, heading.textContent.match(/^\S+/)[0].length);
          const viewport = visualViewport;
          return { viewport: [viewport.width, viewport.height, viewport.offsetTop], dpr: devicePixelRatio,
            width: innerWidth, scrollWidth: document.documentElement.scrollWidth, heading: rect(heading),
            headingText: text.getBoundingClientRect().toJSON(), field: rect(input), focused: document.activeElement === input,
            fieldFont: getComputedStyle(input).fontSize, font: getComputedStyle(heading).fontSize,
            padding: getComputedStyle(document.querySelector('.native-connect')).padding, value: input.value };
        }, field);
        rows.push({ name, scale: adb('shell', 'settings', 'get', 'system', 'font_scale'), ...metrics });
        writeFileSync(join(output, 'measurements.json'), JSON.stringify(rows, null, 2));
        return metrics;
      }
      await capture('start');
      await page.tap(field);
      await waitFor(() => /mInputShown=true|mIsInputViewShown=true/.test(adb('shell', 'dumpsys', 'input_method')), 'visible system keyboard');
      adb('shell', 'input', 'text', 'https://fixture.invalid/blog.git');
      await page.waitForFunction(s => document.querySelector(s).value.endsWith('/blog.git'), {}, field);
      await capture('ime');
      adb('shell', 'input', 'keyevent', 'BACK');
      // dumpsys also lists previous IME sessions. Capture the actual window and viewport after Back.
      await delay(900);
      writeFileSync(join(output, 'ime-after-back-' + scale + '.txt'), adb('shell', 'dumpsys', 'input_method'));
      await capture('dismissed');
    } finally { await browser.disconnect(); }
  }
} finally {
  restore('system', 'font_scale', oldScale);
  restore('secure', 'show_ime_with_hard_keyboard', oldKeyboard);
  adb('shell', 'am', 'force-stop', app);
}

for (const scale of ['1.0', '1.5']) {
  const [initial, editing, dismissed] = rows.filter(row => row.scale === scale);
  assert.ok(editing.focused && editing.field.top >= editing.viewport[2] - 1 &&
    editing.field.bottom <= editing.viewport[1] + editing.viewport[2] + 1, 'Focused URL is covered by the IME');
  assert.ok(editing.viewport[1] < initial.viewport[1], 'IME did not reduce the visible viewport');
  assert.equal(dismissed.viewport[1], initial.viewport[1], 'Usable height must recover after IME dismissal');
  assert.equal(initial.scrollWidth, initial.width, 'Content overflows horizontally');
}
const starts = rows.filter(row => row.name.endsWith('-start'));
assert.ok(starts[1].headingText.width > starts[0].headingText.width + 1, 'System font scaling did not enlarge heading text');
