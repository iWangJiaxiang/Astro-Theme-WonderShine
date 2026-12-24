import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

export function validateIOSSdk(value) {
  const match = /^iphoneos(\d+)(?:\.\d+)*$/.exec(value);
  if (!match || Number(match[1]) < 27) throw new Error(`Expected iPhoneOS SDK 27 or later, got ${value}.`);
  return value;
}

export function validateIOSExportCompliance(plist) {
  if (plist?.ITSAppUsesNonExemptEncryption !== false) {
    throw new Error('Signed IPA must declare ITSAppUsesNonExemptEncryption as boolean false.');
  }
}

export function validateIOSLocalizations(plist, hasResource) {
  if (plist.CFBundleDevelopmentRegion !== 'en') throw new Error('Expected English as the iOS fallback language.');
  for (const language of ['en', 'zh-Hans']) {
    if (!Array.isArray(plist.CFBundleLocalizations) || !plist.CFBundleLocalizations.includes(language)) {
      throw new Error(`Missing iOS app localization: ${language}`);
    }
    const resource = `${language}.lproj/InfoPlist.strings`;
    if (!hasResource(resource)) throw new Error(`Missing localized iOS permissions: ${resource}`);
  }
}

export function readAppMetadata(ipa) {
  const entries = execFileSync('unzip', ['-Z1', ipa], { encoding: 'utf8' }).split('\n');
  const plists = entries.filter(entry => /^Payload\/[^/]+\.app\/Info\.plist$/.test(entry));
  if (plists.length !== 1) throw new Error('Expected one main app Info.plist in the signed IPA');
  const plist = execFileSync('unzip', ['-p', ipa, plists[0]]);
  const metadata = JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', '-'], { input: plist, encoding: 'utf8' }));
  const app = dirname(plists[0]);
  validateIOSLocalizations(metadata, resource => entries.includes(`${app}/${resource}`));
  return metadata;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--toolchain') {
    const sdk = execFileSync('xcrun', ['--sdk', 'iphoneos', '--show-sdk-version'], { encoding: 'utf8' }).trim();
    console.log(`Selected device SDK: ${validateIOSSdk('iphoneos' + sdk)}`);
    process.exit(0);
  }
  const manifest = JSON.parse(readFileSync('temp/studio-artifacts/ios.json', 'utf8'));
  const artifact = manifest.files.find(file => /^[\w.-]+\.ipa$/.test(file.name));
  if (!artifact) throw new Error('Missing iOS IPA');
  const ipa = resolve('temp/studio-artifacts', artifact.name);
  const metadata = readAppMetadata(ipa);
  if (process.env.STUDIO_IOS_BUILD_NUMBER && (metadata.CFBundleShortVersionString !== process.env.STUDIO_VERSION ||
      metadata.CFBundleVersion !== process.env.STUDIO_IOS_BUILD_NUMBER)) {
    throw new Error('Signed IPA version or build number differs from the selected TestFlight build.');
  }
  validateIOSExportCompliance(metadata);
  console.log(`Verified signed IPA SDK: ${validateIOSSdk(metadata.DTSDKName)}`);
  console.log(`Verified signed IPA encryption declaration: false; build ${metadata.CFBundleVersion}`);
}
