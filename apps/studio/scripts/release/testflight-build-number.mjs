import { appendFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appStoreConnectClient } from './app-store-connect.mjs';
import { stableVersion } from './context.mjs';

export async function nextTestFlightBuildNumber(get, bundle, version, platform = 'IOS') {
  const apps = await get('apps', { 'filter[bundleId]': bundle, limit: '1' });
  const app = apps.data[0]?.id;
  if (!app) throw new Error('App Store Connect could not find the Studio app');

  let highest = 0;
  async function scan(resource, params, field) {
    let page = await get(resource, { ...params, limit: '200' });
    while (true) {
      for (const item of page.data) {
        const number = item.attributes[field];
        if (typeof number !== 'string' || !/^\d+(?:\.\d+){0,2}$/.test(number)) {
          const name = platform === 'MAC_OS' ? 'macOS' : 'iOS';
          throw new Error(`App Store Connect returned an invalid ${name} build number`);
        }
        // The next integer after a legacy build such as 299.1 is 300.
        highest = Math.max(highest, Number(number.split('.')[0]));
      }
      if (!page.links?.next) break;
      page = await get(page.links.next);
    }
  }

  // macOS build numbers must increase across marketing versions.
  const builds = {
    'filter[app]': app,
    'filter[preReleaseVersion.platform]': platform,
    'fields[builds]': 'version',
  };
  const uploads = {
    'filter[platform]': platform,
    'fields[buildUploads]': 'cfBundleVersion',
  };
  if (platform === 'IOS') {
    builds['filter[preReleaseVersion.version]'] = version;
    uploads['filter[cfBundleShortVersionString]'] = version;
  }
  await scan('builds', builds, 'version');
  // An accepted upload can be visible here before it appears in the builds list.
  await scan(`apps/${encodeURIComponent(app)}/buildUploads`, uploads, 'cfBundleVersion');
  if (highest >= 9999) throw new Error('TestFlight integer build numbers are exhausted');
  return String(highest + 1);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { identifier } = JSON.parse(readFileSync('apps/studio/src-tauri/tauri.conf.json', 'utf8'));
  const version = stableVersion(process.env.STUDIO_VERSION);
  const get = appStoreConnectClient({
    id: process.env.APPLE_API_KEY,
    issuer: process.env.APPLE_API_ISSUER,
    pem: Buffer.from(process.env.APPLE_API_KEY_BASE64, 'base64'),
  });
  const macStore = process.env.STUDIO_PLATFORM === 'macos';
  const platform = macStore ? 'MAC_OS' : 'IOS';
  const build = await nextTestFlightBuildNumber(get, identifier, version, platform);
  const variable = macStore ? 'STUDIO_MACOS_BUILD_NUMBER' : 'STUDIO_IOS_BUILD_NUMBER';
  appendFileSync(process.env.GITHUB_ENV, `${variable}=${build}\n`);
  console.log(`Selected ${platform} TestFlight build ${version} (${build}).`);
}
