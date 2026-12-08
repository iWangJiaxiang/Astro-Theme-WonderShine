import test from 'node:test';
import assert from 'node:assert/strict';
import { debugBusy, debugLog, initializeDebugLog, readDebugLog, setDebugEnabled, type DebugFile } from '../src/debug-log.js';
import { completeDeviceLogin, renewGitGrant } from '../platform/provider-auth.js';

test('refresh diagnostics exclude grant values and clearing waits for the last write', async () => {
  let output = '', hold: Promise<void> | undefined;
  const file: DebugFile = {
    exists: async () => !!output,
    append: async line => { await hold; output += line; },
    remove: async () => { output = ''; },
    read: async () => output,
  };
  let loadFile!: (adapter: DebugFile) => void;
  const loading = initializeDebugLog(new Promise(resolve => { loadFile = resolve; }));
  assert.equal(debugBusy.value, true);
  await setDebugEnabled(true);
  assert.equal(output, '');
  loadFile(file);
  await loading;
  assert.equal(debugBusy.value, false);
  await setDebugEnabled(true);
  const device = { deviceCode: 'secret-device', userCode: 'secret-code', verificationUrl: 'https://cnb.cool', interval: 1, expiresAt: Date.now() + 60000 };
  for (const refreshToken of [undefined, 'secret-issued']) {
    const issued = await completeDeviceLogin('cnb', 'secret-client', device, async () =>
      Response.json({ access_token: 'secret-access', token_type: 'Bearer', expires_in: 3600, refresh_token: refreshToken }), new AbortController().signal, async () => {});
    if (!refreshToken) {
      let requests = 0;
      await assert.rejects(renewGitGrant('cnb', issued, async () => { requests++; throw Error('unexpected request'); }, new AbortController().signal), /重新登录/);
      assert.equal(requests, 0);
    }
  }
  const records = (await readDebugLog()).trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(records.filter(row => row.event === 'oauth.grant').map(row => [row.operation, row.reason, row.hasRefreshToken]), [
    ['device_login', 'refresh_token_absent', false], ['device_login', 'refresh_token_received', true],
  ]);
  assert.ok(records.some(row => row.operation === 'skipped' && row.reason === 'missing_refresh_token'));
  assert.ok(!records.some(row => row.operation === 'request'));
  const grant = { token: 'secret-old', refreshToken: 'secret-refresh', clientId: 'secret-client' };
  for (const code of ['invalid_grant', 'secret-unknown-error']) {
    await assert.rejects(renewGitGrant('cnb', grant, async () => Response.json({ error: code, error_description: 'secret-detail' }, { status: 400 }), new AbortController().signal));
  }
  const logged = await readDebugLog();
  assert.match(logged, /invalid_grant/);
  assert.match(logged, /other_error/);
  assert.doesNotMatch(logged, /secret/);
  let release!: () => void;
  hold = new Promise(resolve => { release = resolve; });
  debugLog('studio.api', { operation: 'workspace/check', status: 403 });
  const clear = setDebugEnabled(false);
  release();
  await clear;
  debugLog('studio.start');
  await Promise.resolve();
  assert.equal(output, '');
});
