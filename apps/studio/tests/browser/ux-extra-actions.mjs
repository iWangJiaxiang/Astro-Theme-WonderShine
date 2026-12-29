import { expandQuickThread } from './dashboard-actions.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chooser } from './controls.mjs';
import { withExtraPage } from './ux-extra-page.mjs';
import { clickButton } from './ux-workspace.mjs';

async function readDocument(page, path) {
  return page.evaluate(async path => {
    const response = await fetch('/api/document?path=' + encodeURIComponent(path));
    if (!response.ok) throw new Error('Fixture document read failed: ' + response.status);
    return response.json();
  }, path);
}

async function checkTopics(page, capture) {
  const composer = '.thread-composer';
  const trigger = composer + ' button[name="extra.topics"]';
  const dialog = '.selection-dialog:modal';
  const name = '河畔周记';
  const write = prefix => page.waitForResponse(response => {
    const request = response.request();
    return new URL(response.url()).pathname === '/api/document' && request.method() === 'PUT' &&
      JSON.parse(request.postData()).path.startsWith(prefix);
  });
  await page.locator(trigger).click();
  const existing = dialog + ' .selection-result-options input[value="t_design"]';
  await page.locator(dialog + ' label:has(input[value="t_design"])').click();
  assert.equal(await page.$eval(existing, field => field.checked), true);
  await page.locator(dialog + ' input[type=search]').fill(name);
  const [topicResponse] = await Promise.all([write('content/topics/'), page.locator(dialog + ' .selection-create-action').click()]);
  assert.equal(topicResponse.status(), 200);
  const {path: topicPath} = JSON.parse(topicResponse.request().postData());
  const {metadata: topic} = await readDocument(page, topicPath);
  assert.equal(topic.title, name);
  assert.equal(topic.draft, true);
  await page.waitForFunction(id => Array.from(document.querySelectorAll('.selection-dialog:modal input:checked')).some(node => node.value === id), {}, topic.extra.id);
  await capture('topic-created-pending-association', {page});
  await page.locator(dialog + ' .selection-footer button:enabled').click();
  await page.waitForSelector(dialog, {hidden:true});
  await page.locator(composer + ' .markdown-source').fill('沿河步行后，整理两条与设计有关的笔记。');
  await capture('thread-topics-applied', {page});
  const [threadResponse] = await Promise.all([write('content/threads/'), page.locator(composer + ' .save-button-main:enabled').click()]);
  assert.equal(threadResponse.status(), 200);
  const {path} = JSON.parse(threadResponse.request().postData());
  const {metadata: thread} = await readDocument(page, path);
  assert.deepEqual(new Set(thread.extra.topics), new Set(['t_design', topic.extra.id]));
  return topic.title;
}

async function filterStatus(page, choose, {field, root, draft, published, prefix}, capture) {
  for (const [status, show, hide] of [['draft', draft, published], ['published', published, draft]]) {
    await choose(field, status);
    await page.waitForFunction((root, show, hide) => {
      const titles = [...document.querySelectorAll(root + ' .content-row strong')].map(el => el.textContent.trim());
      return titles.includes(show) && !titles.includes(hide);
    }, {}, root, show, hide);
    await capture(prefix + '-filter-' + status, {page});
  }
  await choose(field, 'all');
}

export async function captureExtraActions({browser, base, origin, capture, password}) {
  const site = join(base, 'site');
  const source = 'content/articles/ux-language-set/index.md';
  const translation = 'content/articles/ux-language-set/index.zh-CN.md';
  const unrelated = 'content/articles/welcome/index.md';
  const original = await readFile(join(site, unrelated), 'utf8');
  await mkdir(join(site, 'content/articles/ux-language-set'));
  for (const [path, title] of [[source, 'A riverside walk'], [translation, '沿河散步']]) {
    await writeFile(join(site, path), '+++\ntitle = "' + title + '"\ndraft = true\ndate = "2026-01-01"\n+++\n\n' + title + '\n', {flag:'wx'});
  }
  const asset = join(site, 'content/articles/ux-language-set/notes.txt');
  await writeFile(asset, 'Retained attachment.\n', {flag:'wx'});
  await withExtraPage({browser, origin, password}, async page => {
    await expandQuickThread(page);
    const topicTitle = await checkTopics(page, capture);
    const nav = label => clickButton(page, '.sidebar nav button', label);
    const choose = chooser(page);
    await nav('话题管理');
    await filterStatus(page, choose, {field:'thread-status', root:'.topic-library', prefix:'topic',
      draft:topicTitle, published:'Design journal'}, capture);
    await nav('文章');
    await filterStatus(page, choose, {field:'status', root:'.content-library', prefix:'article', draft:'A riverside walk', published:'A small place for big ideas'}, capture);
    await page.locator('.content-row[data-path="' + source + '"]').click();
    await page.waitForSelector('.editor-page .markdown-source');
    await page.locator('.editor-aside [data-section="more"]').click();
    await page.locator('.editor-file-actions .danger').click();
    const modal = '.delete-content-dialog:modal';
    const scope = modal + ' .delete-content-scope select:enabled';
    await page.waitForSelector(scope, {visible:true});
    await page.select(scope, 'all');
    await page.waitForFunction(() => document.querySelectorAll('.delete-content-dialog:modal .delete-content-path').length === 2);
    const paths = await page.$$eval(modal + ' .delete-content-path', nodes => nodes.map(node => node.textContent));
    assert.deepEqual(new Set(paths), new Set([source, translation]));
    await capture('delete-all-versions-review', {page});
    const [deleted] = await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === '/api/document/versions' && response.request().method() === 'DELETE'),
      page.locator(modal + ' .delete-content-confirm:enabled').click(),
    ]);
    assert.equal(deleted.status(), 200);
    await page.waitForSelector('.content-library');
    await page.waitForSelector('.content-row[data-path="' + unrelated + '"]');
    assert.equal(await page.$('.content-row[data-path="' + source + '"]'), null);
    for (const path of [source, translation]) await assert.rejects(readFile(join(site, path)), {code:'ENOENT'});
    assert.equal(await readFile(asset, 'utf8'), 'Retained attachment.\n');
    assert.equal(await readFile(join(site, unrelated), 'utf8'), original);
    await capture('delete-all-versions-complete', {page});
  });
}
