import { setTimeout as delay } from 'node:timers/promises';

// Verify the exact uploaded build without changing tester groups.
export async function checkTestFlight(metadata, get) {
  const { CFBundleIdentifier: bundle, CFBundleShortVersionString: version, CFBundleVersion: build } = metadata;
  const label = `TestFlight ${version} (${build})`;
  let appId;
  const deadline = Date.now() + 8 * 60_000;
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
        'filter[preReleaseVersion.platform]': 'IOS',
        'filter[preReleaseVersion.version]': version,
        'filter[version]': build,
        include: 'preReleaseVersion,buildBetaDetail',
      });
      related = result.included || [];
      buildRecord = result.data.find(item => item.attributes.version === build && related.some(rel =>
        rel.type === 'preReleaseVersions' && rel.id === item.relationships?.preReleaseVersion?.data?.id && rel.attributes.version === version));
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
        console.log(`${label}: Apple processing VALID; internal testing ${beta?.attributes.internalBuildState || 'unreported'}.`);
        return;
      }
    }
    await delay(30_000);
  }
  throw new Error(`${label}: Apple processing was not confirmed before timeout.`);
}
