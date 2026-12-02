import test from 'node:test';
import assert from 'node:assert/strict';
import { debugLog, initializeDebugLog, setDebugEnabled, type DebugFile } from '../src/debug-log.js';
import { renewGitGrant } from '../platform/provider-auth.js';

test('refresh diagnostics exclude grant values and clearing waits for the last write', async () => {
  let output = '', hold: Promise<void> | undefined;
  const file: DebugFile = {
    exists: async () => !!output,
    append: async line => { await hold; output += line; },
    remove: async () => { output = ''; },
    read: async () => output,
  };
  await initializeDebugLog(file);
  await setDebugEnabled(true);
  const grant = { token: 'secret-old', refreshToken: 'secret-refresh', clientId: 'secret-client' };
  for (const code of ['invalid_grant', 'secret-unknown-error']) {
    await assert.rejects(renewGitGrant('cnb', grant, async () => Response.json({ error: code, error_description: 'secret-detail' }, { status: 400 }), new AbortController().signal));
  }
  let release!: () => void;
  hold = new Promise(resolve => { release = resolve; });
  debugLog('studio.api', { operation: 'workspace/check', status: 403 });
  const clear = setDebugEnabled(false);
  assert.match(output, /invalid_grant/);
  assert.match(output, /other_error/);
  assert.doesNotMatch(output, /secret/);
  release();
  await clear;
  debugLog('studio.start');
  await Promise.resolve();
  assert.equal(output, '');
});
