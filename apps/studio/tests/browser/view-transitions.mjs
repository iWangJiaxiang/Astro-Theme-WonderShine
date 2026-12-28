import { answerStudioPrompt } from './studio-prompts.mjs';
import { expandQuickThread } from './dashboard-actions.mjs';
import assert from 'node:assert/strict';

export async function checkViewTransitions({ page, click, fill, heading }) {
  // Keep the real WAAPI effects so even a slow CI runner can inspect short transitions.
  const probe = await page.evaluateHandle(() => {
    const surface = document.querySelector('.studio-view');
    const effects = [];
    surface.animate = function (...args) {
      const animation = Element.prototype.animate.apply(this, args);
      effects.push(animation.effect);
      return animation;
    };
    return {
      frames: () => effects.splice(0).map(effect => effect.getKeyframes()),
      dispose: () => { delete surface.animate; },
    };
  });
  const frames = () => probe.evaluate(record => record.frames());
  async function expectFade(message) {
    const animations = await frames();
    assert.ok(animations.some(keyframes =>
      Number(keyframes[0].opacity) >= 0.9 && Number(keyframes[0].opacity) < 1 && Number(keyframes.at(-1).opacity) === 1
    ), message);
    assert.ok(animations.flat().every(frame => !frame.transform), 'Page changes do not move the editor');
  }

  const dashboardTitle = await page.$eval('.home-grid .content-row strong', node => node.textContent);
  await expandQuickThread(page);
  await page.waitForSelector('.thread-composer .markdown-source');
  await fill('.thread-composer .markdown-source', 'Keep this unsaved dashboard draft.');
  await page.$eval('.home-grid .content-row', node => node.click());
  await answerStudioPrompt(page, false);
  await heading('今天，写点什么？');
  assert.equal(await page.$eval('.thread-composer .markdown-source', node => node.value), 'Keep this unsaved dashboard draft.');
  assert.deepEqual(await frames(), [], 'Cancelling navigation keeps the draft and starts no animation');
  await fill('.thread-composer .markdown-source', '');
  await page.$eval('.home-grid .content-row', node => node.click());
  await heading(dashboardTitle);
  await page.waitForSelector('.editor-page .markdown-source');
  await expectFade('Opening the editor fades in the document');

  await click('工作台');
  await heading('今天，写点什么？');
  assert.deepEqual(await frames(), [], 'Returning to a section keeps the page opaque');
  // The smoke page is desktop sized. The isolated touch flow exercises the dock.
  await page.click('.sidebar [data-view="media"]');
  await page.click('.sidebar [data-view="article"]');
  await heading('文章');
  assert.deepEqual(await frames(), [], 'Rapid section changes keep the page opaque');

  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  try {
    await click('工作台');
    await heading('今天，写点什么？');
    assert.deepEqual(await frames(), [], 'Reduced motion switches sections immediately');
    await page.waitForSelector('.home-grid .content-row');
    await page.$eval('.home-grid .content-row', node => node.click());
    await heading(dashboardTitle);
    assert.deepEqual(await frames(), [], 'Reduced motion also skips editor transitions');
    await click('工作台');
    await heading('今天，写点什么？');
  } finally {
    await page.emulateMediaFeatures([]);
    await probe.evaluate(record => record.dispose());
    await probe.dispose();
  }
}
