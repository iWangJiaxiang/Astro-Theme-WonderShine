import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Exercise the shipped browser module with a custom listener and deterministic card sizes.
export async function checkThreadImpressions(browser, origin) {
  const page = await browser.newPage();
  try {
    await page.setViewport({ width: 800, height: 300 });
    await page.setRequestInterception(true);
    const campaignScript = await readFile(new URL('../packages/theme/src/scripts/campaign.js', import.meta.url), 'utf8');
    const campaign = `<script data-aliases='{"utm_source":"src","utm_medium":"via","utm_campaign":"cid"}'>${campaignScript}</script>`;
    page.on('request', request => {
      const path = new URL(request.url()).pathname;
      if (path === '/__test/custom') {
        return request.respond({ contentType: 'text/html', body: `
          ${campaign.replace('<script ', '<script data-restore="yes" ')}
          <script>window.addEventListener('wondershine:campaign', event => window.received = event.detail)</script>` });
      }
      if (path !== '/__test/cards') return request.continue();
      return request.respond({ contentType: 'text/html', body: `<!doctype html><html lang="en"><head>${campaign}
        <script>
          window.testEvents = [];
          window.addEventListener('wondershine:analytics', event => window.testEvents.push(event.detail));
        </script>
        <style>*{margin:0}article{height:100px}</style></head><body>
        <div id="loading-box"></div><main data-thread-surface="home">
        ${Array.from({length:12}, (_, i) => '<article data-thread-id="' + (i === 0 ? 'covered' : i) + '"></article>').join('')}
        </main><script type="module" src="/js/analytics.js" data-analytics-events></script></body></html>` });
    });
    const shared = origin + '/__test/cards?id=123&src=wechat&via=social&cid=old&utm_campaign=new#section';
    await page.goto(shared, {waitUntil:'domcontentloaded'});
    assert.equal(page.url(), shared);
    // Give the observer a rendering opportunity while the loading mask is up.
    const paint = () => page.evaluate(() => new Promise(done =>
      requestAnimationFrame(() => requestAnimationFrame(done))));
    await paint();
    await page.evaluate(() => {
      // The first card under the mask must never be counted.
      document.querySelector('article').dataset.threadId = '0';
      document.querySelector('#loading-box').hidden = true;
    });
    await paint();
    await page.evaluate(() => {
      // Simulate an Astro swap. The listener stays attached to the same window.
      document.dispatchEvent(new Event('astro:before-swap'));
      const next = document.body.cloneNode(true);
      next.querySelector('main').dataset.threadSurface = 'timeline';
      next.querySelector('main').lastElementChild.remove();
      document.body.replaceWith(next);
      history.pushState({}, '', '/__test/timeline');
      document.documentElement.lang = 'zh-CN';
      document.dispatchEvent(new Event('astro:page-load'));
    });
    await page.waitForFunction(() => window.testEvents.length >= 8);
    let events = await page.evaluate(() => window.testEvents);
    const views = events.filter(event => event.name === 'pageview');
    assert.equal(views.length, 2);
    const first = new URL(views[0].url);
    assert.equal(first.pathname, '/__test/cards');
    assert.equal(first.hash, '#section');
    assert.deepEqual(Object.fromEntries(first.searchParams), {
      id: '123', utm_source: 'wechat', utm_medium: 'social', utm_campaign: 'new',
    });
    assert.equal(views[1].url, origin + '/__test/timeline');
    assert.equal(views[1].referrer, first.href);
    for (const [surface, lang, path] of [['home','en','/__test/cards'],['timeline','zh-CN','/__test/timeline']]) {
      const hits = events.filter(e => e.data?.surface === surface);
      assert.deepEqual(hits.map(e => e.data.thread_id), ['0','1','2']);
      assert.ok(hits.every(e => e.name === 'thread_impression' && e.data.lang === lang && new URL(e.url).pathname === path));
    }
    await page.evaluate(() => scrollTo(0, 100));
    await page.waitForFunction(() => window.testEvents.some(e => e.data?.thread_id === '3'));
    await page.evaluate(() => scrollTo(0, 0));
    await paint();
    events = await page.evaluate(() => window.testEvents);
    assert.equal(events.filter(e => e.data?.surface === 'timeline').length, 4);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable:true, value:'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      scrollTo(0, 500);
    });
    await paint();
    assert.equal(await page.evaluate(() => window.testEvents.length), events.length);
    await page.evaluate(() => {
      delete document.visibilityState;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForFunction(() => window.testEvents.some(e => e.data?.thread_id === '7'));
    const count = await page.evaluate(() => window.testEvents.length);
    await page.evaluate(() => {
      const body = document.body.cloneNode(true);
      body.querySelector('script[data-analytics-events]').remove();
      document.body.replaceWith(body);
      document.dispatchEvent(new Event('astro:page-load'));
    });
    await paint();
    assert.equal(await page.evaluate(() => window.testEvents.length), count);

    // Campaign normalization is available independently of analytics events.
    await page.goto(origin + '/__test/custom?src=email&utm_source=&cid=a%26b#section');
    assert.equal(await page.$('script[data-analytics-events]'), null);
    assert.deepEqual(await page.evaluate(() => window.received.utm), { utm_source: 'email', utm_campaign: 'a&b' });
    assert.equal(page.url(), origin + '/__test/custom?utm_source=email&utm_campaign=a%26b#section');
  } finally {
    await page.close();
  }
}
