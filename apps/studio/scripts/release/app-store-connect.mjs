import { sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const api = 'https://api.appstoreconnect.apple.com';
const json64 = data => Buffer.from(JSON.stringify(data)).toString('base64url');

export function testFlightArtifact() {
  if (process.env.STUDIO_PLATFORM === 'macos') {
    return { type: 'macos', platform: 'MAC_OS', file: resolve('temp/studio-macos/Studio.pkg') };
  }
  const manifest = JSON.parse(readFileSync('temp/studio-artifacts/ios.json', 'utf8'));
  const ipa = manifest.files.find(file => /^[\w.-]+\.ipa$/.test(file.name));
  if (!ipa) throw new Error('Missing iOS IPA');
  return { type: 'ios', platform: 'IOS', file: resolve('temp/studio-artifacts', ipa.name) };
}

export function appStoreConnectClient({ id, issuer, pem }) {
  return async function get(resource, params) {
    const url = params ? new URL('/v1/' + resource, api) : new URL(resource, api);
    if (url.origin !== api) throw new Error('Unexpected App Store Connect pagination URL');
    if (params) url.search = new URLSearchParams(params);
    const now = Math.floor(Date.now() / 1000);
    const header = json64({ alg: 'ES256', kid: id, typ: 'JWT' });
    const claims = json64({ iss: issuer, iat: now, exp: now + 180, aud: 'appstoreconnect-v1' });
    const payload = header + '.' + claims;
    const signature = sign('sha256', Buffer.from(payload), { key: pem, dsaEncoding: 'ieee-p1363' });
    const headers = { Authorization: `Bearer ${payload}.${signature.toString('base64url')}` };
    for (let attempt = 1; ; attempt++) {
      const response = await fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(15_000) });
      if (response.ok) return response.json();
      await response.body?.cancel();
      if (attempt >= 3 || ![500, 502, 503, 504].includes(response.status)) {
        throw new Error('App Store Connect status HTTP ' + response.status);
      }
      console.warn(`App Store Connect returned HTTP ${response.status}. Retrying read (${attempt + 1}/3).`);
      await delay(attempt * 1000);
    }
  };
}
