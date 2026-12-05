// Resolve the tag once so the theme and its exact Astro peer come from one release.
import { execFileSync } from 'node:child_process';
const npm = (args, stdio = 'pipe') => execFileSync(process.execPath, [process.env.npm_execpath, ...args], { stdio, encoding: 'utf8' });
const theme = '@wondershine/theme';
const release = JSON.parse(npm(['view', theme + '@latest', 'version', 'peerDependencies', '--json']));
npm(['install', '--save-exact', theme + '@' + release.version, 'astro@' + release.peerDependencies.astro], 'inherit');
