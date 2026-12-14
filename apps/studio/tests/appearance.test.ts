import test from 'node:test';
import assert from 'node:assert/strict';
import { readAppearance, schemePath, accentForeground } from '../src/app/appearance';

test('Studio reads only explicit device preferences, without the cached blog scheme', () => {
  const storage = new Map([['studio-site-scheme', 'dark']]);
  const read = () => readAppearance({ getItem: key => storage.get(key) ?? null });
  assert.deepEqual(read(), {});
  storage.set('studio-appearance', JSON.stringify({
    [schemePath]: 'system', 'extra.style.theme_dark_skin': '#2288aa',
    'extra.style.theme_light_skin': 'invalid', 'extra.style.universe': true,
    'extra.style.font_family': 'Noto Sans SC',
  }));
  assert.deepEqual(read(), {
    [schemePath]: 'system', 'extra.style.theme_dark_skin': '#2288aa', 'extra.style.font_family': 'Noto Sans SC',
  });
});

test('solid controls select legible foregrounds on customized colors', () => {
  assert.equal(accentForeground('#222222'), '#fff');
  assert.equal(accentForeground('#eeeeee'), '#000');
});
