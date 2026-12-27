// Resolve the tag once so all the installed packages describe the same release.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

function npm(args, stdio = 'pipe') {
  return execFileSync(process.execPath, [process.env.npm_execpath, ...args], { stdio, encoding: 'utf8' });
}

const release = JSON.parse(npm(['view', '@wondershine/theme@latest', 'version', 'peerDependencies', 'exports', '--json']));
const targets = ['@wondershine/theme@' + release.version, 'astro@' + release.peerDependencies.astro];
const original = readFileSync('package.json', 'utf8');
const manifest = JSON.parse(original);
if (release.exports?.['./site']) {
  targets.push('@wondershine/cli@' + release.version);
} else {
  // A starter copied from main can be newer than the latest stable theme.
  if (manifest.dependencies?.['@wondershine/cli']) {
    delete manifest.dependencies['@wondershine/cli'];
    writeFileSync('package.json', JSON.stringify(manifest, null, 2) + '\n');
  }
  console.warn('This stable theme predates WonderShine CLI. Use npm run build until you upgrade.');
}
try {
  npm(['install', '--save-exact', ...targets], 'inherit');
} catch (error) {
  writeFileSync('package.json', original);
  throw error;
}
