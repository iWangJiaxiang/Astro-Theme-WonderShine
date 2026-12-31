import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parse } from 'smol-toml';
import { openImagePicker } from './image-picker.mjs';
import { revealField } from './controls.mjs';

export async function checkPageManagement({ page, base, screenshots, click, heading, fill, delayNextDocumentSave }) {
  const openPage = async (path, { settings = true } = {}) => {
    await click('页面'); await heading('页面');
    // Cached rows can appear before the library restores the previous scroll
    // position. Click only after the refresh and a stable target rectangle.
    const target = `.list-card:not([aria-busy="true"]) .content-row[data-path="${path}"]`;
    await page.waitForSelector(target);
    assert.equal(await page.$$eval('.content-library .content-row', rows => rows.some(row => row.innerText.includes('_index.md'))), false);
    await page.locator(target).click();
    if (!settings) return;
    await page.waitForSelector('.page-editor-tabs');
    await click('页面设置');
  };
  const checkSaveOwner = async owner => {
    const selector = `.topbar .page-actions .${owner}-save-actions .save-button-toggle`;
    assert.ok(await page.$(selector), `${owner} save options belong in the navigation bar`);
    assert.equal(await page.$$eval('.save-button-toggle', buttons => buttons.length), 1, 'Only the active tab offers save options');
  };
  const saveSettings = async () => {
    await checkSaveOwner('settings');
    await click('本地保存设置');
    await page.waitForSelector('.embedded-settings .notice.success');
  };
  const config = async () => parse(await readFile(base + '/site/config.toml', 'utf8'));
  const data = async () => parse(await readFile(base + '/site/data.toml', 'utf8'));

  await openPage('content/pages/equipment.md');
  await page.waitForSelector('[name="extra.equipment.big_title"]');
  assert.equal(await page.$eval('.page-editor-tabs [aria-pressed="true"]', el => el.textContent), '页面设置');
  await checkSaveOwner('settings');
  await fill('[name="extra.equipment.big_title"]', 'Studio gear banner');
  assert.equal(await page.$$eval('.settings-group-tabs button', buttons => buttons.find(button => button.textContent === '设备清单').disabled), true);
  await click('正文与属性');
  await checkSaveOwner('editor');
  assert.equal(await page.$eval('button[name="layout"]', select => select.disabled), true);
  await page.click('.page-editor-tabs button:last-child');
  assert.equal(await page.$eval('[name="extra.equipment.big_title"]', input => input.value), 'Studio gear banner');
  await saveSettings(); assert.equal((await config()).extra.equipment.big_title, 'Studio gear banner');
  await click('设备清单');
  await page.locator('[data-edit-entry="equipment.groups.0.items.0"]').click();
  await page.waitForSelector('[name="equipment.groups.0.items.0.name"]');
  await fill('[name="equipment.groups.0.items.0.name"]', 'Studio laptop');
  const field = 'equipment.groups.0.items.0.img';
  const source = 'src/assets/equipments/logo.webp';
  await openImagePicker(page, field);
  await page.waitForSelector('[data-media-path="src/assets/equipments/keyboard.webp"]');
  assert.equal(await page.$('.media-dialog [data-media-path^="public/"]'), null);
  await revealField(page, '.media-upload .upload-actions button');
  const [files] = await Promise.all([
    page.waitForFileChooser(),
    page.locator('.media-upload .upload-actions button').click(),
  ]);
  await files.accept([base + '/site/public/img/logo.webp']);
  await page.waitForSelector(`.media-card.selected[data-media-path="${source}"]`);
  assert.equal(await page.$eval('.media-dialog .media-pending', node => node.textContent), '已选：logo.webp');
  await click('使用这张图片');
  await page.waitForFunction(field => document.querySelector(`[data-image-field="${field}"] img`)?.naturalWidth > 0, {}, field);
  await click('应用更改');
  await click('添加分组');
  await page.waitForSelector('[name="equipment.groups.2.name"]');
  assert.equal(await page.$('[name="equipment.groups.2.display_name"]'), null, 'equipment groups must use equipment schema');
  await fill('[name="equipment.groups.2.name"]', 'Extra devices');
  await click('应用更改');
  await saveSettings(); assert.equal((await data()).equipment.groups[0].items[0].name, 'Studio laptop');
  assert.equal((await data()).equipment.groups[0].items[0].img, source);
  assert.deepEqual(await readFile(base + '/site/' + source), await readFile(base + '/site/public/img/logo.webp'));
  await page.screenshot({ path: screenshots + '/page-equipment-settings.png', fullPage: true });

  await openPage('content/pages/about.md');
  await page.waitForSelector('[name="extra.about.hello"]');
  await fill('[name="extra.about.hello"]', 'Hello from Studio'); await saveSettings();
  await click('技能清单'); await page.waitForSelector('[name="skill.items.0.name"]');
  await fill('[name="skill.items.0.name"]', 'Studio skill'); await saveSettings();
  assert.equal((await config()).extra.about.hello, 'Hello from Studio');
  assert.equal((await data()).skill.items[0].name, 'Studio skill');

  await openPage('content/pages/wechat.md');
  await page.waitForSelector('[name="extra.wechat.name"]');
  await checkSaveOwner('settings');
  await fill('[name="extra.wechat.name"]', 'Studio WeChat');
  const desktop = page.viewport();
  await page.setViewport({ width: 320, height: 568 });
  await page.waitForSelector('.mobile-tabbar:not([hidden])');
  const buttonsFit = await page.$$eval('.topbar .settings-save-actions button', buttons => {
    const header = document.querySelector('.topbar').getBoundingClientRect();
    return buttons.length === 2 && buttons.every(button => {
      const rect = button.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return rect.left >= header.left && rect.right <= header.right && rect.top >= header.top &&
        rect.bottom <= header.bottom && button.contains(hit);
    });
  });
  assert.ok(buttonsFit, 'Both save controls must fit inside the phone navigation bar and be tappable');
  await page.setViewport(desktop);
  await page.waitForSelector('.mobile-tabbar[hidden]');
  await saveSettings();
  assert.equal((await config()).extra.wechat.name, 'Studio WeChat');

  await openPage('content/pages/music.md');
  await page.waitForSelector('[name="extra.tool.nav_music.id"]');
  assert.equal(await page.$('[name="extra.equipment.big_title"]'), null);
  await fill('[name="extra.tool.nav_music.id"]', '987654321'); await saveSettings();
  assert.equal((await config()).extra.tool.nav_music.id, '987654321');

  await openPage('content/pages/legacy-subscribe.md');
  await click('添加渠道');
  await fill('.entry-dialog [name$=".name"]', 'Weekly updates');
  await fill('.entry-dialog [name$=".url"]', '/studio-subscription/');
  await click('应用更改');
  await click('正文与属性');
  assert.equal(await page.$eval('[role=switch][data-field="extra.in_feed"]', input => input.getAttribute('aria-checked') === 'true'), true);
  const subscriptionBody = await page.$eval('.markdown-source', textarea => textarea.value);
  await fill('.markdown-source', '# Subscription without shortcode'); await click('本地保存');
  await page.waitForFunction(() => document.querySelector('.editor-page > .notice.error')?.textContent.includes('先保存或放弃页面设置'));
  assert.ok((await readFile(base + '/site/content/pages/legacy-subscribe.md', 'utf8')).includes('subscribe_list'));
  await page.click('.page-editor-tabs button:last-child');
  assert.equal(await page.$eval('.channel-list .entry-line:last-child small', link => link.textContent), '/studio-subscription/');
  await saveSettings();
  const contentTab = '.page-editor-tabs button:first-child';
  assert.match(await page.$eval(contentTab, button => button.innerText), /正文与属性\s*未保存/,
    'Saving settings must leave the unsaved content visible on its tab');
  await page.click(contentTab);
  await page.waitForSelector('.editor-page > .notice.error', { hidden: true });
  assert.equal(await page.$eval('.markdown-source', input => input.value), '# Subscription without shortcode');
  await page.$eval('[name="date"]', input => {
    if (input.type !== 'date' || input.required) throw new Error('Expected optional publication date');
    input.value = '2020-06-15';
    input.dispatchEvent(new Event('input', { bubbles:true }));
  });
  await revealField(page, '[role=switch][data-field="extra.in_feed"]');
  await page.$eval('[role=switch][data-field="extra.in_feed"]', input => input.scrollIntoView({ block:'center' }));
  await page.screenshot({ path: screenshots + '/page-feed-properties.png' });
  const releaseSave = delayNextDocumentSave();
  try {
    await click('本地保存');
    await page.waitForFunction(() => document.querySelector('.page-editor-tabs button:last-child')?.disabled);
    assert.equal(await page.$eval('.page-settings-pane', pane => pane.inert), true, 'settings must stay inert during a pending content save');
  } finally { releaseSave(); }
  await page.waitForSelector('.editor-page > .notice.success');
  assert.match(await readFile(base + '/site/content/pages/legacy-subscribe.md', 'utf8'), /^date\s*=\s*"?2020-06-15/m);
  await fill('.markdown-source', subscriptionBody); await click('本地保存');
  await page.waitForSelector('.editor-page > .notice.success');
  await page.click('.page-editor-tabs button:last-child');
  assert.equal((await config()).extra.subscribe.channels.at(-1).url, '/studio-subscription/');

  await openPage('content/pages/archives.md');
  await page.waitForSelector('.embedded-settings .settings-grid [name="extra.sidebar.widgets.indexWidget.0.widget"]');
  await openPage('content/pages/privacy.md', { settings: false });
  await page.waitForFunction(() => document.querySelector('.editor-hint')?.innerText.includes('没有独立的模板配置'));
  assert.equal(await page.$('.page-editor-tabs'), null, 'A plain page does not offer an empty settings tab');
  assert.equal(await page.$('.embedded-settings'), null);
  await checkSaveOwner('editor');

  await openPage('content/pages/friends.md');
  await page.waitForSelector('.embedded-settings .settings-grid');
  await click('静态友链清单'); await page.waitForSelector('.embedded-settings .settings-grid');
  await click('添加分组');
  await page.waitForSelector('[name="friend.groups.0.display_name"]');
  await fill('[name="friend.groups.0.display_name"]', 'Studio friends');
  await click('应用更改');
  await click('添加友链');
  await fill('[name="friend.groups.0.items.0.display_name"]', 'Example');
  await fill('[name="friend.groups.0.items.0.url"]', 'https://example.com');
  await openImagePicker(page, 'friend.groups.0.items.0.logo');
  await page.locator('dialog.media-dialog[open] .media-card:not(:disabled)').click();
  await click('使用这张图片');
  assert.equal(await page.$('[data-image-field="friend.groups.0.items.0.logo"] .image-field-preview'), null, 'TOML backup icons must not render previews');
  assert.equal(await page.$eval('[data-image-field="friend.groups.0.items.0.logo"] label', el => el.textContent), '备用图标');
  await click('应用更改');
  await saveSettings(); assert.equal((await data()).friend.groups[0].items[0].display_name, 'Example');

  await click('文章'); await heading('文章'); await page.waitForSelector('.content-row');
  assert.equal(await page.$$eval('.content-library .content-row', rows => rows.some(row => row.innerText.includes('_index.md') || row.dataset.path.endsWith('/_index.md'))), false);
  await click('合集管理'); await heading('合集管理');
  await page.waitForSelector('.content-row[data-path="content/collections/docs/_index.md"]');
  assert.equal(await page.$('.content-row[data-path="content/collections/_index.md"]'), null);
  await page.click('.content-row[data-path="content/collections/docs/_index.md"]');
  await page.waitForSelector('.content-row[data-path="content/collections/docs/user/_index.md"]');
  const sectionTitle = await page.$eval('.collection-navigation nav button:last-child', button => button.textContent);
  assert.equal(await page.$eval('.content-library h1', heading => heading.textContent), sectionTitle);
  await page.click('.content-row[data-path="content/collections/docs/user/_index.md"]');
  await page.waitForSelector('.content-row[data-path="content/collections/docs/user/01 intro.md"]');
  await page.screenshot({ path: screenshots + '/collection-library.png', fullPage: true });
  await page.click('.content-row[data-path="content/collections/docs/user/01 intro.md"]');
  await page.waitForSelector('.markdown-source'); await page.click('.topbar .page-back');
  await page.waitForSelector('.content-row[data-path="content/collections/docs/user/01 intro.md"]');
  await page.click('.topbar .search-trigger');
  await fill('.topbar input[aria-label="搜索内容"]', 'Browser chapter');
  await page.waitForSelector('.content-row[data-path="content/collections/studio-column/studio-collection/chapter/index.md"]');
  assert.equal(await page.$$eval('.content-library .content-row', rows => rows.some(row => row.innerText.includes('_index.md'))), false);
  console.log('PASS: clean hierarchical libraries, template-specific config/data forms, separate saves, shared-config draft guards and settings persistence.');
}
