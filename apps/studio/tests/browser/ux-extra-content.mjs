import { expandQuickThread } from './dashboard-actions.mjs';
import assert from 'node:assert/strict';
import { appendFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { translate } from '../../shared/i18n.ts';
import { mobileGitFixture } from './mobile-git-fixture.mjs';
import { clickButton, fixtureGit as git, withGitStudio } from './ux-workspace.mjs';

const libraries = [
  ['article','文章','articles/broken/index.md'],
  ['page','页面','pages/broken.md'],
  ['collection','合集管理','collections/broken/_index.md'],
  ['thread','动态','threads/broken/index.md'],
  ['topic','话题管理','topics/broken/index.md'],
];

async function inspectLibrary(page, capture, kind, menu, invalid) {
  await clickButton(page,'.sidebar nav button',menu);
  const list = ['topic','thread'].includes(kind) ? '.' + kind + '-library' : '.content-library';
  const status = list + (invalid ? ' .library-row .badge.invalid' : ' .empty-state h2');
  await page.waitForSelector(status, {visible:true});
  if (invalid) {
    assert.equal(await page.$$eval(status, nodes=>nodes.length),1);
    await page.locator(list + ' .library-row .error-more').click();
    await page.waitForSelector('.error-dialog:modal');
    await capture('library-' + kind + '-parse-details',{page});
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.activeElement?.matches('.error-more'));
  } else {
    const label = kind === 'topic' ? '暂无话题' : kind === 'thread' ? '暂无动态' : '这里还没有内容';
    assert.equal(await page.$eval(status,n=>n.textContent.trim()), translate(label,'zh-CN'));
    assert.equal(await page.$(list+' .content-row'),null);
  }
  await capture('library-' + kind + (invalid ? '-parse-error' : '-no-content'),{page});
}

async function checkComposer(page, capture, bare) {
  await clickButton(page,'.sidebar nav button','工作台');
  const composer = '.thread-composer';
  await expandQuickThread(page);
  await page.waitForSelector(composer+' .markdown-source');
  await page.locator(composer+' .composer-tools > .composer-more[aria-expanded=false]').click();
  await clickButton(page, composer+' .metadata-card button','添加引用');
  await clickButton(page,'.reference-dialog button','外部文章');
  const url = '.reference-dialog input[type=url]';
  const add = '.reference-dialog .selection-footer button';
  await page.type(url,'weekly-note');
  await page.locator(add).click();
  assert.equal(await page.$eval(url, node => node.validity.typeMismatch && node === document.activeElement),true);
  await capture('thread-reference-invalid-format',{page});
  await page.locator(url).fill('ftp://example.test/weekly-note');
  await page.locator(add).click();
  const expected = translate('请输入有效的 http 或 https 文章地址','zh-CN');
  await page.waitForFunction(expected => document.querySelector('.reference-dialog .error-summary')?.textContent === expected,{},expected);
  assert.equal(await page.$(composer+' .reference-chips li'),null);
  await capture('thread-reference-invalid',{page});
  await page.locator(url).fill('https://example.test/weekly-note');
  await page.locator(add).click();
  await page.waitForSelector(composer+' .reference-chips li');
  const start = git(bare,'rev-parse','main');
  await page.type(composer+' .markdown-source','本周的出版记录。');
  assert.equal(await page.$('.workspace-actions .header-publish'), null);
  await page.locator(composer+' .studio-save-bar[data-active] .save-button-main').click();
  await page.waitForSelector(composer+' .studio-save-bar[data-active]', { hidden: true });
  await page.locator('.workspace-actions .header-publish').click();
  const modal = '.publish-dialog:modal';
  const ready = () => page.waitForFunction(label => document.querySelector('.publish-dialog:modal .publish-actions .primary:not(:disabled)')?.textContent === label,
    {},translate('确认发布','zh-CN'));
  await ready();
  const checkReview = async () => {
    assert.ok(await page.$(modal), 'Rotating the screen must preserve the publication review');
  };
  await capture('thread-publish-review', { page, beforeEvidence: checkReview });
  await page.locator(modal+' .publish-actions .secondary').click();
  await page.waitForSelector(modal,{hidden:true});
  assert.equal(git(bare,'rev-parse','main'),start,'Deferring must preserve the remote branch');
  await page.locator('.workspace-actions .header-publish').click();
  await ready();
  await page.locator(modal+' .publish-actions .primary').click();
  await page.waitForFunction(label => document.querySelector('.publish-dialog:modal h2')?.textContent === label,
    {},translate('更改已发送到仓库','zh-CN'));
  assert.notEqual(git(bare,'rev-parse','main'),start);
  const paths = git(bare,'diff','--name-only',start,'main').split('\n');
  const created = paths.find(path => /^content\/threads\/[\da-f-]+\/index(?:\.[\w-]+)?\.md$/.test(path));
  assert.ok(created,'Confirmed publication must write a new thread to the test bare repository');
  const published = git(bare,'show','main:'+created);
  assert.match(published,/本周的出版记录/);
  assert.match(published,/https:\/\/example\.test\/weekly-note/);
  assert.match(published,/draft\s*=\s*true/);
  await capture('thread-publish-confirmed', { page, beforeEvidence: checkReview });
  await page.locator(modal+' .publish-actions .primary').click();
  await page.waitForSelector(modal,{hidden:true});
  await page.waitForSelector('.header-publish', {hidden:true});
  assert.equal(await page.$eval(composer+' .markdown-source', node => node.value), '本周的出版记录。');
}

async function captureGuide(page, capture, name) {
  const changed = name === 'guide-persistent-git';
  const connection = changed ? '正在使用本地 Git 工作区。保存会写入工作区文件。' : translate('正在使用 Git 内容仓库。保存会提交到配置的分支。','zh-CN');
  const publication = changed ? '在工作区保存版本并同步到远程仓库后，可到部署平台查看构建结果。' :
    translate('Git 保存成功后，到主站部署平台查看构建结果。后台不会自动为你创建发布流程。','zh-CN');
  for (const fullPage of [false,true]) {
    await clickButton(page,'.sidebar nav button',fullPage ? '使用指南' : '工作台');
    if (fullPage) await page.locator('.guide-page [data-section="deploy"]').click();
    else await page.locator('.getting-started .guide-toggle[aria-expanded=false]').click();
    await page.waitForSelector('.getting-started .guide-connection',{visible:true});
    assert.equal(await page.$eval('.guide-connection', n=>n.textContent.trim()),connection);
    assert.equal(await page.$eval('.guide-publish p', n=>n.textContent.trim()),publication);
    await capture(fullPage ? name : name + '-onboarding',{page,expand:true});
  }
}

async function checkWorkspaceActions(page,capture,checkout,bare,gate) {
  gate.waiting = true;
  await clickButton(page,'.sidebar nav button','工作区同步');
  await page.waitForSelector('.workspace-panel .loading-panel',{visible:true});
  await capture('workspace-check-pending',{page});
  assert.ok(gate.requests.length > 0);
  gate.waiting = false;
  // The publish button and the panel can both refresh while capturing widths.
  // Release every intercepted read so the panel can finish its own request.
  await Promise.all(gate.requests.map(request => request.continue()));
  await page.waitForSelector('.workspace-status-grid');
  const prefix = 'content/articles/fixture-notes/';
  const count = 12;
  await mkdir(join(checkout,prefix),{recursive:true});
  for (let i=1; i<=count; i++) {
    await writeFile(join(checkout,prefix,'weekly-report-with-review-notes-' + i + '.md'),
      '+++\ntitle="第 ' + i + ' 份虚构报告"\n+++\n发布审查。\n',{flag:'wx'});
  }
  const reenter = async () => {
    await clickButton(page,'.sidebar nav button','使用指南');
    await page.waitForSelector('.guide-page');
    await clickButton(page,'.sidebar nav button','工作区同步');
    await page.waitForSelector('.workspace-file-list');
  };
  await reenter();
  await page.locator('.workspace-file-list summary').click();
  assert.equal(await page.$$eval('.workspace-file-list li', nodes=>nodes.length),count);
  await capture('workspace-many-changes',{page});
  const modal = '.workspace-confirm:modal';
  const previous = git(bare,'rev-parse','main');
  const discard = () => clickButton(page,'.workspace-panel .workspace-discard',translate('还原工作区','zh-CN'));
  await discard();
  await page.waitForSelector(modal);
  assert.equal(await page.$$eval(modal + ' details li', nodes=>nodes.length),count);
  await capture('workspace-discard-review',{page});
  await page.keyboard.press('Escape');
  await page.waitForSelector(modal,{hidden:true});
  assert.equal(git(checkout,'ls-files','--others','--exclude-standard',prefix).split('\n').length,count);
  await discard();
  await page.locator(modal+' .publish-actions button.primary').click();
  await page.waitForSelector(modal,{hidden:true});
  await page.waitForFunction(() => document.querySelector('.workspace-status-grid dd')?.textContent === '0');
  assert.equal(git(checkout,'ls-files','--others','--exclude-standard',prefix),'');
  assert.equal(git(bare,'rev-parse','main'),previous);
  await capture('workspace-discard-complete',{page});

  await appendFile(join(checkout,'data.toml'),'\n# 保存并同步的虚构记录\n');
  await reenter();
  const publish = () => page.locator('.workspace-sync-actions > button:nth-child(3)').click();
  await publish();
  await page.waitForSelector(modal);
  await capture('workspace-publish-review',{page});
  await page.keyboard.press('Escape');
  await page.waitForSelector(modal,{hidden:true});
  assert.equal(git(bare,'rev-parse','main'),previous);
  await publish();
  await page.locator(modal+' .publish-actions button.primary').click();
  await page.waitForSelector(modal,{hidden:true});
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.workspace-status-grid dd'), n=>n.textContent).join(',') === '0,0,0');
  assert.notEqual(git(bare,'rev-parse','main'),previous);
  assert.equal(git(bare,'rev-parse','main'),git(checkout,'rev-parse','HEAD'));
  assert.equal(git(bare,'show','main:data.toml'),(await readFile(join(checkout,'data.toml'),'utf8')).trim());
  await capture('workspace-publish-complete',{page});
}

export async function captureExtraContent({ browser, base, studio, capture }) {
  const dir = join(base,'ux-extra-content'), checkout = join(dir,'site'), bare = join(dir,'remote.git');
  await mkdir(dir);
  await cp(join(base,'site'),checkout,{recursive:true,filter:file=>basename(file)!=='content'});
  await mkdir(join(checkout,'content'),{recursive:true});
  const fixture = await mobileGitFixture(dir,join(dir,'unused-native-data'),studio);
  try {
    assert.equal(new URL(fixture.url).hostname,'127.0.0.1');
    git(checkout,'init','-b','main');
    git(checkout,'add','.');
    git(checkout,'commit','-qm','Empty Studio content fixture');
    git(dir,'clone','--bare',checkout,bare);
    git(bare,'config','http.receivepack','true');
    git(checkout,'remote','add','origin',fixture.url);
    git(checkout,'update-ref','refs/remotes/origin/main','HEAD');
    const options = {browser,base:dir,studio,remote:fixture.url,checkout};
    await withGitStudio(options, async page => {
      for (const [kind, menu] of libraries) await inspectLibrary(page,capture,kind,menu,false);
    });
    for (const [,,path] of libraries) {
      const file = join(checkout,'content',path);
      await mkdir(dirname(file),{recursive:true});
      await writeFile(file,'+++\ninvalid TOML\n+++\nSynthetic parse error.\n',{flag:'wx'});
    }
    git(checkout,'add','content');
    git(checkout,'commit','-qm','Five invalid synthetic documents');
    git(checkout,'push',bare,'main');
    git(checkout,'update-ref','refs/remotes/origin/main','HEAD');
    const gate = { waiting: false, requests: [] };
    const holdRead = request => {
      if (!gate.waiting || new URL(request.url()).pathname !== '/api/workspace') return false;
      gate.requests.push(request);
      return true;
    };
    await withGitStudio({...options,holdRead},async page => {
      for (const [kind, menu] of libraries) await inspectLibrary(page,capture,kind,menu,true);
      await captureGuide(page,capture,'guide-persistent-git');
      await checkWorkspaceActions(page,capture,checkout,bare,gate);
      await checkComposer(page,capture,bare);
    });
    await withGitStudio({...options,checkout:undefined},page => captureGuide(page,capture,'guide-online-git'));
  } finally { await fixture.close(); }
}
