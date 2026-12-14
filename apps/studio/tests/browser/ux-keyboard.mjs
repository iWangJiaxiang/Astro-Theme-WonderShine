import { expandQuickThread } from './dashboard-actions.mjs';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { revealField } from './controls.mjs';
import { uxViewports } from './ux-capture.mjs';

async function record(page, directory, rows, name, metrics) {
  const file = name + '.png';
  const context = await page.evaluate(() => ({
    url: location.href, role: 'owner', viewport: [innerWidth, innerHeight], lang: document.documentElement.lang,
    theme: document.documentElement.dataset.theme, forcedColors: matchMedia('(forced-colors: active)').matches,
  }));
  await page.screenshot({ path: join(directory, file) });
  rows.push({ name, file, ...context, ...metrics });
}

async function keyboardStart(page) {
  // Restart sequential navigation at the document start, even after testing another viewport.
  await page.evaluate(() => {
    const body = document.body;
    const prior = body.getAttribute('tabindex');
    body.tabIndex = -1;
    body.focus();
    if (prior === null) body.removeAttribute('tabindex');
    else body.setAttribute('tabindex', prior);
    scrollTo(0, 0);
  });
  await page.keyboard.press('Tab');
}

async function checkSkip(page, directory, rows, name) {
  await keyboardStart(page);
  const first = await page.evaluate(() => {
    const node = document.activeElement;
    const rect = node.getBoundingClientRect();
    return {
      firstControl: node.textContent?.trim(), className: node.className,
      skip: node.matches('.skip-link, a[href="#studio-main"]'),
      visible: rect.width > 0 && rect.height > 0 && rect.top >= 0 && rect.bottom <= innerHeight &&
        node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)),
    };
  });
  await record(page, directory, rows, name, first);
  if (!first.skip) return;
  const previousUrl = page.url();
  await page.keyboard.press('Enter');
  const landed = await page.evaluate(() => !!document.activeElement?.closest('.main-content'));
  await page.keyboard.press('Tab');
  Object.assign(rows.at(-1), {
    landed, nextInsideMain: await page.evaluate(() => !!document.activeElement?.closest('.main-content')),
    sameUrl: page.url() === previousUrl,
  });
}

async function checkWriting(page, directory, rows, name, selector) {
  await page.focus(selector);
  // Re-enter using a real Tab so :focus-visible is tested in keyboard modality.
  await page.keyboard.down('Shift');
  await page.keyboard.press('Tab');
  await page.keyboard.up('Shift');
  await page.keyboard.press('Tab');
  await page.$eval(selector, node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const metrics = await page.$eval(selector, node => {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const pixel = color => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      return [...context.getImageData(0, 0, 1, 1).data];
    };
    function blend(front, back, opacity = 1) {
      const alpha = front[3] / 255 * opacity;
      return back.map((channel, i) => i === 3 ? 255 : channel * (1 - alpha) + front[i] * alpha);
    }
    const parents = [];
    for (let element = node; element; element = element.parentElement) parents.unshift(element);
    const background = parents.reduce((back, element) => blend(pixel(getComputedStyle(element).backgroundColor), back), [255, 255, 255, 255]);
    const luminance = rgb => rgb.slice(0, 3).map(n => n / 255)
      .reduce((sum, n, i) => sum + [.2126, .7152, .0722][i] * (n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4), 0);
    function contrast(rgb) {
      const [min, max] = [luminance(rgb), luminance(background)].sort((a, b) => a - b);
      return (max + .05) / (min + .05);
    }
    const style = getComputedStyle(node), placeholder = getComputedStyle(node, '::placeholder');
    return {
      focused: node === document.activeElement, focusVisible: node.matches(':focus-visible'),
      placeholderShown: node.matches(':placeholder-shown'),
      background, placeholderColor: placeholder.color, placeholderOpacity: placeholder.opacity,
      placeholderContrast: contrast(blend(pixel(placeholder.color), background, Number(placeholder.opacity))),
      focusStyle: style.outlineStyle, focusColor: style.outlineColor, focusWidth: parseFloat(style.outlineWidth),
      focusContrast: contrast(blend(pixel(style.outlineColor), background)), shadow: style.boxShadow,
    };
  });
  await record(page, directory, rows, name, metrics);
}

async function checkColor(page, directory, rows, name) {
  const selector = '[name="extra.style.theme_light_skin"]';
  await revealField(page, selector);
  const previous = await page.$eval(selector, field => field.value);
  async function replace(value) {
    await page.focus(selector);
    await page.$eval(selector, field => field.select());
    await page.keyboard.press('Backspace');
    await page.keyboard.type(value);
    await page.$eval(selector, field => field.scrollIntoView({ block: 'center', behavior: 'instant' }));
  }
  const state = () => page.$eval(selector, async field => {
    // A focus/validation change may have started a transition in this commit.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await Promise.allSettled(field.getAnimations().filter(animation =>
      animation instanceof CSSTransition && Number.isFinite(animation.effect?.getComputedTiming().endTime)
    ).map(animation => animation.finished));
    const style = getComputedStyle(field);
    const colors = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    function rgba(color) {
      colors.clearRect(0, 0, 1, 1);
      colors.fillStyle = color;
      colors.fillRect(0, 0, 1, 1);
      return colors.getImageData(0, 0, 1, 1).data.join(',');
    }
    const danger = rgba(style.getPropertyValue('--studio-danger-text').trim());
    return {
      invalid: field.getAttribute('aria-invalid'),
      hint: field.closest('.field').querySelector('small.danger')?.textContent?.trim() || '',
      description: (field.getAttribute('aria-describedby') || '').split(/\s+/)
        .map(id => document.getElementById(id)?.textContent?.trim()).filter(Boolean).join(' '),
      danger, border: rgba(style.borderTopColor), borderStyle: style.borderTopStyle, borderWidth: parseFloat(style.borderTopWidth),
      focused: field === document.activeElement, shadow: style.boxShadow,
    };
  });
  try {
    await replace('blue');
    await page.waitForFunction(selector => document.querySelector(selector).closest('.field').querySelector('small.danger'), {}, selector);
    await record(page, directory, rows, name, await state());
    await page.keyboard.press('Tab');
    rows.at(-1).blurred = await state();
  } finally {
    await replace(previous);
  }
  await page.waitForFunction(selector => !document.querySelector(selector).closest('.field').querySelector('small.danger'), {}, selector);
  rows.at(-1).corrected = await state();
}

async function switchTheme(page, theme) {
  if (await page.evaluate(() => document.documentElement.dataset.theme) === theme) return;
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  const summary = '.sidebar .studio-preferences > summary';
  await page.waitForSelector(summary, { visible: true });
  const open = await page.$eval(summary, node => node.parentElement.open);
  if (!open) await page.click(summary);
  await page.click('.sidebar .theme-switch');
  await page.waitForFunction(theme => document.documentElement.dataset.theme === theme, {}, theme);
  if (!open) await page.click(summary);
}

export async function captureKeyboard(page, directory, scenario, phase) {
  assert.ok(['before', 'prototype', 'after'].includes(phase), 'Unknown UX phase: ' + phase);
  assert.ok(['dashboard', 'article-editor', 'new-article-editor', 'settings-theme'].includes(scenario), 'Unknown keyboard scenario: ' + scenario);
  const pageSize = page.viewport(), initialTheme = await page.evaluate(() => document.documentElement.dataset.theme);
  const baseFeatures = [{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }];
  const session = await page.createCDPSession();
  const rows = [], failures = [];
  const modes = scenario === 'settings-theme' ? ['light'] : ['light', 'dark', 'forced'];
  try {
    for (const mode of modes) {
      await switchTheme(page, mode === 'dark' ? 'dark' : 'light');
      await session.send('Emulation.setEmulatedMedia', {
        features: [...baseFeatures, { name: 'forced-colors', value: mode === 'forced' ? 'active' : 'none' }],
      });
      for (const { width, height } of uxViewports) {
        await page.setViewport({ width, height, deviceScaleFactor: 1 });
        await page.evaluate(async () => { await document.fonts.ready; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); });
        const name = 'keyboard-' + scenario + '-' + width;
        if (scenario === 'dashboard' && mode === 'light') {
          await checkSkip(page, directory, rows, name + '-skip');
          const { skip, visible, landed, nextInsideMain, sameUrl } = rows.at(-1);
          if (!skip || !visible || !landed || !nextInsideMain || !sameUrl) failures.push(name + ': skip navigation');
        }
        if (scenario === 'settings-theme') {
          await checkColor(page, directory, rows, name + '-invalid');
          const sample = rows.at(-1);
          const { invalid, hint, description, corrected, blurred } = sample;
          if (invalid !== 'true' || !hint || !description.includes(hint) || corrected.invalid === 'true' || corrected.description.includes(hint))
            failures.push(name + ': color validation');
          if (!sample.focused || sample.shadow === 'none' || blurred.focused ||
              [sample, blurred].some(state => state.border !== state.danger || state.borderStyle === 'none' || state.borderWidth < 1) ||
              corrected.border === corrected.danger) failures.push(name + ': visible invalid border and keyboard focus');
        } else {
          if (scenario === 'dashboard') await expandQuickThread(page);
          const selector = scenario === 'dashboard' ? '.thread-composer .markdown-source' : '.editor-page .markdown-source';
          await checkWriting(page, directory, rows, name + '-' + mode, selector);
          const metrics = rows.at(-1);
          if (!metrics.focused || !metrics.focusVisible || metrics.focusStyle === 'none' || metrics.focusWidth < 2 ||
              metrics.focusContrast < 3 || (mode === 'forced') !== metrics.forcedColors)
            failures.push(name + '-' + mode + ': writing focus');
          if (scenario === 'new-article-editor' && !metrics.placeholderShown)
            failures.push(name + '-' + mode + ': empty draft must display its placeholder');
          if (metrics.placeholderContrast < 4.5)
            failures.push(name + '-' + mode + ': placeholder contrast');
        }
      }
    }
  } finally {
    await session.send('Emulation.setEmulatedMedia', { features: baseFeatures });
    await session.detach();
    await switchTheme(page, initialTheme);
    await page.setViewport(pageSize);
    for (const { width } of uxViewports) {
      const samples = rows.filter(row => row.viewport[0] === width);
      const deviations = failures.filter(label => label.startsWith('keyboard-' + scenario + '-' + width));
      await writeFile(join(directory, 'keyboard-' + scenario + '-' + width + '.json'), JSON.stringify({ phase, commit: process.env.GITHUB_SHA, samples, deviations }, null, 2));
    }
  }
  if (phase !== 'before') assert.deepEqual(failures, [], 'Keyboard interaction regressions: ' + scenario);
  return rows;
}
