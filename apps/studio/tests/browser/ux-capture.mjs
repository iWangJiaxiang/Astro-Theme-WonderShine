import assert from 'node:assert/strict';
import { join } from 'node:path';

export const uxViewports = [
  { width: 390, height: 844, screenshot: true },
  { width: 768, height: 1024, screenshot: true },
  { width: 1440, height: 900, screenshot: true },
];

export async function prepareCapture(page) {
  await page.emulateTimezone('Asia/Shanghai');
  // Follow the emulated system preference so the keyboard audit can switch schemes.
  await page.emulateMediaFeatures([
    { name: 'prefers-color-scheme', value: 'light' },
    { name: 'prefers-reduced-motion', value: 'reduce' },
  ]);
  await page.evaluateOnNewDocument(() => {
    // New draft defaults use the wall clock. Keep request timers and session expiry on real time.
    const sample = Date.parse('2026-12-01T04:00:00Z');
    window.Date = new Proxy(Date, {
      construct(target, args, receiver) {
        return Reflect.construct(target, args.length ? args : [sample], receiver);
      },
    });
  });
}

export async function openMobileMenu(page) {
  await page.setViewport({ width: 390, height: 844 });
  await page.waitForSelector('.mobile-tabbar:not([hidden])', { visible: true });
  // Keyboard checks can leave the page scrolled down with a collapsed dock.
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.locator('.mobile-tabbar:not([data-collapsed]) .mobile-menu').click();
  await page.waitForSelector('.more-page', { visible: true });
}

export async function captureEvidence(page, directory, name, width) {
  const stem = name + '-' + width;
  const file = stem + '.png';
  const full = stem + '-full.png';
  const metadata = await page.evaluate(() => {
    const doc = document.documentElement;
    const modal = [...document.querySelectorAll('dialog:modal')].at(-1);
    const focused = document.activeElement;
    const heading = (modal || document.querySelector('.main-content') || document).querySelector('h1,h2,h3');
    return {
      url: location.href, lang: doc.lang, theme: doc.dataset.theme, heading: heading?.textContent?.trim(),
      role: document.querySelector('.studio-shell') ? 'owner' : 'guest',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, dpr: devicePixelRatio,
      browser: navigator.userAgent, viewport: [innerWidth, innerHeight],
      documentHeight: doc.scrollHeight, font: getComputedStyle(document.body).fontFamily,
      modal: modal?.className || null, visibleTextLength: document.body.innerText.trim().length,
      focus: { tag:focused?.tagName, name:focused?.getAttribute('aria-label') || focused?.getAttribute('name') || (focused && !focused.matches('body,textarea,input') ? focused.textContent.trim().slice(0,70) : ''),
        className:focused?.className, visible:focused?.matches(':focus-visible'), outline:focused && getComputedStyle(focused).outline,
        outlineOffset:focused && getComputedStyle(focused).outlineOffset, rect:focused?.getBoundingClientRect().toJSON() },
      pointer: matchMedia('(pointer: coarse)').matches ? 'coarse' : 'fine', cssWidth: doc.scrollWidth, scrollY,
    };
  });
  assert.ok(metadata.visibleTextLength > 0, 'Refuse a blank capture for ' + stem);
  await page.screenshot({ path: join(directory, file) });
  // Visit lazy image fields before full-page exposure, as a reader scrolling the form would.
  await page.evaluate(async () => {
    const top = window.scrollY, left = window.scrollX;
    for (const img of document.querySelectorAll('img[loading="lazy"]')) {
      if (!img.getClientRects().length || !img.currentSrc || img.complete) continue;
      img.scrollIntoView({block:'center', behavior:'instant'});
      await img.decode().catch(() => {});
    }
    window.scrollTo({top, left, behavior:'instant'});
  });
  await page.screenshot({ path: join(directory, full), fullPage: true });

  // A full-document PNG cannot reveal overflow inside a modal or an independent main scrollport.
  // Keep each additional exposure at the actual viewport size and leave the layout untouched.
  const ports = await page.evaluateHandle(() => {
    const modal = [...document.querySelectorAll('dialog:modal')].at(-1);
    const candidates = modal ? [modal, ...modal.querySelectorAll('*')] :
      [...document.querySelectorAll('.studio-shell,.main-shell,.main-content,.studio-view')];
    return candidates.filter(node => node instanceof HTMLElement && node.clientHeight > 0 &&
      node.scrollHeight > node.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(node).overflowY) &&
      node.getBoundingClientRect().width > 0 && !node.matches('textarea,select,input'));
  });
  const exposures = [];
  const restore = [];
  try {
    const count = await ports.evaluate(nodes => nodes.length);
    for (let i = 0; i < count; i++) {
      const metrics = await ports.evaluate((nodes, i) => {
        const node = nodes[i];
        return { top: node.scrollTop, step: node.clientHeight, max: node.scrollHeight - node.clientHeight };
      }, i);
      restore.push(metrics.top);
      const offsets = new Set([0, metrics.max]);
      for (let y = metrics.step; y < metrics.max; y += metrics.step) offsets.add(y);
      for (const y of [...offsets].sort((a, b) => a - b)) {
        if (Math.abs(y - metrics.top) < 1) continue;
        const actual = await ports.evaluate(async (nodes, i, y) => {
          nodes[i].scrollTo({ top: y, behavior: 'instant' });
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          return nodes[i].scrollTop;
        }, i, y);
        const panelFile = stem + '-panel-' + i + '-' + y + '.png';
        await page.screenshot({ path: join(directory, panelFile) });
        exposures.push({ panel: i, y: actual, file: panelFile });
      }
      await ports.evaluate((nodes, i, top) => nodes[i].scrollTo({ top, behavior: 'instant' }), i, metrics.top);
    }
  } finally {
    await ports.evaluate((nodes, restore) => restore.forEach((top, i) => nodes[i].scrollTo({ top, behavior: 'instant' })), restore);
    await ports.dispose();
  }
  return { file, full, exposures, ...metadata };
}
