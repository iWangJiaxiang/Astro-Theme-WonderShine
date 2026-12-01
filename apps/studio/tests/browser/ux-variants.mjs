import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chooser, revealField } from './controls.mjs';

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
    await page.locator(`.content-row[data-path="content/pages/${slug}.md"]`).click();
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
}
