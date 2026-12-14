import { expandQuickThread } from './dashboard-actions.mjs';
import assert from 'node:assert/strict';
import {withExtraPage} from './ux-extra-page.mjs';
import {clickButton} from './ux-workspace.mjs';

export async function captureExtraSettings(options) {
  const {capture} = options;
  let revision, oidcSession, checks = 0;
  const json = (req, body, status = 200) => req.respond({status, contentType:'application/json', body:JSON.stringify(body)});
  await withExtraPage(options, async page => {
    const navigate = label => clickButton(page, '.sidebar nav button', label);
    const shot = name => capture(name, {page});
    await page.waitForSelector('.home-grid .empty-state');
    assert.equal(await page.$('.home-grid .content-row'), null);
    await shot('dashboard-no-articles');
    await navigate('动态页面');
    await page.waitForSelector('[data-settings-group="activity"] .settings-grid');
    assert.equal(await page.$('[name=activity-language]'), null);
    await shot('settings-activity-one-language');
    const loaded = page.waitForResponse(r => new URL(r.url()).pathname === '/api/settings/theme');
    await navigate('主题维护');
    revision = (await (await loaded).json()).revision;
    assert.ok(revision);
    const check = () => clickButton(page, '.theme-update-controls button', '检查更新');
    await check();
    await page.waitForSelector('[data-settings-group="theme"] .notice.error');
    await shot('theme-check-failed');
    await check();
    await page.waitForFunction(() => document.querySelector('.theme-version-result')?.innerText.includes('1.2.3'));
    assert.equal(checks, 2);
    await shot('theme-check-recovered');
    await navigate('工作台');
    await expandQuickThread(page);
    await page.locator('.thread-composer textarea').fill('只属于首位测试编辑的未发布草稿');
    const leave = async dialog => {
      assert.equal(dialog.type(), 'confirm');
      assert.match(dialog.message(), /未保存/);
      await dialog.accept();
    };
    page.on('dialog', leave);
    try { await navigate('文章'); } finally { page.off('dialog', leave); }
    await page.waitForSelector('.content-library');
    const session = await page.evaluate(async () => (await fetch('/api/auth/session')).json());
    assert.ok(session.identity.id && session.csrf);
    oidcSession = {...session, identity:{id:'second-synthetic-editor', name:'示例编辑', method:'oidc'}};
    await page.reload({waitUntil:'networkidle0'});
    await page.waitForSelector('.thread-composer textarea');
    await page.waitForFunction(() => document.querySelector('.sidebar-bottom')?.innerText.includes('OIDC'));
    assert.equal(await page.$('.composer-recovery'), null);
    assert.equal(await page.$eval('.thread-composer textarea', el => el.value), '');
    await page.setViewport({width:390,height:844});
    await page.locator('.mobile-tabbar .mobile-menu').click();
    await page.waitForSelector('.more-page');
    await shot('more-oidc-account');
  }, async (request, url) => {
    if (url.pathname === '/api/content') await json(request, []);
    else if (url.pathname === '/api/content-languages') await json(request, {defaultLanguage:'en', languages:['en']});
    else if (url.pathname === '/api/auth/session' && oidcSession) await json(request, oidcSession);
    else if (url.pathname === '/api/theme-update' && request.method() === 'GET') {
      if (++checks === 1) await json(request, {error:'暂时无法读取版本。'}, 503);
      else await json(request, {revision, channel:'latest', pinned:false, currentVersion:'1.2.3', channelVersion:'1.2.3', destination:'file'});
    } else return false;
    return true;
  }, page => capture('login-password-pending', {page}));
}
