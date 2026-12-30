import { answerStudioPrompt } from './studio-prompts.mjs';
import { expandQuickThread } from './dashboard-actions.mjs';
import assert from 'node:assert/strict';
async function waitForMobileNavigation(page) {
  await page.waitForFunction(() => document.querySelector('.sidebar')?.hidden &&
    !document.querySelector('.mobile-tabbar')?.hidden &&
    !document.querySelector('.main-shell')?.inert);
}

async function openMore(page) {
  await page.waitForSelector('.mobile-menu[aria-current="page"]');
  await page.waitForSelector('.more-page h1', { visible: true });
}

export async function openMobileMenu(page, width = 390, height = 844) {
  // A focused editor replaces the dock with writing tools on small screens.
  await page.evaluate(() => document.querySelector('.markdown-source:focus')?.blur());
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  await waitForMobileNavigation(page);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForSelector('.mobile-tabbar:not([data-collapsed]) .mobile-menu', { visible: true });
  await page.focus('.mobile-menu');
  await page.keyboard.press('Enter');
  await openMore(page);
}

async function assertFocusedControl(page, selector) {
  const state = await page.$eval(selector, node => {
    const rect = node.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return {
      focused: document.activeElement === node,
      interactive: !node.closest('[inert]'),
      visible: rect.width > 0 && rect.height > 0 && rect.left >= 0 && rect.top >= 0 &&
        rect.right <= innerWidth && rect.bottom <= innerHeight,
      unobscured: node.contains(hit),
      activeElement: { tag:document.activeElement?.tagName, target:document.activeElement === node },
      hitElement: hit ? { tag:hit.tagName, target:node.contains(hit) } : null,
      rect: rect.toJSON(),
      viewport: { width: innerWidth, height: innerHeight },
    };
  });
  assert.equal(state.focused && state.interactive && state.visible && state.unobscured,
    true, `${selector} must own focus and be visible and unobscured: ${JSON.stringify(state)}`);
}

async function waitForDesktopNavigation(page) {
  await page.waitForFunction(() => {
    const sidebar = document.querySelector('.sidebar');
    return sidebar && !sidebar.hidden &&
      sidebar.getBoundingClientRect().left >= 0 &&
      sidebar.getBoundingClientRect().right <= document.querySelector('.main-shell').getBoundingClientRect().left + 1 &&
      !document.querySelector('.main-shell')?.inert;
  });
  // Include queued focus migration after the breakpoint hides a navigation surface.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function checkBreakpointFocus(page) {
  const current = '.sidebar nav button[aria-current="page"]';
  const content = '.main-content [data-open-library]';
  for (const [desktop, mobile] of [[761, 760], [1440, 390]]) {
    const resize = width => page.setViewport({ width, height: 1000, deviceScaleFactor: 1 });
    await resize(desktop);
    await waitForDesktopNavigation(page);
    await page.focus(current);
    await resize(mobile);
    await waitForMobileNavigation(page);
    await page.waitForFunction(() => document.activeElement?.matches('.mobile-menu'));
    await assertFocusedControl(page, '.mobile-menu');

    await resize(desktop);
    await waitForDesktopNavigation(page);
    await assertFocusedControl(page, current);

    // Ordinary content focus must survive both directions without being stolen.
    await page.focus(content);
    await resize(mobile);
    await waitForMobileNavigation(page);
    await assertFocusedControl(page, content);
    await resize(desktop);
    await waitForDesktopNavigation(page);
    await assertFocusedControl(page, content);
  }
}

async function checkWorkspaceLayout(page, screenshots) {
  const sizes = [[320, 568], [390, 844], [768, 1024], [844, 390], [1024, 768], [1440, 900], [1920, 1080]];
  await page.select('.language-switcher select', 'en');
  try {
    for (const [width, height] of sizes) {
      await page.setViewport({ width, height });
      if (width <= 760) await waitForMobileNavigation(page);
      else await waitForDesktopNavigation(page);
      const layout = await page.evaluate(() => {
        const rect = selector => document.querySelector(selector).getBoundingClientRect();
        const topbar = rect('.topbar');
        const card = rect('.stat-card');
        const modesVisible = !!document.querySelector('.composer-mode-tabs')?.getClientRects().length;
        const bar = rect('.mobile-tabbar');
        const quickThread = document.querySelector('[data-quick-thread][aria-expanded="false"]:enabled');
        const action = quickThread?.getBoundingClientRect();
        const overflow = [...document.querySelectorAll('.topbar :is(button, select, a), .composer-tools :is(button, select)')]
          .filter(node => node.getClientRects().length)
          .some(node => node.getBoundingClientRect().right > innerWidth + 1 || node.getBoundingClientRect().left < 0);
        return {
          overflow: overflow || document.documentElement.scrollWidth > innerWidth + 1,
          docked: Math.abs(bar.bottom - innerHeight) < 1 && bar.width === innerWidth,
          barHeight: bar.height,
          headerHeight: topbar.height,
          primaryAboveNavigation: Boolean(action && action.height > 0 && action.top >= 0 && action.bottom <= bar.top),
          modesVisible,
          cardWidth: card.width,
        };
      });
      assert.equal(layout.overflow, false, `Workspace controls overflow at ${width}x${height}`);
      assert.ok(layout.cardWidth >= (width <= 760 ? 60 : 120), `Dashboard cards squeezed at ${width}x${height}`);
      assert.ok(layout.headerHeight <= 76, `Header wraps at ${width}x${height}`);
      if (width <= 760) assert.ok(layout.docked && layout.barHeight >= 48, 'Phone navigation is anchored and touch sized');
      else assert.equal(layout.barHeight, 0, 'Desktop uses the sidebar');
      if (width === 320) assert.ok(layout.primaryAboveNavigation, 'Small phones show the composer action above navigation on launch');
      assert.equal(layout.modesVisible, false, 'Writing starts without technical mode controls');
      await page.screenshot({ path: `${screenshots}/workspace-${width}x${height}-en.png` });
    }
  } finally {
    await page.select('.language-switcher select', 'zh-CN');
  }
}

async function checkTouchNavigation(page, screenshots) {
  // Isolate the unsaved draft and keep touch emulation off the desktop page.
  const context = await page.browser().createBrowserContext();
  try {
    await context.setCookie(...await page.browserContext().cookies());
    const phone = await context.newPage();
    const origin = new URL(page.url()).origin;
    await phone.setRequestInterception(true);
    phone.on('request', request => request.url().startsWith(origin + '/') || request.url().startsWith('data:') ? request.continue() : request.abort());
    await phone.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await phone.goto(page.url());
    await waitForMobileNavigation(phone);
    const tab = id => `.mobile-tabbar [data-destination="${id}"]`;
    const active = id => phone.waitForSelector(tab(id) + '[aria-current="page"]');
    async function expandDock(currentTab) {
      await phone.tap('.mobile-menu');
      await phone.waitForSelector('.mobile-tabbar:not([data-collapsed])');
      await active(currentTab);
      await phone.waitForFunction(() => !document.querySelector('[data-slot="dock-bar"]').getAnimations().length);
    }

    await active('home');
    const source = '.thread-composer .markdown-source';
    await phone.waitForSelector('[data-quick-thread][aria-expanded=false]:enabled', { visible: true });
    await phone.tap('[data-open-creation]');
    const sheet = '[role=dialog]';
    await phone.waitForSelector(sheet, { visible: true });
    await phone.tap(sheet + ' [data-create=article]');
    const systemBack = () => phone.evaluate(() => window.dispatchEvent(new Event('studio:back', { cancelable: true })));
    await phone.waitForSelector('.article-editor .title-field textarea', { visible: true });
    await active('article');
    assert.equal(await systemBack(), false, 'Back returns from the empty editor to the dashboard');
    await active('home');
    await phone.tap('[data-new-article]');
    await phone.waitForSelector('.article-editor .title-field textarea', { visible: true });
    await active('article');
    assert.equal(await systemBack(), false);
    await active('home');
    await expandQuickThread(phone);
    await phone.waitForSelector(source);
    await phone.type(source, 'Keep this draft');
    await phone.$eval(source, field => field.setSelectionRange(5, 9));
    await phone.tap('[data-format=bold]');
    assert.deepEqual(await phone.$eval(source, field =>
      [field.value, field.selectionStart, field.selectionEnd, field === document.activeElement]),
      ['Keep **this** draft', 7, 11, true]);
    await phone.tap('[data-dismiss-keyboard]');
    await phone.waitForSelector('[data-format=bold]', { hidden: true });
    await phone.tap(tab('home'));
    assert.equal(await phone.$eval(source, node => node.value), 'Keep **this** draft');
    await phone.tap(tab('media'));
    await answerStudioPrompt(phone, false);
    await active('home');
    assert.equal(await phone.$eval(source, node => node.value), 'Keep **this** draft');
    await phone.tap(tab('article'));
    await answerStudioPrompt(phone, true);
    await active('article');
    await phone.tap(tab('home'));
    await phone.waitForSelector('.composer-recovery');
    await phone.screenshot({ path: `${screenshots}/phone-draft-recovery.png` });
    await phone.tap(tab('article'));
    await active('article');
    const swipe = async (from, to, y) => {
      const touch = await phone.touchscreen.touchStart(from, y);
      await touch.move(Math.round((from + to) / 2), y);
      await touch.move(to, y);
      await touch.end();
    };
    const tabY = await phone.$eval(tab('article'), node => node.getBoundingClientRect().top + 20);
    await swipe(220, 100, tabY);
    await active('thread');
    assert.equal(await phone.$('.topbar .page-back'), null, 'Switching primary tabs keeps the left header slot empty');
    await swipe(8, 135, 200);
    await active('article');
    const row = '.content-library .content-row[data-path^="content/articles/"]';
    await phone.waitForSelector(row);
    await phone.tap(row);
    const body = '.editor-page .markdown-source';
    await phone.waitForSelector(body);
    await phone.type(body, 'Keep this article edit');
    await phone.$eval(body, node => node.blur());
    const draft = await phone.$eval(body, node => node.value);
    await swipe(8, 135, 200);
    await phone.waitForSelector('dialog[open] .continue-editing', {visible: true});
    await phone.tap('dialog[open] .continue-editing');
    assert.equal(await phone.$eval(body, node => node.value), draft);
    await swipe(8, 135, 200);
    await phone.waitForSelector('dialog[open] button.danger', {visible: true});
    await phone.tap('dialog[open] button.danger');
    await phone.waitForSelector(row);
    await phone.tap('.mobile-menu');
    await openMore(phone);
    await swipe(8, 135, 200);
    await active('article');
    const visibleFrames = await phone.evaluateHandle(() => {
      const content = document.querySelector('.studio-view');
      let minimumOpacity = 1;
      let frame;
      function sample() {
        minimumOpacity = Math.min(minimumOpacity, Number(getComputedStyle(content).opacity));
        frame = requestAnimationFrame(sample);
      }
      sample();
      return () => {
        cancelAnimationFrame(frame);
        return minimumOpacity;
      };
    });
    await phone.tap(tab('media'));
    await active('media');
    // Navigation restores focus and scroll after the asynchronous gallery loads.
    await phone.waitForSelector('.media-library h1:focus');
    await phone.waitForSelector('.media-browser[aria-busy=false] .media-card');
    const minimumOpacity = await visibleFrames.evaluate(async stop => {
      await new Promise(requestAnimationFrame);
      return stop();
    });
    await visibleFrames.dispose();
    assert.equal(minimumOpacity, 1, 'The main content stays opaque during a touch navigation');
    await phone.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    assert.ok(await phone.evaluate(() => document.querySelector('.studio-footer').getBoundingClientRect().bottom <=
      document.querySelector('.mobile-tabbar').getBoundingClientRect().top + 1), 'The final page content clears the bar');
    // Restore the tabs before tapping Media to return to the top of a long gallery.
    if (await phone.evaluate(() => scrollY >= 32)) {
      await phone.waitForSelector('.mobile-tabbar[data-collapsed]');
      await expandDock('media');
    }
    await phone.tap(tab('media'));
    await phone.waitForFunction(() => scrollY === 0);
    await phone.tap('.mobile-menu');
    await openMore(phone);
    await phone.tap('.more-page nav:first-of-type button:first-child');
    await phone.waitForSelector('.more-page', { hidden: true });
    assert.equal(await phone.$eval('.mobile-menu', node => node.getAttribute('aria-current')), 'true');
    await phone.tap(tab('article'));
    await phone.tap('.mobile-menu');
    await openMore(phone);
    await phone.locator('.more-page [data-view=appearance]').click();
    await phone.locator('.studio-settings .choice-tile:has(input[value=dark])').click();
    await phone.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    await phone.screenshot({ path: `${screenshots}/phone-navigation-dark.png` });
    await phone.setViewport({ width: 844, height: 390, isMobile: true, hasTouch: true, isLandscape: true });
    await waitForMobileNavigation(phone);
    // Reaching the theme switch can scroll the More page far enough to collapse the dock.
    if (await phone.$('.mobile-tabbar[data-collapsed]')) await expandDock('more');
    await phone.tap(tab('media'));
    await active('media');
    await phone.tap('.topbar .search-trigger');
    assert.equal(await phone.$eval('.mobile-tabbar', node => getComputedStyle(node).visibility), 'hidden');
    await phone.$eval('.topbar .search-box input', node => node.blur());
    await phone.tap(tab('article'));
    await active('article');
    await phone.screenshot({ path: `${screenshots}/phone-navigation-landscape.png` });
    await phone.tap('.mobile-menu');
    await openMore(phone);
    await phone.locator('.more-page [data-view=appearance]').click();
    await phone.locator('.studio-settings .choice-tile:has(input[value=light])').click();
    await phone.select('.studio-settings .language-switcher select', 'zh-CN');
    await phone.tap('.topbar .page-back');
    await phone.waitForSelector('.more-page [data-view=appearance]:focus');
    await phone.locator('.more-page [data-submenu="站点管理"]').click();
    await phone.waitForSelector('.more-page nav[aria-label="站点设置"] [data-view=site]:focus');
    await phone.locator('.more-page [data-view=site]').click();
    await phone.waitForSelector('.settings-card input');
    // The destination restores focus and scroll together after settings load.
    await phone.waitForSelector('.settings-page h1:focus');
    for (const [width, height] of [[390, 844], [768, 900], [1180, 768]]) {
      await phone.setViewport({ width, height, isMobile: true, hasTouch: true, isLandscape: width > height });
      if (width <= 1024) await waitForMobileNavigation(phone);
      else await waitForDesktopNavigation(phone);
      await phone.evaluate(() => scrollTo(0, 240));
      await phone.waitForFunction(() => scrollY > 24);
      const pinned = await phone.evaluate(() => {
        const header = document.querySelector('.topbar').getBoundingClientRect();
        const save = document.querySelector('.topbar .save-button-toggle').getBoundingClientRect();
        const bar = document.querySelector('.mobile-tabbar').getBoundingClientRect();
        return {
          top: header.top, height: header.height,
          canTap: !!document.elementFromPoint(save.x + save.width / 2, save.y + save.height / 2)?.closest('.topbar .save-button-toggle'),
          actionsTop: save.top, actionsBottom: save.bottom,
          bottom: bar.height ? bar.bottom : null,
        };
      });
      assert.ok(Math.abs(pinned.top) <= 1 && pinned.canTap, `Scrolled header at ${width} stays visible and touchable`);
      assert.ok(pinned.actionsTop >= pinned.top && pinned.actionsBottom <= pinned.top + pinned.height, `Settings actions stay inside the header at ${width}`);
      assert.equal(pinned.bottom, width <= 1024 ? height : null);
      await phone.screenshot({ path: `${screenshots}/scrolled-settings-${width}.png` });
    }
  } finally {
    await context.close();
  }
}

export async function checkNavigationAccessibility({ page, screenshots }) {
  for (const [width, height] of [[320, 568], [320, 844], [390, 844], [760, 844]]) {
    const imageSize = height === 844 ? String(width) : `${width}x${height}`;
    await openMobileMenu(page, width, height);
    await page.waitForFunction(() => document.activeElement?.matches('.more-page h1'));
    await assertFocusedControl(page, '.more-page h1');
    assert.equal(await page.$('dialog[open], .sidebar-backdrop'), null);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `No horizontal overflow at ${width}`);
    await page.keyboard.press('Tab');
    await assertFocusedControl(page, '.more-page nav button:first-child');
    await page.screenshot({ path: `${screenshots}/navigation-more-${imageSize}.png`, fullPage: true });
    await page.click('.mobile-tabbar [data-destination="home"]');
    await page.waitForSelector('.more-page', { hidden: true });
    // Let the dashboard restore focus before the next viewport focuses More.
    await page.waitForSelector('.main-content h1:focus');
  }
  await page.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 1 });
  await waitForDesktopNavigation(page);
  await page.click('.sidebar-toggle[aria-expanded=true]');
  await page.waitForSelector('.sidebar[hidden]');
  assert.equal(await page.$eval('.main-shell', node => node.getBoundingClientRect().left), 0);
  await page.click('.sidebar-toggle[aria-expanded=false]');
  await waitForDesktopNavigation(page);
  await checkTouchNavigation(page, screenshots);
  await checkWorkspaceLayout(page, screenshots);
  await checkBreakpointFocus(page);
  await page.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 1 });
  await waitForDesktopNavigation(page);
  assert.equal(await page.$eval('.sidebar button[aria-current="page"]', node => node.textContent.trim()), '工作台');
  // A mouse click suppresses outlines until the next keyboard navigation action.
  await page.click('.sidebar [data-view="appearance"]');
  const section = id => `.studio-settings .section-nav [data-section="${id}"]`;
  await page.waitForSelector(section('advanced'), { visible: true });
  for (const [from, key, to] of [['advanced', 'Home', 'interface'], ['interface', 'End', 'advanced']]) {
    await page.click(section(from));
    await page.keyboard.press(key);
    await assertFocusedControl(page, section(to));
    assert.ok(await page.$eval(section(to), node =>
      node.getAttribute('aria-current') === 'true' && getComputedStyle(node).outlineStyle !== 'none'),
    `${key} must expose focus on the newly selected section`);
  }
  await page.click('.sidebar [data-view="home"]');
  await page.waitForSelector('.home-grid');
  console.log('PASS: More page navigation, keyboard focus and breakpoint focus migration.');
}
