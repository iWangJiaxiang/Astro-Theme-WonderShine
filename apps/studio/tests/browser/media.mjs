import assert from 'node:assert/strict';
import { mkdir, cp, readFile, unlink, writeFile } from 'node:fs/promises';
import { parse } from 'smol-toml';
import { splitDocument } from '../../server/content.ts';
import { chooser } from './controls.mjs';
import { openImagePicker } from './image-picker.mjs';

export async function checkMedia({ page, base, theme, screenshots, click, heading, fill }) {
  const shared = 'public/img/媒体 配图.webp', local = 'content/articles/studio-browser-test/封面 配图.webp';
  await mkdir(base + '/site/public/img', { recursive: true });
  await cp(theme + '/public/img/logo.webp', base + '/site/' + shared);
  await cp(theme + '/public/img/logo.webp', base + '/site/' + local);
  await writeFile(base + '/site/public/img/preview.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><script>parent.mediaScriptExecuted=true</script><rect width="32" height="32" fill="#425aef"/></svg>');
  const chooseImage = async (name, path, confirm = true) => {
    await openImagePicker(page, name);
    await fill('dialog.media-dialog[open] [aria-label="搜索仓库图片"]', path.split('/').at(-1));
    await page.waitForSelector(`dialog.media-dialog[open] [data-media-path="${path}"]`);
    await page.click(`dialog.media-dialog[open] [data-media-path="${path}"]`);
    if (confirm) { await click('使用这张图片'); await page.waitForFunction(() => !document.querySelector('dialog.media-dialog[open]')); }
  };
  const deepFolder = 'public/choice-test/one/two';
  const deepImage = base + '/site/' + deepFolder + '/image.webp';
  await mkdir(base + '/site/' + deepFolder, { recursive: true });
  await cp(theme + '/public/img/logo.webp', deepImage);
  await click('媒体库'); await heading('媒体库');
  // These files were written outside Studio after earlier visits cached the listing.
  await page.locator('.topbar .navigation-refresh[aria-label="刷新仓库"][aria-disabled=false]').click();
  const folderButton = path => `.directory-choice[title="${path}"]`;
  const disclosure = path => `.media-directory-row:has(> ${folderButton(path)}) > .directory-disclosure`;
  for (const path of ['public/choice-test', 'public/choice-test/one'])
    await page.locator(disclosure(path) + '[aria-expanded=false]').click();
  await page.locator(folderButton(deepFolder)).click();
  await page.locator(disclosure('public')).click();
  await page.locator(disclosure('public')).click();
  await page.waitForSelector(folderButton(deepFolder) + '[aria-current=location]', { visible: true });
  await page.locator('.directory-all').click();
  await chooser(page)('upload-directory', deepFolder);
  await fill('[aria-label="搜索仓库图片"]', 'image.webp');
  await page.waitForSelector('[data-media-path="' + deepFolder + '/image.webp"]');
  assert.ok((await page.$eval('.upload-destination', node => node.textContent)).includes(deepFolder));
  await unlink(deepImage);
  await page.locator('.topbar .navigation-refresh[aria-label="刷新仓库"][aria-disabled=false]').click();
  await page.waitForFunction(() => document.querySelector('.upload-destination')?.textContent === '请选择保存位置');
  assert.equal(await page.$eval('.upload-file-input', node => node.disabled), true);
  await chooser(page)('upload-directory', 'public/uploads');
  await page.waitForSelector('.upload-file-input:not(:disabled)');
  await fill('[aria-label="搜索仓库图片"]', '媒体 配图');
  await page.waitForSelector(`[data-media-path="${shared}"] img`);
  await page.waitForFunction(path => document.querySelector(`[data-media-path="${path}"] img`)?.naturalWidth > 0, {}, shared);
  await page.click(`[data-media-path="${shared}"]`);
  assert.equal(await page.$eval(`[data-media-path="${shared}"]`, el => el.getAttribute('aria-pressed')), 'true');
  assert.ok(await page.$(`[data-media-path="${shared}"].selected`));
  await click('复制站点路径');
  await page.waitForSelector('[aria-label="已复制的图片路径"]');
  assert.equal(await page.$eval('[aria-label="已复制的图片路径"]', el => el.value), '/img/媒体 配图.webp');
  await page.screenshot({ path: screenshots + '/media-library.png', fullPage: true });
  await page.keyboard.press('Escape');
  await page.waitForSelector('.media-details[open]', { hidden: true });
  await fill('[aria-label="搜索仓库图片"]', 'preview.svg');
  await page.waitForSelector('[data-media-path="public/img/preview.svg"] img');
  await page.waitForFunction(() => document.querySelector('[data-media-path="public/img/preview.svg"] img')?.naturalWidth > 0);
  assert.equal(await page.evaluate(() => window.mediaScriptExecuted), undefined, 'SVG previews must not execute scripts');
  await cp(theme + '/public/img/logo.webp', base + '/site/public/img/new-from-git.webp');
  await page.locator('.topbar .navigation-refresh[aria-label="刷新仓库"][aria-disabled=false]').click(); await fill('[aria-label="搜索仓库图片"]', 'new-from-git');
  await page.waitForSelector('[data-media-path="public/img/new-from-git.webp"]');

  await click('站点信息'); await heading('站点信息');
  await page.waitForSelector('[name="extra.site.logo"]');
  const originalLogo = await page.$eval('[name="extra.site.logo"]', el => el.value);
  await chooseImage('extra.site.logo', shared, false);
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('dialog.media-dialog[open]'));
  assert.equal(await page.$eval('[name="extra.site.logo"]', el => el.value), originalLogo, 'cancel must preserve field value');
  assert.equal(await page.$eval('.page-heading .primary', el => el.disabled), true);
  await chooseImage('extra.site.logo', shared);
  assert.equal(await page.$eval('[name="extra.site.logo"]', el => el.value), '/img/媒体 配图.webp');
  await page.waitForFunction(() => document.querySelector('[data-image-field="extra.site.logo"] img')?.naturalWidth > 0);
  await click('本地保存'); await page.waitForSelector('.notice.success');
  assert.equal(parse(await readFile(base + '/site/config.toml', 'utf8')).extra.site.logo, '/img/媒体 配图.webp');

  const friendsFile = base + '/site/public/data/friends.json';
  const friends = JSON.parse(await readFile(friendsFile, 'utf8'));
  friends.groups[0].links[0].logo = 'https://backup-icon.invalid/original.png';
  friends.groups[0].links[0].local_logo = '/img/媒体 配图.webp';
  await writeFile(friendsFile, JSON.stringify(friends));
  const backupRequests = [];
  const trackBackup = request => { if (request.url().startsWith('https://backup-icon.invalid/')) backupRequests.push(request.url()); };
  page.on('request', trackBackup);
  await click('友链管理'); await heading('友链管理');
  await page.$eval('[name="groups.0.links.0.logo"]', el => el.scrollIntoView());
  await page.waitForFunction(() => document.querySelector('[data-image-field="groups.0.links.0.local_logo"] img')?.naturalWidth > 0);
  assert.equal(await page.$eval('[data-image-field="groups.0.links.0.logo"] label', el => el.textContent), '备用图标地址');
  assert.equal(await page.$('[data-image-field="groups.0.links.0.logo"] .image-field-preview'), null);
  await fill('[name="groups.0.links.0.logo"]', 'https://backup-icon.invalid/edited.png');
  await click('本地保存'); await page.waitForSelector('.notice.success');
  assert.equal(JSON.parse(await readFile(friendsFile, 'utf8')).groups[0].links[0].logo, 'https://backup-icon.invalid/edited.png');
  assert.deepEqual(backupRequests, [], 'backup URLs must not be requested on load or edit');
  page.off('request', trackBackup);
  await chooseImage('groups.0.links.0.logo', shared);
  assert.equal(await page.$('[data-image-field="groups.0.links.0.logo"] .image-field-preview'), null);
  await click('本地保存'); await page.waitForSelector('.notice.success');
  assert.equal(JSON.parse(await readFile(base + '/site/public/data/friends.json', 'utf8')).groups[0].links[0].logo, '/img/媒体 配图.webp');
  await click('关于页设置'); await heading('关于页设置');
  await chooseImage('extra.about.photos.0.url', shared);
  await click('本地保存'); await page.waitForSelector('.notice.success');
  assert.equal(parse(await readFile(base + '/site/config.toml', 'utf8')).extra.about.photos[0].url, '/img/媒体 配图.webp');

  await click('文章'); await heading('文章');
  await page.waitForSelector('.content-row[data-path="content/articles/studio-browser-test/index.md"]');
  await page.click('.content-row[data-path="content/articles/studio-browser-test/index.md"]'); await page.waitForSelector('.markdown-source');
  // A previously conflicted writing draft is intentionally left untouched unless restored.
  await chooseImage('extra.cover', local);
  assert.equal(await page.$eval('[name="extra.cover"]', el => el.value), '封面 配图.webp');
  await chooseImage('extra.global_cover', shared);
  assert.equal(await page.$eval('[name="extra.global_cover"]', el => el.value), '/img/媒体 配图.webp');
  await page.$eval('.markdown-source', el => { el.focus(); el.setSelectionRange(el.value.length, el.value.length); });
  await click('插入图片'); await page.waitForSelector('dialog.media-dialog[open]');
  await fill('dialog.media-dialog[open] [aria-label="搜索仓库图片"]', '媒体 配图');
  await page.waitForSelector(`dialog.media-dialog[open] [data-media-path="${shared}"]`);
  await page.click(`dialog.media-dialog[open] [data-media-path="${shared}"]`); await click('使用这张图片');
  const body = await page.$eval('.markdown-source', node => node.value);
  await fill('.markdown-source', body + '\n![versioned](/img/%E5%AA%92%E4%BD%93%20%E9%85%8D%E5%9B%BE.webp?v=2#detail)\n![colocated](./封面%20配图.webp)');
  await click('本地保存'); await page.waitForSelector('.editor-page > .notice.success');
  const saved = splitDocument(await readFile(base + '/site/content/articles/studio-browser-test/index.md', 'utf8'));
  assert.equal(parse(saved.header).extra.cover, '封面 配图.webp');
  assert.equal(parse(saved.header).extra.global_cover, '/img/媒体 配图.webp');
  assert.match(saved.body, /!\[媒体 配图.webp\]\(\/img\/%E5%AA%92%E4%BD%93%20%E9%85%8D%E5%9B%BE.webp\)/);
  await click('正文预览'); await page.waitForSelector('.markdown-preview img');
  await page.waitForFunction(() => {
    const image = document.querySelector('.markdown-preview img[alt="versioned"]');
    const colocated = document.querySelector('.markdown-preview img[alt="colocated"]');
    return image?.naturalWidth > 0 && new URL(image.src).hash === '#detail' && colocated?.naturalWidth > 0;
  });

  await click('站点信息'); await heading('站点信息');
  await page.setViewport({ width: 390, height: 844 });
  await page.waitForFunction(() => document.querySelector('.sidebar').getBoundingClientRect().right <= 0);
  const picker = 'dialog.media-dialog[open]', currentCard = `${picker} [data-media-path="${shared}"]`;
  const assertCurrentOnly = async (english = false) => {
    await openImagePicker(page, 'extra.site.logo');
    await fill(`${picker} [aria-label="${english ? 'Search repository images' : '搜索仓库图片'}"]`, '媒体 配图');
    await page.waitForSelector(`${currentCard} img`);
    await page.waitForFunction(selector => document.querySelector(selector)?.disabled === false, {}, currentCard);
    assert.equal(await page.$eval(currentCard, el => el.getAttribute('aria-pressed')), 'false');
    assert.equal(await page.$eval(currentCard, el => el.getAttribute('aria-label')), `${english ? 'Current image. Choose image: ' : '当前图片。选择图片：'}${shared}`);
    assert.equal(await page.$eval(currentCard, el => el.classList.contains('selected')), false);
    assert.ok((await page.$eval(currentCard, el => el.textContent)).includes(english ? 'Current image' : '当前图片'));
    assert.equal(await page.$(`${picker} .media-card.selected`), null);
    assert.equal(await page.$eval(`${picker} .media-pending`, el => el.textContent), english ? 'Unchanged. Choose an image to confirm.' : '尚未更改；选择图片后确认');
    assert.equal(await page.$eval(`${picker} .selection-footer .primary`, el => el.disabled), true);
  };
  await page.waitForSelector('[name="extra.site.logo"]');
  const savedLogo = await page.$eval('[name="extra.site.logo"]', el => el.value);
  assert.equal(savedLogo, '/img/媒体 配图.webp');
  await assertCurrentOnly();
  assert.equal(await page.$eval('[name="extra.site.logo"]', el => el.value), savedLogo);
  assert.equal(await page.$eval('.page-heading .primary', el => el.disabled), true);
  assert.ok(await page.$eval(picker, el => el.getBoundingClientRect().width <= innerWidth));
  await page.screenshot({ path: screenshots + '/media-picker-mobile.png' });
  await page.click(currentCard);
  await page.waitForFunction(selector => document.querySelector(selector)?.disabled === false, {}, `${picker} .selection-footer .primary`);
  assert.equal(await page.$eval(currentCard, el => el.getAttribute('aria-pressed')), 'true');
  assert.ok(await page.$(`${currentCard}.selected`));
  await fill(`${picker} input[type=search]`, 'no-match-for-pending-image');
  await page.waitForSelector(`${picker} .selection-footer button:disabled`);
  assert.equal(await page.$(currentCard), null);
  await fill(`${picker} input[type=search]`, '媒体 配图');
  await page.waitForSelector(`${picker} .selection-footer button:not(:disabled)`);
  assert.ok(await page.$(`${currentCard}.selected`));
  await page.screenshot({ path: screenshots + '/media-picker-selected-mobile.png' });
  const contrast = await page.createCDPSession();
  try {
    await contrast.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] });
    await page.waitForFunction(selector =>
      matchMedia('(forced-colors: active)').matches && getComputedStyle(document.querySelector(selector)).forcedColorAdjust === 'none',
      {}, currentCard);
    assert.ok(await page.$eval(currentCard, card => {
      const style = getComputedStyle(card);
      return style.color !== style.backgroundColor && style.borderTopColor === style.backgroundColor;
    }));
    const currentTab = '.mobile-tabbar button[aria-current]';
    assert.ok(await page.$eval(currentTab, button => {
      const selected = getComputedStyle(button);
      const other = getComputedStyle(button.parentElement.querySelector('button:not([aria-current])'));
      const icon = getComputedStyle(button.querySelector('svg'));
      return selected.forcedColorAdjust === 'none' && selected.backgroundColor !== other.backgroundColor
        && icon.stroke === selected.color && icon.backgroundColor === 'rgba(0, 0, 0, 0)'
        && selected.color !== selected.backgroundColor;
    }));
    await page.screenshot({ path: screenshots + '/media-picker-forced-colors.png' });
  } finally {
    await contrast.send('Emulation.setEmulatedMedia', { features: [] });
    await contrast.detach();
  }
  assert.equal(await page.$$eval(`${currentCard} .media-path`, nodes => nodes.filter(node => node.textContent === '当前图片').length), 0);
  assert.equal(await page.$eval(`${picker} .media-pending`, el => el.textContent), '将填写：/img/媒体 配图.webp');
  assert.equal(await page.$eval('[name="extra.site.logo"]', el => el.value), savedLogo, 'clicking current only stages the image');
  assert.equal(await page.$eval('.page-heading .primary', el => el.disabled), true);
  await page.click(`${picker} .card-heading > button.text-button`);
  await page.waitForFunction(() => !document.querySelector('dialog.media-dialog[open]'));
  assert.equal(await page.$eval('[name="extra.site.logo"]', el => el.value), savedLogo, 'cancel discards the pending current image');
  assert.equal(await page.$eval('.page-heading .primary', el => el.disabled), true);
  await page.select('.language-switcher select', 'en'); await heading('Site information');
  await assertCurrentOnly(true);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('dialog.media-dialog[open]'));
  assert.equal(await page.$eval('[name="extra.site.logo"]', el => el.value), savedLogo);
  await page.select('.language-switcher select', 'zh-CN'); await heading('站点信息');

  const versionedLogo = '/img/' + encodeURIComponent('媒体 配图.webp') + '?v=3#logo';
  await fill('[name="extra.site.logo"]', versionedLogo);
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-image-field="extra.site.logo"] .image-field-preview img');
    return image?.naturalWidth > 0 && new URL(image.src).hash === '#logo';
  });
  await assertCurrentOnly();
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('dialog.media-dialog[open]'));
  assert.equal(await page.$eval('[name="extra.site.logo"]', el => el.value), versionedLogo);

  // An unsaved noncanonical value exercises preservation without bypassing revision checks.
  await fill('[name="extra.site.logo"]', shared);
  await assertCurrentOnly();
  assert.equal(await page.$eval('[name="extra.site.logo"]', el => el.value), shared, 'opening must not normalize the original value');
  await page.click(currentCard);
  await page.waitForFunction(selector => document.querySelector(selector)?.disabled === false, {}, `${picker} .selection-footer .primary`);
  assert.equal(await page.$eval('[name="extra.site.logo"]', el => el.value), shared, 'staging must not normalize the original value');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('dialog.media-dialog[open]'));
  assert.equal(await page.$eval('[name="extra.site.logo"]', el => el.value), shared, 'cancel must preserve the exact noncanonical value');
  await fill('[name="extra.site.logo"]', savedLogo);
  assert.equal(parse(await readFile(base + '/site/config.toml', 'utf8')).extra.site.logo, savedLogo, 'picker staging must not save settings');
  await page.setViewport({ width: 1440, height: 1000 });
  console.log('PASS: media library previews, authenticated SVG, refresh, clipboard fallback, nested image forms, colocated/global paths, Markdown insertion, mobile current/pending selection, English labels and noncanonical value preservation.');
}
