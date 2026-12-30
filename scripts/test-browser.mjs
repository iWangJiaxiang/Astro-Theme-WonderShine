import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const demo = {
  siteRoot: path.join(workspace, 'examples/demo'),
  pages: [
    ['home', '/'], ['article', '/articles/welcome/'],
    ['threads', '/threads/'], ['thread', '/threads/11111111-2222-4333-8444-555555555555/'],
    ['series', '/collections/field-notes/'], ['category', '/categories/journal/'], ['tags', '/tags/design/'], ['timeline', '/timeline/'], ['topics', '/topics/'], ['topic', '/topics/t-design/'],
    ['chinese', '/zh-CN/'],
  ],
  navigation: { path: '/articles/', language: 'zh-CN', translatedPath: '/zh-CN/articles/' },
};

export async function checkBrowser(options = demo) {
  const siteRoot = path.resolve(options.siteRoot);
  const screenshots = path.resolve(process.env.WONDERSHINE_SCREENSHOTS || options.screenshots || 'temp/browser');
  await mkdir(screenshots, { recursive: true });
  const requireSite = createRequire(path.join(siteRoot, 'package.json'));
  const astro = path.join(path.dirname(requireSite.resolve('astro/package.json')), 'bin/astro.mjs');
  const reserve = createServer();
  await new Promise(resolve => reserve.listen(0, '127.0.0.1', resolve));
  const port = reserve.address().port;
  await new Promise(resolve => reserve.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, [astro, 'preview', '--root', siteRoot, '--host', '127.0.0.1', '--port', String(port)], {
    cwd: siteRoot, env: { ...process.env, ASTRO_PREVIEW_BACKGROUND: '1' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '', spawnError, browser;
  server.stderr.on('data', value => { logs += value; });
  server.stdout.on('data', value => { logs += value; });
  server.on('error', error => { spawnError = error; });
  try {
    for (let attempt = 0; attempt < 150; attempt++) {
      if (spawnError) throw spawnError;
      if (server.exitCode !== null) throw new Error(`Preview exited: ${logs}`);
      try { if ((await fetch(origin)).ok) break; } catch {}
      if (attempt === 149) throw new Error(`Preview did not start: ${logs}`);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    const executablePath = process.env.STUDIO_TEST_BROWSER || [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/usr/bin/chromium', '/usr/bin/google-chrome', '/usr/bin/chromium-browser',
    ].find(existsSync);
    assert.ok(executablePath, 'Set STUDIO_TEST_BROWSER to a Chrome executable');
    browser = await puppeteer.launch({ headless: true, executablePath });
    if (options === demo) {
      const {checkThreadImpressions} = await import('./test-thread-impressions.mjs');
      await checkThreadImpressions(browser, origin);
    }
    const page = await browser.newPage();
    await page.setCacheEnabled(false);
    await page.setViewport({ width: 1440, height: 900 });
    const failures = [], errors = [], requests = [];
    const pending = new Set();
    page.on('request', request => {
      requests.push(request.url());
      pending.add(request);
    });
    page.on('requestfinished', request => pending.delete(request));
    page.on('requestfailed', request => pending.delete(request));
    await page.evaluateOnNewDocument(() => {
      window.__navigationEvents = [];
      for (const name of ['astro:before-preparation', 'astro:after-preparation', 'astro:before-swap', 'astro:after-swap', 'astro:page-load']) {
        document.addEventListener(name, event => {
          window.__navigationEvents.push([name, event.to?.pathname || location.pathname]);
          if (window.__navigationEvents.length > 12) window.__navigationEvents.shift();
        });
      }
    });
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => {
      if (response.url().startsWith(origin) && response.status() >= 400) failures.push(`${response.url()} ${response.status()}`);
    });
    const twikooAPI = origin + '/__test/twikoo';
    const emojiJSON = twikooAPI + '/emoji.json';
    // Use the real Twikoo bundle with local responses for the service and emoji catalog.
    const commentFixtures = new Map([
      [twikooAPI, {data:[], config:{SHOW_EMOTION:'true', EMOTION_CDN:emojiJSON}}],
      [emojiJSON, {Emoji:{type:'emoticon', container:[{icon:'🙂', text:'Smile'}]}}],
    ]);
    await page.setRequestInterception(true);
    page.on('request', request => {
      const url = request.url();
      if (options === demo && commentFixtures.has(url)) {
        return request.respond({contentType:'application/json', body:JSON.stringify(commentFixtures.get(url))});
      }
      return url.startsWith(origin) || url.startsWith('data:') ? request.continue() : request.abort();
    });
    // A reduced-motion page can settle without producing another animation frame.
    const settled = () => page.waitForFunction(() => {
      const background = document.querySelector('#loading-box .loading-bg');
      return (!background || getComputedStyle(background).visibility === 'hidden') && !document.documentElement.hasAttribute('data-astro-transition');
    }, {polling:100});
    async function waitForPath(expected) {
      try {
        await page.waitForFunction(path => location.pathname === path, {polling: 100}, expected);
      } catch (error) {
        const styles = await page.$$eval('link[rel=preload][as=style]', links => links.map(link => link.getAttribute('href')));
        const events = await page.evaluate(() => window.__navigationEvents);
        const waiting = [...pending].map(request => new URL(request.url()).pathname);
        throw new Error(JSON.stringify({expected, actual: page.url(), events, styles, waiting, errors, failures}), {cause: error});
      }
    }
    const finishLayout = () => page.evaluate(async () => {
      // Wait for short layout animations without requiring a frame after a viewport change.
      const animations = document.getAnimations().filter(animation =>
        animation.playState === 'running' && animation.effect?.getComputedTiming().endTime <= 1000);
      if (!animations.length) return;
      let timeout;
      try {
        await Promise.race([
          Promise.allSettled(animations.map(animation => animation.finished)),
          new Promise(resolve => { timeout = setTimeout(resolve, 1000); }),
        ]);
      } finally {
        clearTimeout(timeout);
      }
    });
    for (const [name, route] of options.pages) {
      console.log(`Checking ${route}`);
      requests.length = 0;
      const response = await page.goto(origin + route, { waitUntil: 'networkidle0' });
      assert.equal(response.status(), 200, route);
      await settled();
      if (options === demo) {
        assert.equal(await page.$('script[data-analytics-events]'), null, 'Demo analytics default to off');
        if (name === 'topics') assert.equal(await page.$eval('.topic-card[data-count="1"] .topic-stats span', el => el.textContent.trim()), '1 entry');
        const surface = {home:'home', chinese:'home', threads:'threads', timeline:'timeline'}[name];
        if (surface) assert.ok(await page.$(`[data-thread-surface="${surface}"] [data-thread-id]`));
        else assert.equal(await page.$('[data-thread-surface] [data-thread-id]'), null);
        assert.equal(await page.$('[data-kind="article"][data-thread-id], aside [data-thread-surface]'), null);
      }
      if (options === demo && name === 'article') {
        const trigger = '#nav-console button';
        const dialog = 'dialog#console';
        const closeButton = dialog + ' .close-btn';
        assert.equal(await page.$('#twikoo_visitors'), null);
        assert.equal(await page.$('.post-meta-wechat'), null);
        await page.focus(trigger);
        await page.keyboard.press('Enter');
        await page.waitForSelector(dialog + ':modal');
        assert.ok(await page.$(closeButton + ':focus'), 'Focus enters the dashboard on open');
        await page.keyboard.down('Shift');
        await page.keyboard.press('Tab');
        await page.keyboard.up('Shift');
        assert.ok(await page.$(dialog + ' .button-group button:focus'), 'Reverse Tab reaches the last visible dashboard action');
        await page.keyboard.press('Tab');
        assert.ok(await page.$(closeButton + ':focus'), 'Tab wraps to the close button');
        await page.keyboard.press('Escape');
        assert.equal(await page.$(dialog + '[open]'), null);
        assert.ok(await page.$(trigger + ':focus'), 'Escape returns focus to the dashboard trigger');
        await page.keyboard.press('Enter');
        await page.keyboard.press('Enter');
        assert.ok(await page.$(trigger + ':focus'), 'The close button also returns focus');
        const shortcuts = await page.evaluate(() => {
          const enabled = GLOBAL_CONFIG.keyboard;
          const toggle = document.createElement('button');
          toggle.id = 'consoleKeyboard';
          const input = document.createElement('input');
          document.body.append(toggle, input);
          GLOBAL_CONFIG.keyboard = true;
          function dispatch(target, key, options = {}) {
            const event = new KeyboardEvent('keydown', {key, shiftKey: true, bubbles: true, cancelable: true, ...options});
            return target.dispatchEvent(event);
          }
          const defaults = [dispatch(toggle, 'K')];
          wjx.keyboardToggle();
          defaults.push(dispatch(input, 'K'), dispatch(toggle, 'K', {isComposing: true}), dispatch(toggle, 'K'));
          const pressed = toggle.getAttribute('aria-pressed');
          let search;
          toggle.addEventListener('keydown', event => { search = wjx.shiftShortcut(event); }, {once: true});
          dispatch(toggle, 'S');
          GLOBAL_CONFIG.keyboard = enabled;
          toggle.remove();
          input.remove();
          return {defaults, pressed, search};
        });
        assert.deepEqual(shortcuts, {defaults: [true, true, true, false], pressed: 'false', search: 's'});
        console.log('PASS: keyboard dashboard entry, focus wrap and return, and no view count without a source.');
      }
      if (options === demo && ['home', 'chinese'].includes(name)) {
        const prefix = name === 'chinese' ? '/zh-CN' : '';
        const subscribe = await page.$eval('#footer-bar a[href$="/subscribe/"]', a => a.pathname);
        assert.equal(subscribe, prefix + '/subscribe/');
        const subscriptionPage = await browser.newPage();
        try {
          await subscriptionPage.goto(origin + subscribe);
          const feeds = await subscriptionPage.$$eval('.feed-card .rss-plan-rss', links => links.map(link => link.pathname));
          assert.deepEqual(feeds, ['rss.xml', 'articles.xml'].map(name => prefix + '/' + name));
          assert.equal(await subscriptionPage.$eval('.feed-card .rss-plan-atom', link => link.pathname), prefix + '/atom.xml');
          for (const filename of ['rss.xml', 'articles.xml', 'threads.xml', 'timeline.xml']) {
            const rss = await fetch(origin + prefix + '/' + filename);
            assert.equal(rss.status, 200);
            assert.match(await rss.text(), /<rss version="2.0"/);
          }
          if (!prefix) {
            await subscriptionPage.setViewport({width:390,height:844,deviceScaleFactor:1});
            await subscriptionPage.$eval('.rss-plan-list', list => list.scrollIntoView({block:'center'}));
            await subscriptionPage.waitForSelector('.feed-copy:not([hidden])');
            assert.ok(await subscriptionPage.$$eval('.feed-card', rows => rows.every(row => {
              const link = row.querySelector('a');
              const copy = row.querySelector('.feed-copy').getBoundingClientRect();
              return new URL(link.querySelector('.feed-url').textContent).pathname === link.pathname &&
                link.getBoundingClientRect().right <= innerWidth && copy.height >= 44 && copy.right <= innerWidth;
            })));
            assert.ok(await subscriptionPage.$$eval('.rss-plan-list > a.rss-plan-item', cards => cards.every(card => {
              const title = card.querySelector('.rss-plan-title').getBoundingClientRect();
              const icon = card.querySelector('.rss-plan-icon').getBoundingClientRect();
              const arrow = card.querySelector('.rss-plan-arrow').getBoundingClientRect();
              return icon.right <= title.left && title.right <= arrow.left && arrow.right <= innerWidth;
            })));
            await subscriptionPage.waitForFunction(() => !document.querySelector('#loading-box .loading-bg') || getComputedStyle(document.querySelector('#loading-box .loading-bg')).visibility === 'hidden', {polling:100});
            await subscriptionPage.screenshot({path:path.join(screenshots, 'blog-subscriptions.png')});
          }
        } finally { await subscriptionPage.close(); }

        // Enable touch before the first navigation. Switching modes on a loaded page triggers a reload.
        const mobilePage = await browser.newPage();
        try {
          await mobilePage.setViewport({width: prefix ? 390 : 320, height: 844, isMobile: true, hasTouch: true});
          await mobilePage.goto(origin + route, {waitUntil: 'networkidle0'});
          await mobilePage.waitForSelector('#loading-box .loading-bg', {hidden: true});
          const wechatPath = prefix + '/wechat/';
          assert.equal(await mobilePage.$eval('#card-wechat', card => card.pathname), wechatPath);
          await mobilePage.$eval('#card-wechat', async card => {
            await document.fonts.ready;
            card.scrollIntoView({behavior: 'instant', block: 'center'});
          });
          await mobilePage.waitForSelector('#page-header.nav-fixed');
          const cardFits = await mobilePage.$eval('#card-wechat', card => {
            const bounds = card.getBoundingClientRect();
            const center = document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
            return card.contains(center) && bounds.height >= 44 && bounds.left >= 0 && bounds.right <= innerWidth
              && card.scrollWidth <= card.clientWidth && !card.querySelector('img, picture');
          });
          assert.ok(cardFits, route + ' mobile subscription link must be visible and tappable');
          await mobilePage.screenshot({path: path.join(screenshots, 'blog-' + name + '-wechat-mobile.png')});
          await mobilePage.tap('#card-wechat');
          await mobilePage.waitForFunction(expected => location.pathname === expected, {polling: 100}, wechatPath);
          await mobilePage.waitForFunction(() => document.querySelector('.wechatOA-name')?.checkVisibility(), {polling: 100});
          assert.ok(await mobilePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
          console.log('PASS: mobile subscription link opens ' + wechatPath);
        } finally { await mobilePage.close(); }

        const thread = prefix + '/threads/11111111-2222-4333-8444-555555555555/';
        const timeline = prefix + '/timeline/';
        const menu = '#nav .menus_item > a[href="' + prefix + '/threads/"]';
        const submenu = menu + ' + .menus_item_child';
        const drawer = '#sidebar-menus[data-home-drawer]';
        const trigger = '#toggle-menu button';
        await page.setViewport({width:1440,height:900});
        assert.equal(await page.$eval('#home-threads-title', h=>h.textContent),prefix?'最近动态':'Recent threads');
        assert.equal(await page.$eval('.home-threads-more', a=>a.pathname),prefix+'/threads/');
        const notes=await page.$$eval('.home-feed-clip li', items=>items.map(item=>({
          path:item.querySelector('.home-thread').pathname,
          comment:item.querySelector('.home-thread-comment')?.getAttribute('href')??null,
        })));
        assert.equal(notes.length,3);
        assert.equal(notes[0].path,thread);
        assert.deepEqual(notes.map(note=>note.comment),notes.map((note,i)=>prefix||i===1?null:note.path+'#post-comment'));
        const slide='.home-slide:not([hidden])';
        const coverTone=()=>page.$eval('#body-wrap',el=>el.style.getPropertyValue('--home-cover-color'));
        await page.waitForFunction(()=>document.querySelector('#body-wrap').style.getPropertyValue('--home-cover-color'));
        const initialColor=await coverTone();
        const coldPage = await browser.newPage();
        try {
          await coldPage.setJavaScriptEnabled(false);
          await coldPage.goto(origin + prefix + '/');
          const initialPaint = await coldPage.$eval('#body-wrap', scope => ({
            color: getComputedStyle(scope).getPropertyValue('--home-cover-color'),
            preset: getComputedStyle(scope).getPropertyValue('--home-initial-cover').trim(),
          }));
          assert.equal(initialPaint.preset, initialColor);
          const channels = initialColor.slice(1).match(/../g).map(channel => parseInt(channel, 16));
          assert.equal(initialPaint.color.trim(), 'rgb(' + channels.join(', ') + ')');
        } finally { await coldPage.close(); }
        assert.equal(await page.$eval(slide,a=>a.pathname),prefix+'/articles/welcome/');
        assert.equal(await page.$$eval('.home-carousel link[rel=preload]',links=>links.filter(link=>matchMedia(link.media).matches).length),1);
        assert.ok(await page.$eval('.home-highlights',panel=>panel.querySelector('.home-carousel').getBoundingClientRect().right<=panel.querySelector('.home-threads').getBoundingClientRect().left+1));
        assert.notEqual(await page.$eval(slide+' img',img=>getComputedStyle(img).maskImage),'none');
        const activeDot='.home-slide-dots [aria-pressed="true"]';
        assert.equal(await page.$eval(activeDot,dot=>dot.dataset.page),'0');
        await page.click('.home-slide-dots [data-page="1"]');
        assert.equal(await page.$eval(slide,a=>a.pathname),prefix+'/collections/field-notes/first/');
        assert.equal(await page.$eval(activeDot,dot=>dot.dataset.page),'1');
        await page.keyboard.press('ArrowLeft');
        assert.equal(await page.$eval(activeDot,dot=>dot===document.activeElement),true);
        const profileBackground=()=>page.$eval('#aside-content .card-info',card=>getComputedStyle(card,'::before').backgroundImage);
        await finishLayout();
        const firstBackground=await profileBackground();
        const authorContent=await page.$eval('#aside-content .card-info',card=>card.innerHTML);
        assert.ok(await page.$eval('.home-feed-clip',clip=>{
          const last=clip.querySelector('li:last-child .home-thread-meta').getBoundingClientRect();
          return last.bottom<=clip.getBoundingClientRect().bottom;
        }), 'The third thread and its comment entry fit in the desktop panel');
        await finishLayout();
        await page.screenshot({path:path.join(screenshots,'blog-'+name+'-featured.png')});
        await page.click('.home-slide-controls [data-step="1"]');
        assert.equal(await page.$eval(slide,a=>a.pathname),prefix+'/collections/field-notes/first/');
        await page.waitForFunction(initial=>{const color=document.querySelector('#body-wrap').style.getPropertyValue('--home-cover-color');return color&&color!==initial;},{},initialColor);
        await finishLayout();
        assert.notEqual(await profileBackground(),firstBackground);
        assert.equal(await page.$eval('#aside-content .card-info',card=>card.innerHTML),authorContent);
        await page.screenshot({path:path.join(screenshots,'blog-'+name+'-recommendations.png')});
        await page.keyboard.press('ArrowLeft');
        assert.equal(await page.$eval(slide,a=>a.pathname),prefix+'/articles/welcome/');
        // Both covers are cached. Sample the same switch at a fixed point on each viewport.
        const sampleSwitch = () => page.evaluate(() => {
          const scope = document.querySelector('#body-wrap');
          const carousel = scope.querySelector('.home-carousel');
          const previous = carousel.querySelector('.home-slide:not([hidden])');
          carousel.querySelector('[data-step="1"]').click();
          const active = carousel.querySelector('.home-slide:not([hidden])');
          const transitions = [...active.getAnimations(), ...previous.getAnimations(), ...scope.getAnimations()].filter(a => a instanceof CSSTransition);
          for (const animation of transitions) {
            animation.pause();
            animation.currentTime = animation.effect.getTiming().duration / 2;
          }
          return {
            properties: transitions.map(a => a.transitionProperty),
            opacity: Number(getComputedStyle(active).opacity),
            x: active.getBoundingClientRect().left - carousel.getBoundingClientRect().left,
            outgoingInert: previous.inert,
            outgoingTitle: getComputedStyle(previous.querySelector('.home-slide-copy')).visibility,
          };
        });
        const resumeSwitch = () => page.evaluate(() => {
          for (const animation of document.getAnimations()) {
            if (animation instanceof CSSTransition && animation.playState === 'paused') animation.play();
          }
        });
        if (!prefix) {
          await finishLayout();
          const mid = await sampleSwitch();
          assert.ok(mid.outgoingInert && mid.opacity > 0 && mid.opacity < 1, JSON.stringify(mid));
          assert.ok(mid.properties.includes('--home-cover-color'), JSON.stringify(mid));
          assert.equal(mid.outgoingTitle, 'hidden');
          await page.screenshot({path:path.join(screenshots,'blog-home-crossfade.png')});
          await resumeSwitch();
          await finishLayout();
          await page.click('.home-slide-controls [data-step="-1"]');
          await finishLayout();
        }
        await page.$eval('.home-feed-clip ol',list=>{list.lastElementChild.style.minHeight='600px'});
        await page.waitForSelector('.home-feed-clip[data-overflow]');
        // Sample the first frame before the growing panel can hide a jump in the fade.
        const opening = await page.$eval('.home-threads', sidebar => {
          const clip = sidebar.querySelector('.home-feed-clip');
          const footer = sidebar.querySelector('.home-feed-footer');
          const before = getComputedStyle(clip).maskImage;
          footer.querySelector('button').click();
          return {
            before,
            after: getComputedStyle(clip).maskImage,
            shadowTop: parseFloat(getComputedStyle(footer, '::before').top),
          };
        });
        assert.equal(opening.after, opening.before, 'Opening must not dim visible threads');
        assert.ok(opening.shadowTop >= 0, 'The footer shadow stays below the threads');
        await finishLayout();
        await page.click('.home-feed-collapse');
        await finishLayout();
        await page.$eval('.home-feed-clip ol',list=>{list.style.height='40px';list.lastElementChild.style.minHeight=''});
        await page.waitForSelector('.home-feed-clip:not([data-overflow])');
        await page.$eval('.home-feed-clip ol',list=>list.style.removeProperty('height'));

        for (const width of [1440, 1165]) {
          await page.setViewport({width, height:900});
          await page.waitForSelector(menu, {visible:true});
          await page.waitForSelector('.home-thread', {visible:true});
          assert.equal(await page.$eval(trigger, button => button.checkVisibility()), false);
          if (width === 1440) await (await page.$(menu)).hover();
          else await page.focus(menu);
          await page.waitForSelector(submenu, {visible:true});
          assert.equal(await page.$eval(submenu + ' a', link => link.pathname), timeline);
          await finishLayout();
          if (width === 1440) await page.screenshot({path:path.join(screenshots, 'blog-' + name + '-submenu.png')});
          await page.mouse.move(0,0);
          await page.$eval(menu, link => link.blur());
        }

        await page.setViewport({width:390, height:844});
        await page.waitForSelector(trigger, {visible:true});
        await page.waitForSelector('.home-thread', {visible:true});
        await finishLayout();
        assert.equal(await page.$eval(menu, link => link.checkVisibility({visibilityProperty:true})), false);
        assert.equal(await page.$eval('#aside-content .card-info',card=>card.checkVisibility()),false);
        assert.equal(await page.$eval(slide+' img',img=>getComputedStyle(img).maskImage),'none');
        assert.ok(await page.$eval('.home-highlights',panel=>panel.querySelector('.home-carousel').getBoundingClientRect().bottom<=panel.querySelector('.home-threads').getBoundingClientRect().top+1));
        await page.screenshot({path:path.join(screenshots, 'blog-' + name + '-mobile.png')});
        if (!prefix) {
          const mid = await sampleSwitch();
          assert.ok(mid.properties.includes('translate') && mid.x > 0 && mid.x < 390, JSON.stringify(mid));
          await resumeSwitch();
          await finishLayout();
          await page.click('.home-slide-controls [data-step="-1"]');
          await finishLayout();
        }
        await page.evaluate(() => window.scrollTo({ top: 280, behavior: 'instant' }));
        await page.waitForSelector('#page-header.nav-fixed #randomPost_button');
        await finishLayout();
        assert.ok(await page.$eval('#randomPost_button button', button => button.checkVisibility({ opacityProperty: true, visibilityProperty: true })));
        await page.screenshot({path:path.join(screenshots, 'blog-' + name + '-fixed-nav.png')});
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        await page.waitForSelector('#page-header:not(.nav-fixed)');
        await page.click(trigger);
        await page.waitForSelector(drawer + '[open]');
        await finishLayout();
        const open = await page.$eval(drawer, panel => {
          const bounds = panel.getBoundingClientRect();
          const mask = getComputedStyle(panel,'::backdrop');
          return {edge:bounds.right, width:bounds.width, mask:mask.backdropFilter, opacity:mask.opacity,
            duration:getComputedStyle(panel).transitionDuration, overflow:document.body.style.overflow};
        });
        await page.screenshot({path:path.join(screenshots, 'blog-' + name + '-drawer.png')});
        assert.equal(open.edge, 390);
        assert.equal(open.width, 300);
        assert.match(open.mask, /blur\(20px\)/);
        assert.equal(open.opacity, '1');
        assert.match(open.duration, /0\.5s/);
        assert.equal(open.overflow, 'hidden');
        assert.ok(await page.$(drawer + ' a[href="' + timeline + '"]'));

        const closed = async () => {
          await page.waitForFunction(selector => !document.querySelector(selector).open && document.body.style.overflow !== 'hidden', {}, drawer);
          assert.equal(await page.$eval(trigger, button => button.getAttribute('aria-expanded')), 'false');
          await finishLayout();
        };
        await page.mouse.click(30,300);
        await closed();
        await page.click(trigger);
        await page.keyboard.press('Escape');
        await closed();
        assert.equal(await page.$eval(trigger, button => button === document.activeElement), true);
        await page.click(trigger);
        await page.setViewport({width:1440,height:900});
        await closed();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);

        if (!prefix) {
          await page.setViewport({width:320,height:720});
          await page.waitForSelector(trigger, {visible:true});
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
          const layout = await page.evaluate(() => {
            const link = document.querySelector('#site-name');
            const title = link.querySelector('span');
            const toolbar = document.querySelector('#nav-right');
            const originalTitle = title.textContent;
            const search = document.createElement('div');
            search.id = 'search-button';
            search.innerHTML = '<button class="site-page nav-item" type="button">Search</button>';
            try {
              title.textContent = 'WonderShine: a very long site title with every navigation tool enabled';
              toolbar.prepend(search);
              return {
                titleRight: link.getBoundingClientRect().right,
                titleWidth: link.clientWidth,
                titleScrollWidth: link.scrollWidth,
                toolbarLeft: toolbar.getBoundingClientRect().left,
                groupWidth: document.querySelector('#nav-group').clientWidth,
                groupDisplay: getComputedStyle(document.querySelector('#nav-group')).display,
                toolbarRight: toolbar.getBoundingClientRect().right,
                viewportWidth: innerWidth,
              };
            } finally {
              title.textContent = originalTitle;
              search.remove();
            }
          });
          assert.ok(layout.titleRight <= layout.toolbarLeft && layout.titleScrollWidth > layout.titleWidth &&
            layout.toolbarRight <= layout.viewportWidth, JSON.stringify(layout));
        }

        if (!prefix) {
          await page.emulateMediaFeatures([{name:'prefers-reduced-motion', value:'reduce'}]);
          await page.setViewport({width:390,height:844});
          const instant = await sampleSwitch();
          assert.deepEqual(instant.properties, []);
          assert.equal(instant.x, 0);
          assert.equal(instant.opacity, 1);
          const target = drawer + '[open] a[href="/threads/"]';
          await page.evaluate(() => {
            const trace = window.__homeDrawerNavigationProbe = [];
            const controller = new AbortController();
            for (const type of ['astro:before-preparation', 'astro:before-swap', 'astro:page-load']) {
              document.addEventListener(type, () => {
                trace.push(type + ' ' + location.pathname);
                if (type === 'astro:page-load' && location.pathname === '/') controller.abort();
              }, {signal:controller.signal});
            }
          });
          const waitForDrawerPage = async pathname => {
            await page.waitForFunction(expected => location.pathname === expected
              && window.__homeDrawerNavigationProbe?.includes('astro:page-load ' + expected), {polling:100}, pathname);
            await settled();
          };
          try {
            await page.locator(trigger).click();
            const link = await page.waitForSelector(target, {visible:true});
            assert.equal(await page.$eval(drawer, panel => getComputedStyle(panel).transitionDuration), '0s');
            await link.scrollIntoView();
            await page.waitForFunction(link => {
              const {left, top, width, height} = link.getBoundingClientRect();
              return link.contains(document.elementFromPoint(left + width / 2, top + height / 2));
            }, {}, link);
            await page.evaluate(() => document.addEventListener('click', event => {
              window.__homeDrawerNavigationProbe.push({clicked:event.target.tagName, href:event.target.closest('a')?.getAttribute('href')});
            }, {capture:true, once:true}));
            await page.locator(target).click();
            await waitForDrawerPage('/threads/');
            await page.goBack();
            await waitForDrawerPage('/');
          } catch (error) {
            const state = await page.evaluate(() => ({
              trace:window.__homeDrawerNavigationProbe,
              loading:document.querySelector('#loading-box')?.className,
              visibility:document.querySelector('#loading-box .loading-bg')?.checkVisibility({visibilityProperty:true}),
              transition:document.documentElement.getAttribute('data-astro-transition'),
            })).catch(() => null);
            console.error('Mobile drawer navigation failed', JSON.stringify({url:page.url(), state, errors, failures}));
            await page.screenshot({path:path.join(screenshots, 'blog-drawer-navigation-failure.png')}).catch(console.error);
            throw error;
          }
          await page.click(trigger);
          await page.waitForSelector(drawer + '[open]');
          await page.keyboard.press('Escape');
          await closed();
          await page.emulateMediaFeatures([]);
          await page.setViewport({width:1440,height:900});
        }
      }
      if (options === demo && ['threads', 'thread', 'topics', 'topic', 'timeline'].includes(name)) {
        for (const width of [390, 820, 1100, 1440]) {
          await page.setViewport({ width, height: 900 });
          await finishLayout();
          const edges = await page.evaluate(() => {
            const nav = document.querySelector('#nav-group');
            const heading = document.querySelector('.activity-heading').getBoundingClientRect();
            const sidebar = document.querySelector('#aside-content').getBoundingClientRect();
            const bounds = nav.getBoundingClientRect();
            const style = getComputedStyle(nav);
            const right = sidebar.width && sidebar.left >= heading.right ? sidebar.right : heading.right;
            return {
              left: heading.left - bounds.left - parseFloat(style.paddingLeft),
              right: bounds.right - parseFloat(style.paddingRight) - right,
            };
          });
          assert.ok(Math.abs(edges.left) <= 1 && Math.abs(edges.right) <= 1, JSON.stringify({ name, width, edges }));
          if (width === 820) {
            await page.evaluate(() => window.activateDarkMode());
            await finishLayout();
            await page.screenshot({path:path.join(screenshots, 'blog-' + name + '-dark.png')});
            await page.evaluate(() => window.activateLightMode());
          }
        }
        assert.equal(await page.$eval('#aside-content .card-recent-post .title', link => link.pathname), '/articles/welcome/');
        assert.ok(await page.$('#aside-content .activity-topic-counts a'));
        await page.setViewport({width:390,height:844});
        await finishLayout();
        assert.ok(await page.evaluate(() => {
          const aside = document.querySelector('#aside-content').getBoundingClientRect();
          const links = document.querySelectorAll('#aside-content .card-recent-post .title, #aside-content .activity-topic-counts a');
          return [...links].every(link => link.getBoundingClientRect().height > 0) && aside.height > 0 && aside.top >= document.querySelector('.activity-main').getBoundingClientRect().bottom
            && document.documentElement.scrollWidth <= innerWidth;
        }));
        if (['threads', 'topics', 'topic'].includes(name)) {
          await page.screenshot({path:path.join(screenshots, 'blog-' + name + '-mobile.png')});
        }
        if (name === 'threads') {
          assert.ok(await page.$('.activity-shortcuts a[href="/topics/"]'));
          assert.ok(await page.$('.activity-shortcuts a[href="/timeline/"]'));
          const copied = await page.$eval('.thread-card [data-copy-thread]', async button => {
            const original = window.btf.copyText;
            let url;
            try {
              window.btf.copyText = async text => { url = text; return true; };
              button.click();
              return !button.hidden && url === button.closest('footer').querySelector('a').href;
            } finally {
              window.btf.copyText = original;
            }
          });
          assert.ok(copied, 'Copy the canonical thread URL from its card');
        }
        if (name === 'topics') {
          assert.ok(await page.$('.topic-stats a[href="/topics/t-design/"]'));
          assert.ok(await page.$('.topic-latest[href="/threads/11111111-2222-4333-8444-555555555555/"]'));
        }
        if (name === 'topic') {
          assert.ok(await page.$('.activity-back[href="/topics/"]'));
          assert.equal(await page.$('.timeline-links a[href="/topics/t-design/"]'), null);
          assert.ok(await page.$('.timeline-links a[href="/threads/11111111-2222-4333-8444-555555555555/"]'));
        }
        await page.$eval('#aside-content', aside => aside.scrollIntoView({behavior:'instant'}));
        await page.screenshot({path:path.join(screenshots, 'blog-' + name + '-sidebar-mobile.png')});
        await page.setViewport({width:1440,height:900});
        await page.evaluate(() => window.scrollTo({top:0,behavior:'instant'}));
      }
      if (options === demo && ['threads', 'timeline', 'topics'].includes(name)) {
        assert.equal(await page.$('.activity-eyebrow'), null);
      }
      if (options === demo && name === 'thread') {
        assert.equal(await page.$('.activity-detail-top'), null);
        assert.ok(await page.$('.activity-heading h1'));
      }
      if (options === demo && ['threads', 'thread'].includes(name)) {
        assert.ok(await page.$eval('.thread-card', card => {
          const avatar = card.querySelector('.thread-author img').getBoundingClientRect();
          const author = card.querySelector('.thread-author strong').getBoundingClientRect();
          const body = card.querySelector('.thread-body').getBoundingClientRect();
          return Math.abs(avatar.left - body.left) < 1 && author.left >= avatar.right && author.left - avatar.right <= 16;
        }));
      }
      if (options === demo && ['home', 'article', 'thread', 'timeline', 'topics'].includes(name)) {
        const times = await page.$$eval(':is(#post-meta, .activity-main, .activity-overview, #home_top, #recent-posts) time[datetime]', nodes =>
          nodes.map(node => ({text:node.textContent,date:node.dateTime,title:node.title})));
        assert.ok(times.length, 'Publication times are present');
        for (const time of times.filter(item => item.date)) {
          assert.doesNotMatch(time.text, /UTC/);
          if (/^\d{4}-\d{2}-\d{2}$/.test(time.date)) assert.equal(time.title, time.date);
          else assert.match(time.title, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
        }
      }
      if (options === demo && name === 'series') {
        const collectionFeed = await page.$eval('#post-meta a[href$="rss.xml"]', link => link.pathname);
        assert.equal(collectionFeed, '/collections/field-notes/rss.xml');
        const entries = await page.evaluate(async () => {
          const result = {};
          const canonical = new URL(document.querySelector('link[rel="canonical"]').href);
          for (const link of document.querySelectorAll('link[rel="alternate"][type="application/rss+xml"]')) {
            const feed = new URL(link.getAttribute('href'));
            if (feed.origin !== canonical.origin) throw new Error('Unexpected feed origin at ' + feed.href);
            // Read the generated file from the preview server, not the published domain.
            const response = await fetch(feed.pathname);
            const xml = new DOMParser().parseFromString(await response.text(), 'application/xml');
            if (!response.ok || xml.documentElement.localName !== 'rss') throw new Error('Invalid RSS at ' + link.href);
            result[feed.pathname] = [...xml.querySelectorAll('item > guid')].map(guid => new URL(guid.textContent).pathname);
          }
          return result;
        });
        assert.deepEqual(entries[collectionFeed], ['/collections/field-notes/first/']);
        assert.ok(entries['/articles.xml'].includes('/articles/welcome/'));
        assert.ok(entries['/threads.xml'].length && entries['/threads.xml'].every(path => path.startsWith('/threads/')));
        assert.deepEqual(entries['/rss.xml'], entries['/timeline.xml']);
        assert.deepEqual([...entries['/rss.xml']].sort(), [...entries['/articles.xml'], ...entries['/threads.xml']].sort());
      }
      if (options === demo && name === 'timeline') {
        const discussion = await page.$eval('.timeline-event[data-kind="thread"] .timeline-read', link => ({text:link.textContent,hash:link.hash}));
        assert.match(discussion.text, /Join the discussion/);
        assert.equal(discussion.hash, '#post-comment');
        const rail = await page.$$eval('.timeline-list--connected .timeline-event:not([hidden])', entries => entries.map(entry => {
          const dot = getComputedStyle(entry, '::before');
          const left = entry.getBoundingClientRect().left + parseFloat(dot.left);
          return {
            betweenColumns: left > entry.querySelector('.timeline-date').getBoundingClientRect().right
              && left + parseFloat(dot.width) < entry.querySelector('.timeline-content').getBoundingClientRect().left,
            dot: dot.content,
            line: getComputedStyle(entry, '::after').content,
          };
        }));
        assert.ok(rail.length > 1 && rail.every(entry => entry.dot !== 'none' && entry.betweenColumns));
        assert.ok(rail.slice(0, -1).every(entry => entry.line !== 'none'));
        assert.equal(rail.at(-1).line, 'none');
        assert.equal(await page.$eval('#aside-content', aside => getComputedStyle(aside).borderTopWidth), '0px');
        assert.deepEqual(await page.$$eval('.activity-subscriptions a', links => links.map(link => link.pathname).sort()), ['/articles.xml', '/threads.xml', '/timeline.xml']);
        assert.equal(await page.$$eval('.activity-counts a', links => links.length), 3);
        assert.ok(await page.$$eval('.activity-recent li', items => items.length <= 4));
        await page.setViewport({width:390,height:844});
        const layout = await page.evaluate(() => {
          const main = document.querySelector('.activity-main').getBoundingClientRect();
          const aside = document.querySelector('#aside-content').getBoundingClientRect();
          return {after:aside.top >= main.bottom, visible:aside.height > 0, overflow:document.documentElement.scrollWidth > innerWidth};
        });
        assert.deepEqual(layout,{after:true,visible:true,overflow:false});
        await page.screenshot({path:path.join(screenshots,'blog-activity-mobile.png')});
        await page.setViewport({width:1440,height:900});
      }
      await finishLayout();
      await page.screenshot({ path: path.join(screenshots, `blog-${name}.png`) });
      const broken = await page.$$eval('img', images => images.filter(image => image.offsetParent && image.complete && !image.naturalWidth && image.src.startsWith(location.origin)).map(image => image.src));
      assert.deepEqual(broken, [], route);
      if (options === demo && ['home', 'timeline'].includes(name)) {
        assert.deepEqual(requests.filter(url => /\/libs\/(prism\/.*\.js|katex\/|qrcode\/)/.test(url)), [], 'Reading libraries must not load on '+name);
        assert.ok(!requests.some(url => /\/dist\/css\/global(?:\.[a-f0-9]+)?\.css$/.test(new URL(url).pathname)), 'Split styles must not also request all-page global.css');
      }
      if (options === demo && ['home', 'chinese', 'category', 'tags'].includes(name)) {
        for (const width of [375, 390, 768]) {
          await page.setViewport({width, height:844});
          await finishLayout();
          const geometry = await page.$eval('#recent-posts > [data-post-url]', card => {
            const bounds = selector => card.querySelector(selector).getBoundingClientRect();
            const bar = document.querySelector('#category-bar').getBoundingClientRect();
            const box = card.getBoundingClientRect();
            const cover = bounds('img.post_bg');
            const title = bounds('.article-title');
            const meta = bounds('.article-meta-wrap');
            return {
              gutter:box.left, rightGutter:innerWidth - box.right,
              barOffset:Math.abs(bar.left - box.left) + Math.abs(bar.right - box.right),
              coverInset:Math.abs(cover.left - box.left) + Math.abs(cover.right - box.right),
              stacked:cover.bottom <= title.top && title.bottom <= meta.top && meta.bottom <= box.bottom,
            };
          });
          assert.ok(geometry.gutter >= 12 && Math.abs(geometry.gutter - geometry.rightGutter) <= 2
            && geometry.barOffset <= 2 && geometry.coverInset <= 3 && geometry.stacked,
            JSON.stringify({route, width, ...geometry}));
          if (width === 390) {
            await page.$eval('#category-bar', bar => bar.scrollIntoView({behavior:'instant', block:'start'}));
            await page.screenshot({path:path.join(screenshots, 'blog-' + name + '-post-cards.png')});
            await page.evaluate(() => window.scrollTo({top:0, behavior:'instant'}));
          }
        }
        await page.setViewport({width:1440, height:900});
      }
    }
    if (options === demo) {
      const thread = '/threads/11111111-2222-4333-8444-555555555555/';
      const timelineWithQuery = '/timeline/?type=article&page=2';
      await page.goto(origin + timelineWithQuery, {waitUntil: 'networkidle0'});
      await settled();
      assert.equal(page.url(), origin + timelineWithQuery);
      assert.ok(await page.$('.timeline-event[data-kind="thread"]'));
      assert.ok(await page.$('.timeline-event[data-kind="article"]'));
      await page.setJavaScriptEnabled(false);
      await page.goto(origin + '/timeline/', {waitUntil: 'load'});
      await Promise.all([
        page.waitForNavigation({waitUntil: 'load'}),
        page.click('.activity-toolbar a[href="/timeline/filter/article/"]'),
      ]);
      assert.equal(new URL(page.url()).pathname, '/timeline/filter/article/');
      assert.ok(await page.$('.timeline-event[data-kind="article"]'));
      assert.equal(await page.$('.timeline-event[data-kind="thread"]'), null);
      for (const kind of ['article', 'thread']) {
        const pathName = '/timeline/filter/' + kind + '/';
        if (kind === 'thread') await page.goto(origin + pathName, {waitUntil: 'load'});
        assert.equal(await page.$eval('.activity-toolbar a[aria-current="page"]', link => link.pathname), pathName);
        assert.equal(await page.$eval('.activity-feed', link => link.pathname), '/' + kind + 's.xml');
        await page.setViewport({width:320, height:844});
        await finishLayout();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        if (kind === 'article') {
          assert.ok(await page.$eval('.timeline-title', title => title.scrollWidth <= title.clientWidth &&
            title.clientWidth === title.closest('.timeline-content').clientWidth));
        }
        await page.screenshot({path:path.join(screenshots, 'blog-timeline-' + kind + '-mobile.png')});
        await page.setViewport({width:1440, height:900});
        await finishLayout();
        await page.screenshot({path:path.join(screenshots, 'blog-timeline-' + kind + '.png')});
      }
      await page.setJavaScriptEnabled(true);
      const commentRoutes = [['/threads/', false], [thread, true], ['/zh-CN/threads/', false], ['/zh-CN' + thread, false], ['/articles/welcome/', true], ['/timeline/', false], [thread, true]];
      const checkCommentJump = async (route, expected) => {
        assert.equal(await page.$$eval('#post-comment', nodes => nodes.length), Number(expected), route + ': comment area');
        assert.equal(await page.$$eval('#to_comment', nodes => nodes.length), Number(expected), route + ': jump matches area');
        if (expected) {
          assert.equal(await page.$eval('#to_comment', node => node.getAttribute('href')), '#post-comment');
          assert.notEqual(await page.$eval('#to_comment', node => getComputedStyle(node).display), 'none', route + ': available comments are not hidden');
        }
      };
      for (const route of ['/friends/', '/zh-CN/friends/']) {
        const html = await (await fetch(origin + route)).text();
        // A disabled comment service still renders an explanation, but cannot accept requests.
        const canRequestLink = html.includes('id="post-comment"') && html.includes('id="twikoo-wrap"');
        assert.equal(html.includes('class="banner-button" href="#post-comment"'), canRequestLink, route);
      }
      // Check emitted HTML before any scripts, then first loads and repeated ClientRouter swaps.
      for (const [route, expected] of commentRoutes) {
        const html = await (await fetch(origin + route)).text();
        assert.equal(html.includes('id="to_comment"'), expected, route + ': static HTML jump');
        await page.goto(origin + route, {waitUntil:'networkidle0'}); await settled();
        await checkCommentJump(route, expected);
        if (route.startsWith('/zh-CN/threads/')) {
          await page.setViewport({width: 390, height: 844});
          await finishLayout();
          const activityCss = await page.$eval('link[rel="stylesheet"][href^="/css/activity."]', link => new URL(link.href).pathname);
          assert.match(activityCss, /^\/css\/activity\.[a-f0-9]+\.css$/);
          const aligned = await page.$eval('.activity-heading', header => {
            const title = header.querySelector('h1').getBoundingClientRect();
            const back = header.querySelector('.activity-back')?.getBoundingClientRect();
            if (back) {
              return back.right <= title.left && title.left - back.right <= 16
                && Math.abs(back.top + back.height / 2 - title.top - title.height / 2) < 1;
            }
            const shortcuts = header.querySelector('.activity-shortcuts').getBoundingClientRect();
            const intro = header.querySelector('p').getBoundingClientRect();
            return title.right <= shortcuts.left && title.height <= shortcuts.height
              && intro.top >= Math.max(shortcuts.bottom, title.bottom);
          });
          assert.ok(aligned, route + ': mobile heading layout');
          const view = route === '/zh-CN/threads/' ? 'threads' : 'thread';
          await page.screenshot({path: path.join(screenshots, 'blog-' + view + '-zh-mobile.png')});
          await page.setViewport({width: 1440, height: 900});
        }
      }
      await page.evaluate(() => {window.__commentNavigationProbe = true;});
      for (const [route, expected] of commentRoutes) {
        await page.evaluate(route => window.pjax.loadUrl(route), route);
        await waitForPath(route); await settled();
        assert.equal(await page.evaluate(() => window.__commentNavigationProbe), true);
        await checkCommentJump(route, expected);
      }
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.screenshot({path:path.join(screenshots,'blog-comment-jump.png')});
      await page.setViewport({width:390, height:844});
      await page.goto(origin, {waitUntil:'networkidle0'}); await settled();
      await page.evaluate(async envId => {
        await window.getScript('/libs/twikoo/twikoo.all.min.js');
        await window.twikoo.getRecentComments({envId, pageSize:1});
        window.__commentNavigationProbe = true;
      }, twikooAPI);
      for (const selector of ['.home-thread', '.home-thread-meta']) {
        const target = await page.$eval(`${selector}[href="${thread}"]`, link => link.target);
        assert.equal(target, '_blank');
      }
      // Exercise the same-tab comment lifecycle independently of the new-tab links.
      for (const [index, route] of [thread, '/articles/welcome/', thread].entries()) {
        await page.evaluate(route => window.pjax.loadUrl(route), route);
        await waitForPath(route); await settled();
        assert.equal(await page.evaluate(() => window.__commentNavigationProbe), true);
        await page.evaluate(async envId => {
          const mount = document.createElement('div');
          mount.id = 'twikoo-wrap';
          document.getElementById('post-comment').append(mount);
          await window.twikoo.init({el:'#twikoo-wrap', envId});
        }, twikooAPI);
        const emoji = await page.waitForSelector('#twikoo .OwO-logo');
        const width = await emoji.evaluate(node => node.querySelector('svg').getBoundingClientRect().width);
        assert.ok(width > 0 && width <= 32, `${route}: emoji icon width is ${width}px`);
        assert.equal(await page.$eval('#twikoo .OwO-body', node => getComputedStyle(node).display), 'none');
        const aligned = await page.$eval('#twikoo .tk-submit', form => {
          const fields = form.querySelector('.tk-meta-input').getBoundingClientRect();
          const send = form.querySelector('.tk-send').getBoundingClientRect();
          return fields.width > 0 && send.width > 0 && send.height > 0
            && send.left >= fields.right
            && Math.abs(send.top - fields.top) < 1
            && Math.abs(send.bottom - fields.bottom) < 1;
        });
        assert.ok(aligned, `${route}: send button must align with the mobile comment fields`);
        await emoji.click();
        await page.waitForSelector('#twikoo .OwO-item', {visible:true});
        if (index === 0) await page.screenshot({path:path.join(screenshots,'blog-thread-comment-emoji-mobile.png')});
      }
      await page.setViewport({width:1440, height:900});
      await page.goto(origin, {waitUntil:'networkidle0'}); await settled();
      await page.evaluate(() => {window.__codeNavigationProbe = true; window.pjax.loadUrl('/code-check/');});
      await waitForPath('/code-check/');
      await settled();
      await page.waitForSelector('[data-code-copy]');
      assert.equal(await page.evaluate(() => window.__codeNavigationProbe), true);
      assert.ok(await page.$('.post-content code .token.keyword'), 'Code arrives highlighted');
      assert.equal(await page.$eval('code[data-lang="unknown-language"]', code => code.textContent.trim()), '<script>This remains text.</script>');
      const fold = await page.$('[data-code-fold]');
      if (fold) {await fold.click(); assert.equal(await fold.evaluate(button => button.getAttribute('aria-expanded')), 'false'); await fold.click();}
      await page.evaluate(() => {Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{writeText:async text => {window.__copiedCode = text;}}});});
      await (await page.$('[data-code-copy]')).click();
      await page.waitForFunction(() => window.__copiedCode?.includes('const greeting: string'));
      await page.screenshot({path:path.join(screenshots,'blog-code.png')});
      await page.evaluate(() => window.pjax.loadUrl('/'));
      await waitForPath('/'); await settled();
      await page.evaluate(() => window.pjax.loadUrl('/code-check/'));
      await waitForPath('/code-check/'); await settled();
      await page.waitForSelector('[data-code-copy]');
      assert.equal(await page.$$eval('.ws-code-toolbar', bars => bars.length), 2, 'Code tools reinitialize exactly once per block');
    }
    await page.goto(origin, { waitUntil: 'networkidle0' });
    await settled();
    await page.evaluate(() => { window.__navigationProbe = 'persistent'; });
    await page.evaluate(() => {
      document.addEventListener('astro:before-swap', event => {
        const style = event.newDocument.createElement('style');
        style.textContent = '::view-transition-old(root), ::view-transition-new(root) { animation-duration: 450ms !important; }';
        event.newDocument.head.append(style);
        window.__loadingTiming = {};
        event.viewTransition.updateCallbackDone.then(() => {
          window.__loadingTiming.afterSwap = !document.getElementById('loading-box')?.classList.contains('loaded');
        });
        event.viewTransition.finished.then(() => {
          window.__loadingTiming.atFinished = !document.getElementById('loading-box')?.classList.contains('loaded');
        });
      }, {once:true});
    });
    const navigation = options.navigation;
    await page.locator(`a[href="${navigation.path}"]`).click();
    await waitForPath(navigation.path);
    await settled();
    assert.equal(await page.evaluate(() => window.__navigationProbe), 'persistent', 'ClientRouter must preserve document');
    assert.deepEqual(await page.evaluate(() => window.__loadingTiming), {afterSwap:true, atFinished:true}, 'Loading stays visible through DOM replacement and the outgoing snapshot');
    await page.locator('details.nav-language-switch summary').click();
    await page.locator(`.nav-language-option[hreflang="${navigation.language}"]`).click();
    await waitForPath(navigation.translatedPath);
    await settled();
    assert.equal(await page.evaluate(() => window.__navigationProbe), 'persistent', 'Language switch must preserve document');
    for (const [name, width, height] of [['medium', 1165, 773], ['mobile', 390, 844]]) {
      await page.setViewport({ width, height });
      await page.goto(origin, { waitUntil: 'networkidle0' });
      await settled();
      await page.screenshot({ path: path.join(screenshots, `blog-${name}.png`) });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${name}: horizontal overflow`);
    }
    assert.deepEqual(failures, [], 'Local HTTP failures');
    assert.deepEqual(errors, [], 'Browser exceptions');
    const report = { pages: options.pages.length, clientRouter: 'passed', languageSwitch: 'passed', responsiveWidths: [1165, 390], errors, failures };
    await writeFile(path.join(screenshots, 'browser.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
    return report;
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let options = demo;
  if (process.argv[2]) {
    const config = path.resolve(process.argv[2]);
    options = JSON.parse(await readFile(config, 'utf8'));
    options.siteRoot = path.resolve(path.dirname(config), options.siteRoot);
  }
  await checkBrowser(options);
}
