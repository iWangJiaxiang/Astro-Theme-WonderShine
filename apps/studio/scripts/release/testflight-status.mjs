import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readAppMetadata } from './verify-ios-sdk.mjs';
import { setTimeout as delay } from 'node:timers/promises';

import { appStoreConnectClient, testFlightArtifact } from './app-store-connect.mjs';

export function testFlightBuildStatus({ data, included = [] }, build, version, platform) {
  if (!data.length) return { status: 'waiting for build to appear (no results)' };
  const candidates = data.filter(item => item.attributes.version === build);
  if (!candidates.length) return { status: 'no matching build number' };
  let status = 'missing pre-release version relationship';
  for (const record of candidates) {
    const releaseId = record.relationships?.preReleaseVersion?.data?.id;
    if (!releaseId) continue;
    const release = included?.find(item => item.type === 'preReleaseVersions' && item.id === releaseId);
    if (!release) continue;
    if (release.attributes.version === version && (!release.attributes.platform || release.attributes.platform === platform)) {
      return { record, status: record.attributes.processingState ?? 'processing state unreported' };
    }
    status = 'pre-release version or platform mismatch';
  }
  return { status };
}

// Verify the exact uploaded build without changing tester groups.
export async function checkTestFlight(metadata, get, platform = 'IOS') {
  const { CFBundleIdentifier: bundle, CFBundleShortVersionString: version, CFBundleVersion: build } = metadata;
  const label = `TestFlight ${platform} ${version} (${build})`;
  let appId;
  // Upload acceptance and availability in the builds API are independent.
  // Leave time for setup and upload within the 35-minute release job.
  const started = Date.now();
  const deadline = started + 20 * 60_000;
  let lastStatus;
  while (Date.now() < deadline) {
    let buildRecord, related;
    try {
      if (!appId) {
        const apps = await get('apps', { 'filter[bundleId]': bundle, limit: '1' });
        appId = apps.data[0]?.id;
        if (!appId) throw new Error('App is not visible to the upload key');
      }
      const result = await get('builds', {
        'filter[app]': appId,
        'filter[preReleaseVersion.platform]': platform,
        'filter[preReleaseVersion.version]': version,
        'filter[version]': build,
        include: 'preReleaseVersion,buildBetaDetail',
      });
      related = result.included || [];
      const { record, status } = testFlightBuildStatus(result, build, version, platform);
      buildRecord = record;
      if (status !== lastStatus) {
        lastStatus = status;
        console.log(`${label}: ${status} after ${Math.round((Date.now() - started) / 1000)}s.`);
      }
    } catch (error) {
      if (/HTTP 40[13]|not visible/.test(error.message)) throw new Error(`${label}: cannot verify Apple processing with this key.`);
      const status = /HTTP \d{3}/.exec(error.message)?.[0] || 'connection unavailable';
      console.log(`${label}: waiting for App Store Connect status (${status}).`);
    }
    if (buildRecord) {
      const state = buildRecord.attributes.processingState;
      if (state === 'FAILED' || state === 'INVALID') throw new Error(`${label}: Apple processing ${state}.`);
      if (state === 'VALID') {
        const beta = related.find(rel => rel.type === 'buildBetaDetails' && rel.id === buildRecord.relationships?.buildBetaDetail?.data?.id);
        const testing = beta?.attributes.internalBuildState || 'unreported';
        if (testing === 'MISSING_EXPORT_COMPLIANCE') {
          throw new Error(`${label}: MISSING_EXPORT_COMPLIANCE blocks internal testing. Check the packaged Info.plist and App Store Connect.`);
        }
        console.log(`${label}: Apple processing VALID; internal testing ${testing}.`);
        return;
      }
    }
    await delay(Math.min(30_000, Math.max(0, deadline - Date.now())));
  }
  throw new Error(`${label}: Apple processing was not confirmed before timeout. Last status: ${lastStatus ?? 'unavailable'}.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const artifact = testFlightArtifact();
  const metadata = artifact.platform === 'MAC_OS'
    ? JSON.parse(await readFile('temp/studio-macos/metadata.json', 'utf8'))
    : readAppMetadata(artifact.file);
  await checkTestFlight(metadata, appStoreConnectClient({
    id: process.env.APPLE_API_KEY, issuer: process.env.APPLE_API_ISSUER,
    pem: Buffer.from(process.env.APPLE_API_KEY_BASE64, 'base64'),
  }), artifact.platform);
}
