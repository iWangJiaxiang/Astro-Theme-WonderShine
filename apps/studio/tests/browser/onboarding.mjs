import assert from 'node:assert/strict';

export async function checkOnboarding({ page, click, heading, screenshots }) {
  await page.waitForSelector('.getting-started:not(.guide-page)');
  const toggle = '.getting-started .guide-toggle';
  assert.equal(await page.$eval(toggle, el => el.getAttribute('aria-expanded')), 'false');
  assert.match(await page.$eval('.guide-connection', el => el.innerText), /本地站点/);
  assert.equal(await page.$eval(toggle + ' .content-group-action', el => el.innerText), '展开');
  await page.focus(toggle);
  await page.keyboard.press('Enter');
  assert.equal(await page.$eval(toggle, el => el.getAttribute('aria-expanded')), 'true');
  assert.match(await page.$eval('.getting-started', el => el.innerText), /保存会直接修改站点文件/);
  await page.select('.language-switcher select', 'en');
  await page.waitForFunction(() => document.querySelector('#guide-title .content-group-title')?.textContent === 'Start here');
  assert.equal(await page.$eval(toggle + ' .content-group-action', el => el.innerText), 'Collapse');
  const copy = await page.$eval('.getting-started', el => el.innerText);
  assert.equal(/[\u3400-\u9fff]/.test(copy), false, 'onboarding copy must be fully translated');
  for (const width of [1440, 390, 320]) {
    await page.setViewport({ width, height: width === 1440 ? 1000 : 844 });
    if (width < 760) await page.waitForFunction(() => document.querySelector('.sidebar').getBoundingClientRect().right <= 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'onboarding fits at ' + width);
  }
  await page.screenshot({ path: screenshots + '/onboarding-mobile-en.png', fullPage: true });
  await click('Dismiss guide');
  assert.equal(await page.$('.getting-started'), null);
  await page.reload({ waitUntil: 'networkidle0' });
  await heading('What will you write today?');
  await page.waitForSelector('.thread-composer');
  assert.equal(await page.$('.getting-started'), null, 'dismissal survives reload');
  await page.setViewport({ width: 1440, height: 1000 });
  await click('User guide'); await heading('User guide');
  assert.ok(await page.$('.guide-page'), 'dismissed guide can be reopened');
  await page.$eval('.guide-step', el => el.click());
  await heading('Site information');
  await page.select('.language-switcher select', 'zh-CN');
  await click('工作台'); await heading('今天，写点什么？');
  assert.equal(await page.$('.getting-started'), null);
  const oldDraft = 'studio-draft:password:owner:content/articles/never-saved/index.md';
  const otherDraft = 'studio-draft:password:another:content/articles/private/index.md';
  await page.evaluate((oldDraft, otherDraft) => {
    localStorage.setItem(oldDraft, JSON.stringify({ revision: null, body: 'Unsaved text' }));
    localStorage.setItem(otherDraft, JSON.stringify({ revision: null, body: 'Other user' }));
  }, oldDraft, otherDraft);
  await click('使用指南'); await heading('使用指南');
  await page.locator('.guide-page [data-section="tools"]').click();
  const recovered = await page.evaluate(async (oldDraft, otherDraft) => {
    const createUrl = URL.createObjectURL;
    let backup;
    URL.createObjectURL = file => {
      backup = file;
      return createUrl(file);
    };
    try {
      const button = [...document.querySelectorAll('.guide-page button')].find(item => item.innerText.trim() === '单独导出旧版草稿');
      button.click();
      return { retained: !!localStorage.getItem(oldDraft), files: JSON.parse(await backup.text()).files };
    } finally {
      URL.createObjectURL = createUrl;
      localStorage.removeItem(oldDraft);
      localStorage.removeItem(otherDraft);
    }
  }, oldDraft, otherDraft);
  assert.deepEqual(recovered, {
    retained: true,
    files: [{ path: 'content/articles/never-saved/index.md', local: true, text: 'Unsaved text' }],
  });
  await page.locator('.guide-page [data-section="faq"]').click();
  const faq = '.guide-page > details:first-of-type > summary';
  await page.focus(faq);
  await page.keyboard.down('Shift');
  await page.keyboard.press('Tab');
  await page.keyboard.up('Shift');
  await page.keyboard.press('Tab');
  const state = () => page.$eval(faq, summary => ({
    open: summary.parentElement.open,
    action: summary.querySelector('.content-group-action').innerText,
    visibleAnswer: summary.nextElementSibling.getClientRects().length > 0 && summary.nextElementSibling.checkVisibility(),
    focus: summary.matches(':focus-visible') && parseFloat(getComputedStyle(summary).outlineWidth) > 0,
    marker: getComputedStyle(summary).listStyleType,
    icon: !!summary.querySelector('svg') || /[▶▼►▸▾]/.test(summary.innerText),
    after: getComputedStyle(summary, '::after').content,
  }));
  const closed = { open: false, action: '展开', visibleAnswer: false, focus: true, marker: 'none', icon: false, after: 'none' };
  assert.deepEqual(await state(), closed);
  await page.keyboard.press('Enter');
  assert.deepEqual(await state(), { ...closed, open: true, action: '收起', visibleAnswer: true });
  await page.screenshot({ path: screenshots + '/content-group-open-focus.png' });
  await page.keyboard.press('Space');
  assert.deepEqual(await state(), closed);
  await page.screenshot({ path: screenshots + '/onboarding-guide-zh.png', fullPage: true });
  await click('工作台'); await heading('今天，写点什么？');
  console.log('PASS: bilingual first-use guide, mobile layout, dismissal persistence, reopening and direct settings navigation.');
}
