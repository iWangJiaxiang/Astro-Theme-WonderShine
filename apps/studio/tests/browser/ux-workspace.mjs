import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFile, cp } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { hashPassword } from '../../server/password.ts';
import { prepareCapture } from './ux-capture.mjs';

export async function captureWorkspace({ browser, base, studio, capture }) {
  const checkout = join(base, 'persistent-checkout');
  const remote = 'https://fixture.invalid/site.git';
  await cp(join(base, 'site'), checkout, { recursive: true });
  const git = (...args) => execFileSync('git', args, { cwd: checkout, stdio: 'pipe' }).toString().trim();
  git('init', '-b', 'main');
  git('remote', 'add', 'origin', remote);
  git('add', '.');
  git('-c', 'user.name=Studio fixture', '-c', 'user.email=fixture@example.test', 'commit', '-qm', 'Synthetic site');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');

  const reserve = createServer();
  await new Promise(resolve => reserve.listen(0, '127.0.0.1', resolve));
  const port = reserve.address().port;
  await new Promise(resolve => reserve.close(resolve));
  const origin = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath, ['dist/server.mjs'], { cwd: studio, stdio: 'ignore', env: {
    ...process.env, STUDIO_HOST: '127.0.0.1', PORT: String(port), STUDIO_ORIGIN: origin, STUDIO_GIT_URL: remote,
    STUDIO_GIT_BRANCH: 'main', STUDIO_GIT_WORKSPACE: checkout, STUDIO_STATE: 'file', STUDIO_STATE_DIR: join(base, 'git-state'),
    STUDIO_ADMIN_USER: 'owner', STUDIO_ADMIN_PASSWORD_HASH: await hashPassword('fixture-workspace'), STUDIO_SESSION_SECRET: randomBytes(32).toString('hex'),
  } });
  const closed = new Promise(resolve => child.once('close', resolve));
  const context = await browser.createBrowserContext();
  try {
    let ready = false;
    for (let attempt = 0; attempt < 100 && !ready; attempt++) {
      ready = await fetch(origin + '/api/auth/config').then(response => response.ok, () => false);
      if (!ready) await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(ready, 'Temporary persistent workspace server did not start');
    const page = await context.newPage();
    await prepareCapture(page);
    await page.evaluateOnNewDocument(() => Object.defineProperty(navigator, 'languages', { get: () => ['zh-CN'] }));
    await page.setViewport({width:1440,height:900});
    await page.setRequestInterception(true);
    page.on('request', req => req.url().startsWith(origin + '/') || req.url().startsWith('data:') || req.url().startsWith('blob:') ? req.continue() : req.abort());
    await page.goto(origin);
    await page.locator('[name=username]').fill('owner');
    await page.locator('[name=password]').fill('fixture-workspace');
    await page.click('.login-panel form button[type=submit], .login-panel form button.primary');
    await page.locator('::-p-aria(工作区同步[role=button])').click();
    await page.waitForSelector('.workspace-status-grid');
    assert.equal(await page.$eval('.workspace-status-grid dd', node => node.textContent), '0');
    await capture('workspace', { page });
    await appendFile(join(checkout, 'content/articles/welcome/index.md'), '\nFixture edit.\n');
    await page.locator('.workspace-panel .navigation-refresh').click();
    await page.waitForSelector('.workspace-file-list');
    await page.click('.workspace-file-list summary');
    await capture('workspace-dirty', { page });
    await page.click('.workspace-sync-actions button');
    await page.waitForSelector('.workspace-confirm:modal');
    await capture('workspace-review', { page });
    await page.keyboard.press('Escape');
    assert.equal(git('rev-parse', 'HEAD'), git('rev-parse', 'refs/remotes/origin/main'));
  } finally {
    await context.close();
    child.kill('SIGTERM');
    await closed;
  }
}
