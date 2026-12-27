import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';
import { parse } from 'smol-toml';

export const webMcpFlag = '--enable-features=WebMCP,DeclarativeWebMCP';
const host = 'http://127.0.0.1:7700';
const scenarios = [
  { route: '/timeline/', query: 'ideas', article: '/articles/welcome/', file: 'index.md' },
  { route: '/zh-CN/timeline/filter/thread/', query: '想法', article: '/zh-CN/articles/welcome/', file: 'index.zh-CN.md' },
];

// The CI runner serves a real loopback-only index, populated from the demo articles.
async function startMeilisearch() {
  const binary = path.join(process.env.RUNNER_TEMP, 'meilisearch');
  execFileSync('curl', ['--fail', '--silent', '--show-error', '--location', '--retry', '3',
    'https://github.com/meilisearch/meilisearch/releases/download/v1.22.3/meilisearch-linux-amd64',
    '--output', binary]);
  const hash = createHash('sha256').update(await readFile(binary)).digest('hex');
  assert.equal(hash, 'c9dad1aee0f1012c08140f72fc06af083448bbc1807f2081b4af4af1c3bc19bf');
  execFileSync('chmod', ['700', binary]);
  return spawn(binary, ['--http-addr', '127.0.0.1:7700', '--no-analytics'], {
    cwd: process.env.RUNNER_TEMP, stdio: 'inherit',
  });
}

async function indexArticles(site) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const health = await fetch(host + '/health').catch(() => null);
    if (health?.ok) break;
    await sleep(100);
  }
  const articles = [];
  for (const scenario of scenarios) {
    const source = await readFile(path.join(site, 'content/articles/welcome', scenario.file), 'utf8');
    const { title, description } = parse(source.split('+++')[1]);
    articles.push({ id: articles.length + 1, url: scenario.article, title, description });
  }
  const response = await fetch(host + '/indexes/demo/documents?primaryKey=id', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(articles),
  });
  assert.ok(response.ok, 'Indexing failed, HTTP ' + response.status);
  const { taskUid } = await response.json();
  for (let attempt = 0; attempt < 100; attempt++) {
    const task = await (await fetch(host + '/tasks/' + taskUid)).json();
    if (task.status === 'succeeded') return;
    if (task.error) throw new Error(task.error.message);
    await sleep(100);
  }
  throw new Error('Meilisearch indexing timed out');
}

// Use the browser's registered tools and their actual responses. Do not synthesize
// DOM events or invoke the theme's submit handlers directly.
async function checkTools(page, origin, scenario, evidence, searchEnabled) {
  const session = await page.createCDPSession();
  const tools = new Map();
  const responses = new Map();
  session.on('WebMCP.toolsAdded', event => {
    for (const tool of event.tools) tools.set(tool.name, tool);
  });
  session.on('WebMCP.toolsRemoved', event => {
    for (const tool of event.tools) tools.delete(tool.name);
  });
  session.on('WebMCP.toolResponded', response => responses.set(response.invocationId, response));
  await session.send('WebMCP.enable');
  await page.goto(origin + scenario.route, { waitUntil: 'networkidle0' });
  await page.waitForSelector('[data-page-jump]:not([hidden])');
  evidence.tools = [...tools.values()];
  console.log('Registered tools:', scenario.route, JSON.stringify(evidence.tools));

  async function invoke(toolName, input) {
    const tool = tools.get(toolName);
    assert.ok(tool, 'Chrome did not register ' + toolName);
    const { invocationId } = await session.send('WebMCP.invokeTool', { frameId: tool.frameId, toolName, input });
    for (let attempt = 0; attempt < 150 && !responses.has(invocationId); attempt++) {
      await sleep(100);
    }
    const response = responses.get(invocationId);
    evidence.calls.push({ toolName, input, response });
    console.log('WebMCP result:', toolName, JSON.stringify(response));
    assert.equal(response?.status, 'Completed', response?.errorText || toolName + ' did not complete');
    return typeof response.output === 'string' ? JSON.parse(response.output) : response.output;
  }

  assert.equal(tools.has('search_site'), searchEnabled);
  if (searchEnabled) {
    const result = await invoke('search_site', { query: scenario.query });
    assert.equal(result.items[0].url, scenario.article);
    const rendered = await page.$eval('#site-search[open] a.search-result', link => link.getAttribute('href'));
    assert.equal(rendered, scenario.article);
    evidence.renderedResult = rendered;
    await page.keyboard.press('Escape');
    await page.waitForSelector('#site-search:not([open])');
  }
  for (const number of [2, 1]) {
    const target = number === 1 ? scenario.route : scenario.route + 'page/2/';
    const jumped = await invoke('go_to_page', { page: number });
    assert.deepEqual(jumped, { page: number, url: target });
    await page.waitForFunction((url, current) =>
      location.pathname === url &&
      document.querySelector('#pagination [aria-current="page"]')?.textContent.trim() === String(current) &&
      document.querySelector('[data-page-jump]:not([hidden])') !== null,
    { timeout: 10000 }, target, number);
    evidence.locations.push(page.url());
  }
  if (searchEnabled) {
    const empty = await invoke('search_site', { query: 'wondershinenomatch991' });
    assert.equal(empty.items.length, 0);
    await page.waitForSelector('#site-search[open][data-state="empty"]');
  }
  await session.detach();
}

export async function auditWebMcp({ site, origin, output, device, searchEnabled }) {
  const report = { device, webMcpFlag, searchEnabled, scenarios: [] };
  let service, browser;
  try {
    if (searchEnabled) {
      report.meilisearch = 'v1.22.3';
      service = await startMeilisearch();
      await indexArticles(site);
    }
    browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: [webMcpFlag] });
    report.chrome = await browser.version();
    for (const scenario of scenarios) {
      const evidence = { route: scenario.route, calls: [], locations: [] };
      report.scenarios.push(evidence);
      const page = await browser.newPage();
      try {
        await page.setViewport(device === 'mobile'
          ? { width: 390, height: 844, isMobile: true, hasTouch: true }
          : { width: 1440, height: 900 });
        await checkTools(page, origin, scenario, evidence, searchEnabled);
        evidence.passed = true;
      } catch (error) {
        evidence.error = error.message;
        console.error(error);
        process.exitCode = 1;
      } finally {
        await page.close();
      }
    }
  } catch (error) {
    report.error = error.message;
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    service?.kill();
    await writeFile(path.join(output, 'webmcp.json'), JSON.stringify(report, null, 2));
  }
}
