import test from 'node:test';
import assert from 'node:assert/strict';
import { appPlatform } from '../platform/app-platform';

test('classifies desktop and mobile WebViews, including desktop-mode iPadOS', () => {
  for (const [userAgent, platform, maxTouchPoints, expected] of [
    ['Windows NT', 'Win32', 10, 'desktop'],
    ['X11; Linux', 'Linux x86_64', 0, 'desktop'],
    ['Macintosh', 'MacIntel', 0, 'desktop'],
    ['Android', 'Linux armv8l', 5, 'android'],
    ['iPhone', 'iPhone', 5, 'ios'],
    ['iPad', 'iPad', 5, 'ios'],
    ['Macintosh', 'MacIntel', 5, 'ios'],
  ] as const) {
    assert.equal(appPlatform({ userAgent, platform, maxTouchPoints }), expected);
  }
});
