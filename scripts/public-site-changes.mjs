import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const siteFiles = new Set([
  'README.md', 'apps/public-sites.mjs', 'apps/public-sites.css', 'apps/Coastline.astro',
  '.github/workflows/site.yml',
  'package.json', 'package-lock.json',
]);
const releaseFiles = new Set([
  '.github/workflows/npm-publish.yml', '.github/workflows/studio.yml',
  'scripts/public-site-changes.mjs', 'tests/npm-release.test.mjs',
]);

function isSiteFile(path) {
  // Match the existing Theme, CLI, and Studio exclusions for Markdown docs.
  if (/^(apps\/studio|packages\/(theme|cli))\/.*\.md$/.test(path)) return true;
  return siteFiles.has(path) || /^(apps\/(docs|website|publishing)|docs|assets\/readme)\//.test(path) ||
    /^scripts\/[^/]*public-site[^/]*\.mjs$/.test(path);
}

function productManifest(manifest) {
  const scripts = { ...manifest.scripts };
  delete scripts['build:docs'];
  delete scripts['build:website'];
  return { ...manifest, scripts };
}

// Only strip the private workspace trees and their npm symlinks. Compare
// everything shared, including the dependency flags and integrity hashes.
function productLock(lock) {
  const packages = {};
  for (const [path, entry] of Object.entries(lock.packages)) {
    const siteLink = entry.link && (
      (path === 'node_modules/@wondershine/docs' && entry.resolved === 'apps/docs') ||
      (path === 'node_modules/@wondershine/website' && entry.resolved === 'apps/website')
    );
    if (siteLink || /^apps\/(docs|website)($|\/node_modules\/)/.test(path)) continue;
    packages[path] = entry;
  }
  return { ...lock, packages };
}

export function onlyPublicSiteChanges(paths, before, after) {
  // The guard and its two callers can land alongside the sites. Standalone
  // Studio workflow edits must continue to use Studio's own change checks.
  const updatingGuard = paths.includes('scripts/public-site-changes.mjs');
  if (!paths.every(path => isSiteFile(path) || (updatingGuard && releaseFiles.has(path)))) return false;
  if (!isDeepStrictEqual(productManifest(before.manifest), productManifest(after.manifest))) return false;
  if (isDeepStrictEqual(before.lock, after.lock)) return true;
  if (before.lock.lockfileVersion !== 3 || after.lock.lockfileVersion !== 3) return false;
  return isDeepStrictEqual(productLock(before.lock), productLock(after.lock));
}

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
}

function snapshot(revision) {
  return {
    manifest: JSON.parse(git('show', revision + ':package.json')),
    lock: JSON.parse(git('show', revision + ':package-lock.json')),
  };
}

function sitesOnlyBetween(before, after) {
  const paths = git('diff', '--name-only', '--no-renames', '-z', before, after).split('\0').filter(Boolean);
  return onlyPublicSiteChanges(paths, snapshot(before), snapshot(after));
}

function changeScope(event, sha) {
  if (event.pull_request) {
    // Check both the PR's own edits and what GitHub actually merged for CI.
    const { base, head } = event.pull_request;
    const ancestor = git('merge-base', base.sha, head.sha).trim();
    const onlySites = sitesOnlyBetween(ancestor, head.sha) && sitesOnlyBetween(base.sha, sha);
    return onlySites ? 'sites' : 'products';
  }

  const { before, forced } = event;
  if (event.deleted || /^0+$/.test(before)) return 'unknown';
  if (forced && spawnSync('git', ['cat-file', '-e', before + '^{commit}']).status !== 0) {
    console.log('::notice::Previous main commit is unavailable after the history rewrite. Skipping automatic canary.');
    return 'unknown';
  }
  return sitesOnlyBetween(before, sha) ? 'sites' : 'products';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const changes = changeScope(event, process.env.GITHUB_SHA);
  if (changes === 'sites') console.log('Only the public sites changed. Skipping product builds and releases.');
  appendFileSync(process.env.GITHUB_OUTPUT, `changes=${changes}\n`);
}
