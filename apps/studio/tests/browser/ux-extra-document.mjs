import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { clickButton } from './ux-workspace.mjs';
import { withExtraPage } from './ux-extra-page.mjs';

async function checkBrowserZoom(browser, page, studio) {
  const directory = join(studio, 'test-results', 'ux-capture', 'zoom');
  await mkdir(directory, { recursive: true });
  const settings = await browser.newPage();
  const client = await page.createCDPSession();
  const rows = [];
  let original;
  async function measure(name) {
    const row = await page.evaluate(() => ({
      width:innerWidth, height:innerHeight, dpr:devicePixelRatio, textScale:visualViewport.scale,
      contentWidth:document.documentElement.scrollWidth, lang:document.documentElement.lang,
      theme:document.documentElement.dataset.theme, url:location.href, browser:navigator.userAgent,
      sourceVisible:!!document.querySelector('.markdown-source')?.getClientRects().length,
    }));
    row.name = name;
    row.file = name + '.png';
    rows.push(row);
    await page.screenshot({path:join(directory, row.file)});
    return row;
  }
  try {
    // Remove CDP's device override so the browser's own page zoom controls layout and DPR.
    await client.send('Emulation.clearDeviceMetricsOverride');
    await settings.goto('chrome://settings/appearance', {waitUntil:'domcontentloaded'});
    original = await settings.evaluate(() => chrome.settingsPrivate.getDefaultZoom());
    await page.bringToFront();
    const before = await measure('editor-browser-default');
    assert.equal(original, 1, 'Runner Chrome starts with 100% page zoom');
    await settings.evaluate(() => chrome.settingsPrivate.setDefaultZoom(2));
    await page.waitForFunction(({width, dpr}) => Math.abs(innerWidth * 2 - width) <= 2 && devicePixelRatio >= 1.9 * dpr,
      {timeout:8000}, before);
    await page.focus('.markdown-source');
    await page.keyboard.press('Tab');
    await page.keyboard.down('Shift');
    await page.keyboard.press('Tab');
    await page.keyboard.up('Shift');
    assert.equal(await page.$eval('.markdown-source', field => field === document.activeElement), true);
    const enlarged = await measure('editor-browser-200');
    assert.equal(enlarged.textScale, before.textScale, 'Browser zoom reflows the layout at unchanged pinch scale');
    assert.ok(enlarged.contentWidth <= enlarged.width + 1, 'Editor fits the zoomed layout viewport');
    assert.equal(enlarged.sourceVisible, true);
  } finally {
    try {
      if (original !== undefined) {
        await settings.evaluate(value => chrome.settingsPrivate.setDefaultZoom(value), original);
        if (rows.length) {
          await page.waitForFunction(width => Math.abs(innerWidth - width) <= 1, {timeout:8000}, rows[0].width);
          await measure('editor-browser-restored');
        }
      }
    } finally {
      await writeFile(join(directory, 'report.json'),
        JSON.stringify({commit:process.env.GITHUB_SHA, method:'Chrome default page zoom', rows}, null, 2));
      await client.detach();
      await settings.close();
    }
  }
}

export async function captureExtraDocument({browser, studio, origin, capture, password}) {
  await withExtraPage({browser, origin, password}, async page => {
    await clickButton(page, '.sidebar nav button', '页面');
    await page.locator('.content-row[data-path="content/pages/legacy-subscribe.md"]').click();
    await clickButton(page, '.page-editor-tabs button', '正文与属性');
    await page.waitForSelector('.editor-page .markdown-source', {visible:true});
    const source = '.editor-page .markdown-source';
    const tabs = '.editor-tabs button';
    const rich = tabs + ':nth-child(2)';
    const original = await page.$eval(source, field => field.value);
    assert.match(original, /\{\{\s*subscribe_list\(\)\s*\}\}/);
    await page.waitForSelector(rich + ':disabled');
    await page.waitForFunction(() => Array.from(document.querySelectorAll('.editor-hint')).some(hint =>
      hint.textContent.includes('shortcode') && hint.getClientRects().length));
    const mark = original.indexOf('{{');
    await page.$eval(source, (field, mark) => { field.focus(); field.setSelectionRange(mark, mark + 2); }, mark);
    const showSelection = () => page.$eval(source, field => {
      field.focus({preventScroll:true});
      field.scrollIntoView({block:'center', behavior:'instant'});
    });
    await capture('page-shortcode-source', {page, beforeEvidence:showSelection});
    await clickButton(page, tabs, '预览');
    await page.waitForSelector('.markdown-preview', {visible:true});
    assert.ok(await page.$eval('.markdown-preview', element => element.textContent.includes('subscribe_list')));
    await capture('page-shortcode-preview', {page});
    await clickButton(page, tabs, 'Markdown');
    await page.waitForSelector(source);
    const restored = await page.$eval(source, field => ({
      text:field.value, start:field.selectionStart, end:field.selectionEnd,
    }));
    assert.equal(restored.text, original, 'Source and preview preserve shorthand syntax byte-for-byte');
    const selection = {before:[mark, mark + 2], after:[restored.start, restored.end]};
    console.log('Shortcode selection across preview', selection);
    await writeFile(join(studio, 'test-results', 'ux-capture', 'shortcode-selection.json'), JSON.stringify(selection));
    assert.ok(await page.$eval('.editor-tabs button:first-child', button => button === document.activeElement),
      'Returning from preview keeps keyboard focus on the selected mode control');
    await capture('page-shortcode-returned', {page, beforeEvidence:showSelection});
    assert.deepEqual(selection.after, selection.before,
      'Preview roundtrip restores the source selection');
    await page.locator(source).fill('周记预览');
    await page.waitForSelector(rich + ':enabled');
    await clickButton(page, tabs, '可视化编辑');
    await page.waitForSelector('.vditor-ir [contenteditable=true]', {visible:true});
    await clickButton(page, tabs, 'Markdown');
    assert.equal((await page.$eval(source, field => field.value)).trim(), '周记预览');
    await page.locator(source).fill(original);
    await page.waitForSelector(rich + ':disabled');
    await checkBrowserZoom(browser, page, studio);
    const lines = Array.from({length:180}, (_, index) => '周记第 ' + (index + 1) + ' 行');
    const longText = lines.join('\n');
    await page.locator(source).fill(longText);
    const readPosition = field => ({
      start:field.selectionStart, end:field.selectionEnd, direction:field.selectionDirection, scrollTop:field.scrollTop,
    });
    const layout = await page.$eval(source, (field, offset) => {
      field.focus();
      field.setSelectionRange(offset, offset + 5, 'backward');
      // The full editor grows with the article. Scroll the page to its middle.
      field.scrollIntoView({ block: 'center', behavior: 'instant' });
      return { pageTop: scrollY, height: field.clientHeight, viewport: innerHeight, content: field.scrollHeight };
    }, longText.indexOf(lines[90]));
    const before = await page.$eval(source, readPosition);
    assert.ok(layout.pageTop > 0 && layout.height > layout.viewport, 'The long article scrolls with the page');
    assert.ok(layout.content <= layout.height + 1, 'The source must not have a nested scrollbar');
    assert.equal(before.direction, 'backward');
    assert.equal(longText.slice(before.start, before.end), lines[90].slice(0, 5));
    await clickButton(page, tabs, '预览');
    await page.waitForSelector('.markdown-preview', {visible:true});
    await clickButton(page, tabs, 'Markdown');
    await page.waitForSelector(source);
    const after = await page.$eval(source, readPosition);
    assert.equal(await page.$eval(source, field => field.value), longText);
    await writeFile(join(studio, 'test-results', 'ux-capture', 'long-selection.json'), JSON.stringify({before, after}));
    assert.deepEqual(after, before);

  });
}
