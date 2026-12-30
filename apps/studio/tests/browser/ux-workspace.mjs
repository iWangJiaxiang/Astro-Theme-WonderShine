import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFile, cp, readFile, unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { hashPassword } from '../../server/password.ts';
import { translate } from '../../shared/i18n.ts';
import { revealField, settingsSaveSuccess } from './controls.mjs';
import { prepareCapture } from './ux-capture.mjs';
import { mobileGitFixture } from './mobile-git-fixture.mjs';

const git = (cwd, ...args) => execFileSync('git', ['-c','user.name=Studio fixture','-c','user.email=fixture@example.test',...args], {
  cwd, stdio:'pipe',
}).toString().trim();

export async function withGitStudio({ browser, base, studio, remote, checkout, holdRead }, run) {
  const reserve = createServer();
  await new Promise(resolve => reserve.listen(0, '127.0.0.1', resolve));
  const port = reserve.address().port;
  await new Promise(resolve => reserve.close(resolve));
  const origin = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath, ['dist/server.mjs'], { cwd: studio, stdio: 'ignore', env: {
    ...process.env, NODE_EXTRA_CA_CERTS:join(base,'test-ca.pem'), STUDIO_HOST:'127.0.0.1', PORT:String(port), STUDIO_ORIGIN:origin,
    STUDIO_SITE_ROOT:'', STUDIO_GIT_URL:remote, STUDIO_GIT_BRANCH:'main', STUDIO_GIT_WORKSPACE:checkout || '',
    STUDIO_GIT_USERNAME:'', STUDIO_GIT_TOKEN:'', STUDIO_STATE:'file', STUDIO_STATE_DIR:join(base,checkout ? 'git-state' : 'online-state'),
    STUDIO_ADMIN_USER:'owner', STUDIO_ADMIN_PASSWORD_HASH:await hashPassword('fixture-workspace'),
    STUDIO_SESSION_SECRET:randomBytes(32).toString('hex'),
  } });
  const closed = new Promise(resolve => child.once('close', resolve));
  const context = await browser.createBrowserContext();
  try {
    let ready = false;
    for (let attempt = 0; attempt < 100 && !ready; attempt++) {
      ready = await fetch(origin + '/api/auth/config').then(response => response.ok, () => false);
      if (!ready) await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(ready, 'Temporary Git Studio did not start');
    const page = await context.newPage();
    await prepareCapture(page);
    await page.evaluateOnNewDocument(() => Object.defineProperty(navigator, 'languages', { get: () => ['zh-CN'] }));
    await page.setViewport({width:1440,height:900});
    await page.setRequestInterception(true);
    page.on('request', req => {
      if (req.url().startsWith(origin + '/') && req.method() === 'GET' && holdRead?.(req)) return;
      return req.url().startsWith(origin + '/') || req.url().startsWith('data:') || req.url().startsWith('blob:') ? req.continue() : req.abort();
    });
    await page.goto(origin);
    await page.waitForSelector('[name=username]',{visible:true});
    await page.type('[name=username]','owner');
    await page.type('[name=password]','fixture-workspace');
    // Online Git combines its settings and article list in one dashboard response.
    const initialPath = checkout ? '/api/bootstrap' : '/api/dashboard';
    const [,initial] = await Promise.all([
      page.waitForResponse(r => r.url() === origin + '/api/auth/login').then(r => assert.equal(r.status(),200,'Fixture login')),
      page.waitForResponse(response => response.url() === origin + initialPath),
      page.click('.login-panel form button.primary'),
    ]);
    assert.equal(initial.status(), 200, 'Fixture ' + initialPath);
    const payload = await initial.json();
    const bootstrapData = checkout ? payload : payload.bootstrap;
    assert.equal(bootstrapData.workspace,!!checkout,'Fixture workspace capability');
    assert.equal(bootstrapData.mode,'git');
    try { await run(page); }
    catch (error) {
      console.error('Git UI fixture:', await page.evaluate(() => ({
        heading:document.querySelector('main h1')?.textContent,
        nav:[...document.querySelectorAll('.sidebar nav button')].map(node => node.textContent.trim()),
        workspaceCounts:[...document.querySelectorAll('.workspace-status-grid dd')].map(node=>node.textContent),
      })));
      throw error;
    }
  } finally {
    await context.close();
    child.kill('SIGTERM');
    await closed;
  }
}

export async function clickButton(page, selector, label) {
  if (selector === '.sidebar nav button') {
    const section = await page.waitForFunction((selector, label) => {
      const target = [...document.querySelectorAll(selector)].find(node => node.textContent.trim() === label);
      if (!target) return false;
      return { group: target.closest('[data-panel][hidden]')?.dataset.panel };
    }, {}, selector, label);
    const { group } = await section.jsonValue();
    await section.dispose();
    if (group) {
      const back = '.sidebar .menu-panel:not([hidden]) .menu-back';
      if (await page.$(back)) await page.locator(back).click();
      await page.locator(`.sidebar [data-submenu="${group}"]`).click();
    }
  }
  const result = await page.waitForFunction((selector,label) => [...document.querySelectorAll(selector)].find(node =>
    node.textContent.trim() === label && node.getClientRects().length && !node.disabled),{},selector,label);
  try { await result.asElement().click(); } finally { await result.dispose(); }
}
const navigate = (page, label) => clickButton(page,'.sidebar nav button',label);
const dialog = '.workspace-confirm:modal';

export { git as fixtureGit };

async function expectStatus(page, changes, ahead, behind) {
  await page.waitForFunction(expected => Array.from(document.querySelectorAll('.workspace-status-grid dd'), n => n.textContent).join(',') === expected,
    {}, [changes,ahead,behind].join(','));
}

async function enterWorkspace(page) {
  await navigate(page,'工作区同步');
  await page.waitForSelector('.workspace-status-grid');
}

async function reloadWorkspace(page) {
  await navigate(page,'使用指南');
  await page.waitForSelector('.guide-page');
  await enterWorkspace(page);
}

async function openReview(page, text) {
  await clickButton(page,'.workspace-panel button',text);
  await page.waitForSelector(dialog);
}

async function confirm(page) {
  await page.locator(dialog + ' .publish-actions button.primary').click();
  await page.waitForSelector(dialog, {hidden:true});
}

async function checkSaveModes(page, capture, persistent) {
  await navigate(page,'站点信息');
  const form = '.settings-page[data-settings-group="site"]';
  await page.waitForSelector(form + ' .settings-grid');
  const toggle = '.topbar .settings-save-actions .save-button-toggle';
  await page.locator(toggle).click();
  const choices = '.save-mode-menu [role=radio]';
  const current = persistent ? 'local' : 'remote';
  await page.waitForSelector(choices + '[value="' + current + '"][aria-checked=true]');
  assert.deepEqual(await page.$$eval(choices + ':enabled', nodes => nodes.map(n => n.value)), persistent ? ['local','branch'] : ['remote']);
  await capture(persistent ? 'save-options-workspace' : 'save-options-online', {page});
  if (persistent) await page.locator(choices + '[value=branch]').click();
  else await page.keyboard.press('Escape');
  await page.waitForSelector('.save-mode-menu', {hidden:true});
  return form;
}

export async function captureWorkspace({ browser, base, studio, capture }) {
  const checkout = join(base, 'persistent-checkout'), bare = join(base,'remote.git'), peer = join(base,'git-peer');
  const fixture = await mobileGitFixture(base, join(base,'unused-native-data'), studio);
  try {
    assert.equal(new URL(fixture.url).hostname, '127.0.0.1');
    await cp(join(base, 'site'), checkout, { recursive: true });
    git(checkout,'init','-b','main');
    git(checkout,'add','.');
    git(checkout,'commit','-qm','Synthetic site');
    git(base,'clone','--bare',checkout,bare);
    git(bare,'config','http.receivepack','true');
    git(checkout,'remote','add','origin',fixture.url);
    git(checkout,'update-ref','refs/remotes/origin/main','HEAD');
    const initial = git(bare,'rev-parse','main');
    const article = 'content/articles/welcome/index.md';
    const options = {browser,base,studio,remote:fixture.url};
    await withGitStudio({...options,checkout}, async page => {
      await enterWorkspace(page);
      await expectStatus(page,0,0,0);
      await capture('workspace',{page});
      await appendFile(join(checkout,article),'\nFixture local edit.\n');
      await reloadWorkspace(page);
      await expectStatus(page,1,0,0);
      await page.locator('.workspace-file-list summary').click();
      await capture('workspace-dirty',{page});
      await openReview(page,'本地提交');
      await capture('workspace-review',{page});
      await page.keyboard.press('Escape');
      await page.waitForSelector(dialog,{hidden:true});
      assert.equal(git(checkout,'rev-parse','HEAD'),initial);
      assert.equal(git(bare,'rev-parse','main'),initial);
      await openReview(page,'本地提交');
      await confirm(page);
      await expectStatus(page,0,1,0);
      await capture('workspace-ahead',{page});
      const localCommit = git(checkout,'rev-parse','HEAD');
      assert.notEqual(localCommit,initial);
      await openReview(page,'清空待推送记录');
      await capture('workspace-uncommit-review',{page});
      await page.keyboard.press('Escape');
      await page.waitForSelector(dialog,{hidden:true});
      assert.equal(git(checkout,'rev-parse','HEAD'),localCommit);
      fixture.setOnline(false);
      await openReview(page,'同步 Git');
      await confirm(page);
      await page.waitForSelector('.workspace-panel [role=alert]');
      await expectStatus(page,0,1,0);
      assert.equal(git(checkout,'rev-parse','HEAD'),localCommit);
      assert.equal(git(bare,'rev-parse','main'),initial);
      await capture('workspace-offline',{page});
      fixture.setOnline(true);
      await openReview(page,'同步 Git');
      await confirm(page);
      await expectStatus(page,0,0,0);
      assert.equal(git(bare,'rev-parse','main'),localCommit);
      await capture('workspace-sync-recovered',{page});

      git(base,'clone',bare,peer);
      await appendFile(join(peer,'data.toml'),'\n# Synthetic peer update\n');
      git(peer,'commit','-qam','Peer update');
      git(peer,'push','origin','main');
      // Observe the last fetched remote tip without initiating Studio's sync operation.
      git(checkout,'fetch',bare,'main:refs/remotes/origin/main');
      await reloadWorkspace(page);
      await expectStatus(page,0,0,1);
      await capture('workspace-behind',{page});
      await appendFile(join(checkout,article),'\nSecond local edit.\n');
      git(checkout,'commit','-qam','Second local edit');
      await reloadWorkspace(page);
      await expectStatus(page,0,1,1);
      await capture('workspace-diverged',{page});
      const remoteTip = git(bare,'rev-parse','main');
      const localTip = git(checkout,'rev-parse','HEAD');
      await openReview(page,'同步 Git');
      await page.keyboard.press('Escape');
      await page.waitForSelector(dialog,{hidden:true});
      assert.equal(git(bare,'rev-parse','main'),remoteTip);
      assert.equal(git(checkout,'rev-parse','HEAD'),localTip);
      await openReview(page,'同步 Git');
      await confirm(page);
      await expectStatus(page,0,0,0);
      assert.equal(git(bare,'rev-parse','main'),git(checkout,'rev-parse','HEAD'));
      git(checkout,'merge-base','--is-ancestor',localTip,'HEAD');
      git(checkout,'merge-base','--is-ancestor',remoteTip,'HEAD');
      await capture('workspace-merged',{page});

      const merged = git(checkout,'rev-parse','HEAD');
      const form = await checkSaveModes(page,capture,true);
      const title = form + ' input[name=title]';
      await revealField(page,title);
      await page.locator(title).fill('分支保存验收');
      // This fixture-owned marker models another process holding the disposable checkout's index.
      const mark = join(checkout,'.git','index.lock');
      await writeFile(mark,'',{flag:'wx'});
      try {
        const [response] = await Promise.all([
          page.waitForResponse(r => r.request().method() === 'PUT' && new URL(r.url()).pathname === '/api/settings/site'),
          page.locator('.topbar .settings-save-actions .save-button-main').click(),
        ]);
        assert.equal(response.status(),200);
        const result = await response.json();
        assert.equal(result.branchPending,true);
        await page.waitForFunction(expected => document.querySelector('.settings-page [role=alert] .error-summary')?.textContent === expected,
          {},translate(result.message,'zh-CN'));
        const changed = git(checkout,'diff','--name-only').split('\n');
        assert.ok(changed.includes('config.toml'));
        assert.match(await readFile(join(checkout,'config.toml'),'utf8'),/分支保存验收/);
        assert.equal(git(checkout,'for-each-ref','--format=%(refname)','refs/heads/studio'), '');
        await capture('save-branch-pending',{page});
      } finally { await unlink(mark); }
      await page.locator('.topbar .settings-save-actions .save-button-main').click();
      await page.waitForSelector(form + ' .saved-branch code');
      const saved = await page.$eval(form + ' .saved-branch code', n => n.textContent.trim());
      assert.match(saved,/^studio\/save-[0-9a-f]+$/);
      assert.match(git(checkout,'show',saved + ':config.toml'),/分支保存验收/);
      assert.equal(git(checkout,'rev-parse','HEAD'),merged);
      assert.equal(git(bare,'rev-parse','main'),merged);
      assert.equal(git(bare,'for-each-ref','--format=%(refname)','refs/heads/studio'),'');
      await capture('save-branch-recovered',{page});
    });

    await withGitStudio(options, async page => {
      const head = git(bare,'rev-parse','main');
      const form = await checkSaveModes(page,capture,false);
      assert.equal(await page.$$eval('.sidebar nav button', nodes => nodes.some(node => node.textContent.trim() === '工作区同步')),false);
      const title = form + ' input[name=title]';
      await revealField(page,title);
      await page.locator(title).fill('在线保存验收');
      await page.locator('.topbar .settings-save-actions .save-button-main').click();
      await page.waitForSelector(settingsSaveSuccess);
      assert.notEqual(git(bare,'rev-parse','main'),head);
      assert.match(git(bare,'show','main:config.toml'),/在线保存验收/);
      await capture('save-online-complete',{page});
    });
  } finally { await fixture.close(); }
}
