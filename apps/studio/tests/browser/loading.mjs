import { expandQuickThread } from './dashboard-actions.mjs';
import assert from 'node:assert/strict';

export async function checkLoading({ browser, origin, screenshots }) {
  // Reference edits can leave a recovery draft. Share only the signed-in session
  // with the launch checks, never their local storage.
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const pending = new Map();
  let holdInitial = true, failContent = false, failDocument = false;
  const requests = [], responses = [], failures = [], pageErrors = [];
  // The adjacent details action remains available while a retry is pending.
  const workspaceRetry = '.main-content > .notice.error > button:not([aria-haspopup]):not(.toast-dismiss)';
  const waitForHeldReads = (language, count) => Promise.all(['/api/bootstrap', '/api/content'].map(path =>
    page.waitForRequest(request => new URL(request.url()).origin === origin
      && new URL(request.url()).pathname === path
      && request.headers()['accept-language'] === language
      && pending.get(path)?.length === count)));
  page.on('response', response => {
    const url = new URL(response.url());
    if (url.origin === origin && ['/api/bootstrap', '/api/content', '/api/content-languages', '/api/settings/taxonomies', '/api/document'].includes(url.pathname)) {
      responses.push({ path: url.pathname + url.search, status: response.status() });
    }
  });
  page.on('requestfailed', request => {
    const url = new URL(request.url());
    if (url.origin === origin && url.pathname.startsWith('/api/')) {
      failures.push({ path: url.pathname + url.search, error: request.failure()?.errorText });
    }
  });
  page.on('pageerror', error => pageErrors.push(error.message));
  try {
    const hostname = new URL(origin).hostname;
    const cookies = await browser.defaultBrowserContext().cookies();
    await context.setCookie(...cookies.filter(cookie => cookie.domain === hostname));
    await page.evaluateOnNewDocument(() => localStorage.setItem('studio-language', 'zh-CN'));
    await page.setViewport({ width: 1280, height: 900 });
    await page.setRequestInterception(true);
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.origin !== origin) return request.abort();
      requests.push(url.pathname + url.search);
      // Exercise a cold dashboard even if another page has warmed the shared fixture.
      if (url.pathname === '/api/content-preview') return request.respond({ contentType: 'application/json', body: 'null' });
      // The dashboard and its embedded composer both request the content library.
      if (holdInitial && ['/api/bootstrap', '/api/content'].includes(url.pathname)) { pending.set(url.pathname, [...(pending.get(url.pathname) || []), request]); return; }
      if ((failContent && url.pathname === '/api/content') || (failDocument && url.pathname === '/api/document')) {
        return request.respond({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: '请求失败，请稍后再试' }) });
      }
      return request.continue();
    });
    const initialReads = waitForHeldReads('zh-CN', 1);
    await Promise.all([page.goto(origin, { waitUntil: 'domcontentloaded' }), initialReads]);
    await page.waitForSelector('.home-grid .loading-panel');
    assert.equal(pending.size, 2, 'bootstrap and content start in parallel');
    assert.equal(await page.$('.thread-composer'), null, 'the dashboard must wait for the current draft owner');
    const counts = await page.$$eval('.stat-card strong', nodes => nodes.map(node => node.textContent));
    assert.ok(counts.length > 0 && counts.every(value => value === '—'), 'all content counts remain placeholders until loaded');
    assert.equal(await page.$('.home-grid .empty-state'), null, 'loading is not an empty library');
    await page.waitForFunction(() => document.body.innerText.includes('加载比平时久一些'), { timeout: 12_000 });
    await page.screenshot({ path: screenshots + '/loading-desktop.png', fullPage: true });
    await Promise.all([waitForHeldReads('en', 2), page.select('.language-switcher select', 'en')]);
    await page.waitForFunction(() => document.body.innerText.includes('This is taking longer than usual.'));
    await Promise.all([waitForHeldReads('zh-CN', 3), page.select('.language-switcher select', 'zh-CN')]);
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    assert.equal(await page.$eval('.loading-spinner', node => getComputedStyle(node).animationName), 'none');
    await page.setViewport({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'loading fits mobile');
    await page.screenshot({ path: screenshots + '/loading-mobile.png', fullPage: true });
    await page.setViewport({ width: 1280, height: 900 });
    // Each locale replaces the App's pending reads without surfacing old-scope
    // errors. Keep all three generations held until the current pair is observed.
    const heldBootstrap = pending.get('/api/bootstrap'), heldContent = pending.get('/api/content');
    assert.equal(heldBootstrap.length, 3, 'each locale starts one bootstrap read');
    assert.equal(heldContent.length, 3, 'each locale starts one shared content read');
    assert.equal(await page.$('.main-content > .notice.error'), null, 'obsolete reads do not surface an App stale-scope error');
    holdInitial = false;
    // Content invalidation already aborts older fetches: leave their obsolete
    // interception IDs alone. Bootstrap is not aborted, so release every generation.
    // Only the last content request is live; its interception failures must propagate.
    // A scoped editor can start its own read after the dashboard request fails.
    failContent = true;
    await Promise.all(heldBootstrap.map(request => request.continue()));
    const currentContent = heldContent.at(-1);
    const [initialFailure] = await Promise.all([
      page.waitForResponse(response => response.request() === currentContent),
      currentContent.respond({ status: 502, contentType: 'application/json', body: '{"error":"请求失败，请稍后再试"}' }),
    ]);
    assert.equal(initialFailure.status(), 502, 'current-locale content receives the injected failure');
    pending.clear();
    await page.waitForFunction(() => document.querySelector('.main-content > .notice.error')?.textContent.includes('请求失败，请稍后再试'));
    await page.waitForSelector(workspaceRetry + ':not(:disabled)');
    assert.equal(await page.$('.home-grid .empty-state'), null, 'failure must not claim there is no content');
    // Exercise another live 502 through the original forced workspace retry,
    // then recover through the same manual retry path.
    const optionsError = '.thread-composer .metadata-card > .notice.error';
    await page.waitForFunction(selector => document.querySelector(selector)?.textContent.includes('选项载入失败：请求失败，请稍后再试'), {}, optionsError);
    const [failedRetry] = await Promise.all([
      page.waitForResponse(response => response.url() === origin + '/api/content?refresh=1'),
      page.click(workspaceRetry),
    ]);
    assert.equal(failedRetry.status(), 502, 'workspace retry reaches the injected content failure');
    await page.waitForFunction(() => document.querySelector('.main-content > .notice.error')?.textContent.includes('请求失败，请稍后再试'));
    await page.waitForSelector(workspaceRetry + ':not(:disabled)');
    assert.equal(await page.$('.home-grid .empty-state'), null, 'a live content failure is not an empty library');
    failContent = false;
    const [recoveredRetry] = await Promise.all([
      page.waitForResponse(response => response.url() === origin + '/api/content?refresh=1'),
      page.click(workspaceRetry),
    ]);
    assert.equal(recoveredRetry.status(), 200, 'workspace retry receives fresh content');
    await page.waitForFunction(() => Number(document.querySelector('.stat-card strong')?.textContent) > 0);
    assert.ok(requests.includes('/api/content?refresh=1'), 'workspace retry reloads the failed content request');
    assert.equal(await page.$('.main-content > .notice.error'), null, 'workspace recovery clears its own error');
    // Editor options own their failed read; refreshing dashboard counts does not
    // reload them. The notice remains in the collapsed publishing-settings DOM.
    await expandQuickThread(page);
    assert.ok(await page.$(optionsError), 'refreshing dashboard counts preserves the editor option error');
    await page.click('.thread-composer .composer-tools > .composer-more[aria-expanded="false"]');
    await page.waitForSelector(optionsError + ' > button:not([aria-haspopup]):not(.toast-dismiss)', { visible: true });
    const [optionsContent, optionsTaxonomies] = await Promise.all([
      page.waitForResponse(response => response.url() === origin + '/api/content?refresh=1'),
      page.waitForResponse(response => new URL(response.url()).pathname === '/api/settings/taxonomies'),
      page.click(optionsError + ' > button:not([aria-haspopup]):not(.toast-dismiss)'),
    ]);
    assert.equal(optionsContent.status(), 200, 'composer option retry reloads content');
    assert.equal(optionsTaxonomies.status(), 200, 'composer option retry completes taxonomy loading');
    // Error text clears at retry start; enabled controls prove loadChoices ended.
    await page.waitForSelector('.thread-composer [data-field="extra.topics"] .choice-trigger:not(:disabled)');
    await page.waitForSelector('.thread-composer .article-references .reference-heading button:not(:disabled)');
    assert.equal(await page.$('.notice.error'), null, 'workspace and child option errors both recover');
    await page.click('.thread-composer .article-references .reference-heading button');
    await page.waitForSelector('.reference-dialog[open] input[type="radio"]', { visible: true });
    assert.ok(await page.$$eval('.reference-dialog[open] input[type="radio"]', nodes => nodes.length > 0), 'recovered composer options contain article references');
    await page.click('.reference-dialog[open] input[type=radio]');
    const referenceSearch = '.reference-dialog[open] input[type=search]';
    await page.focus(referenceSearch);
    await page.keyboard.press('Enter');
    await page.waitForSelector('.reference-dialog[open] .selection-footer button:not(:disabled)');
    await page.type(referenceSearch, 'no-match-for-this-reference');
    await page.waitForSelector('.reference-dialog[open] .selection-footer button:disabled');
    await page.keyboard.press('Enter');
    const refDialog = '.reference-dialog[open]';
    await page.$eval(referenceSearch, input => input.select());
    await page.keyboard.press('Backspace');
    await page.waitForSelector(refDialog + ' input:checked');
    const candidate = await page.$eval(refDialog + ' input:checked', input => input.value);
    await page.click(refDialog + ' .selection-footer button');
    await page.waitForSelector(refDialog, { hidden: true });
    await page.click('.thread-composer .article-references .reference-heading button');
    await page.waitForSelector(refDialog + ' input:disabled');
    assert.ok(await page.$$eval(refDialog + ' input:disabled', (nodes, value) => nodes.some(n => n.value === value), candidate));
    await page.click('.reference-dialog[open] .card-heading button');
    await page.waitForSelector('.reference-dialog[open]', { hidden: true });
    await page.click('.thread-composer .reference-chips li:last-child button');
    await page.click('.thread-composer .composer-tools > .composer-more[aria-expanded="true"]');
    failContent = true;
    const [failedLibrary] = await Promise.all([
      page.waitForResponse(response => response.url() === origin + '/api/content'),
      page.click('aside nav button:nth-child(2)'),
    ]);
    assert.equal(failedLibrary.status(), 502, 'library navigation reaches the injected content failure');
    await page.waitForSelector('.content-library .notice.error > button:not([aria-haspopup]):not(.toast-dismiss):not(:disabled)');
    assert.equal(await page.$('.content-library .empty-state'), null, 'failed library request is not an empty state');
    failContent = false;
    const [recoveredLibrary] = await Promise.all([
      page.waitForResponse(response => response.url() === origin + '/api/content?refresh=1'),
      page.click('.content-library .notice.error > button:not([aria-haspopup]):not(.toast-dismiss)'),
    ]);
    assert.equal(recoveredLibrary.status(), 200, 'library retry receives fresh content');
    await page.waitForSelector('.library-row .content-row');
    assert.equal(await page.$('.notice.error'), null, 'library recovery leaves no hidden errors');
    failDocument = true;
    const [failedDocument] = await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === '/api/document'),
      page.click('.library-row .content-row'),
    ]);
    assert.equal(failedDocument.status(), 502, 'opening a document reaches the injected document failure');
    const documentRetry = '.studio-view > .notice.error button';
    await page.waitForSelector(documentRetry, { visible: true });
    assert.equal(await page.$('.markdown-source'), null, 'failed document request must not expose an empty editable document');
    failDocument = false;
    const [recoveredDocument] = await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === '/api/document'),
      page.click(documentRetry),
    ]);
    assert.equal(recoveredDocument.status(), 200, 'document retry receives the saved document');
    await page.waitForSelector('.markdown-source');
    await page.waitForSelector('.editor-page [data-field="taxonomies.tags"] :is(fieldset, button):not(:disabled)');
    assert.equal(await page.$('.notice.error'), null, 'document and its independently loaded options both recover');
    console.log('PASS: parallel workspace reads, slow feedback, retry, document failure safety, reduced motion and mobile loading.');
  } catch (error) {
    // smoke.mjs owns a different page; capture this page before finally closes it.
    const state = await page.evaluate(() => ({
      counts: [...document.querySelectorAll('.stat-card strong')].map(node => node.textContent),
      notices: [...document.querySelectorAll('.notice.error')].map(node => ({
        text: node.textContent,
        visible: node.getClientRects().length > 0,
        retryDisabled: node.querySelector('button')?.disabled,
      })),
      loading: [...document.querySelectorAll('.loading-panel')].map(node => node.textContent),
    })).catch(() => null);
    console.error('Loading check failed:', JSON.stringify({ state, requests, responses, failures, pageErrors }));
    await page.screenshot({ path: screenshots + '/loading-failure.png', fullPage: true }).catch(() => {});
    throw error;
  } finally {
    for (const requests of pending.values()) for (const request of requests) await request.abort().catch(() => {});
    await context.close();
  }
}
