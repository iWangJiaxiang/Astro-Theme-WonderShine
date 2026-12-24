// Tauri creates the XcodeGen spec at init. Link SDK libraries in the Xcode target
// that consumes the Rust static archive; Tauri filters the xcodebuild environment.
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('../src-tauri/gen/apple/project.yml', import.meta.url));
const spec = await readFile(project, 'utf8');
const lines = spec.split('\n');
// XcodeGen groups the .lproj directories into localized resources in the main bundle.
const assets = '      - path: Assets.xcassets';
const localizations = '      - path: ../../apple-localizations';
if (!lines.includes(assets)) throw new Error('Cannot locate the iOS app resources in the generated XcodeGen spec');
if (!lines.includes(localizations)) lines.splice(lines.indexOf(assets) + 1, 0, localizations);

const sdk = '      - sdk: Security.framework';
if (!lines.includes(sdk)) throw new Error('Cannot locate the iOS SDK dependencies in the generated XcodeGen spec');
const missing = ['libz.tbd', 'libiconv.tbd'].map(library => '      - sdk: ' + library)
  .filter(line => !lines.includes(line));
lines.splice(lines.indexOf(sdk) + 1, 0, ...missing);
const configured = lines.join('\n');
if (configured !== spec) await writeFile(project, configured);
execFileSync('xcodegen', ['generate', '--spec', project], { stdio: 'inherit' });
