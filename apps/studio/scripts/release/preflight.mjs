import { execFileSync } from 'node:child_process';
import { distributionVersion } from './context.mjs';
import { originalRelease } from './initial-100.mjs';

const { tag, prerelease } = distributionVersion(process.env.STUDIO_VERSION);
if (process.env.STUDIO_REPLACE_100 === 'true') {
  if (prerelease) throw new Error('A beta cannot replace a stable release.');
  originalRelease();
  console.log('Verified the original Studio 1.0.0 and main. Signed reinstall checks are required.');
  process.exit(0);
}
const api = path => {
  try { return JSON.parse(execFileSync('gh', ['api', `repos/${process.env.GITHUB_REPOSITORY}/${path}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })); }
  catch (error) { if (String(error.stderr).includes('HTTP 404')) return null; throw error; }
};
const tagRef = api(`git/ref/tags/${tag}`);
const commit = tagRef ? api(`commits/${tag}`) : null;
if (commit && commit.sha !== process.env.STUDIO_SOURCE) throw new Error('Release tag belongs to another source commit; choose a new version or run from that tag');
const release = api(`releases/tags/${tag}`);
if (release?.assets.some(asset => asset.name === 'studio-release.json')) throw new Error('This Studio release is already complete. Choose a new version.');
if (release && release.target_commitish !== 'main') throw new Error('Existing Studio Release must target main');
if (release && release.prerelease !== prerelease) throw new Error('Existing release channel does not match the Studio version.');
console.log('Release source and version are valid; each platform checks its own signing configuration.');
