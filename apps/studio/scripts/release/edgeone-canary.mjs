import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { checkCanarySource } from './context.mjs';

const { EDGEONE_API_TOKEN, EDGEONE_PROJECT, EDGEONE_PROJECT_ID, EDGEONE_ORIGIN } = process.env;
if (!EDGEONE_PROJECT || !EDGEONE_PROJECT_ID || !EDGEONE_ORIGIN) {
  throw new Error('Set EDGEONE_PROJECT, EDGEONE_PROJECT_ID and EDGEONE_ORIGIN in studio-canary.');
}
const address = EDGEONE_ORIGIN.trim();
const origin = new URL(address.includes('://') ? address : 'https://' + address);
if (origin.protocol !== 'https:' || origin.username || origin.password ||
    origin.pathname !== '/' || origin.search || origin.hash) {
  throw new Error('EDGEONE_ORIGIN must be a domain or HTTPS origin without credentials, path, query or fragment.');
}
if (process.argv.includes('--check-config')) {
  console.log('Canary deployment variables are valid.');
  process.exit(0);
}
if (!EDGEONE_API_TOKEN) throw new Error('Set EDGEONE_API_TOKEN in studio-canary.');
checkCanarySource(process.env.GITHUB_SHA);

const bundle = 'makers';
for (const file of ['index.html', 'edgeone.json', 'package.json', 'cloud-functions/api/[[default]].js']) {
  const entry = statSync(join(bundle, file));
  if (!entry.isFile() || !entry.size) throw new Error(`Invalid Makers artifact: ${file}`);
}

// Hash paths as well as contents so renaming a route invalidates the deployed version.
const hash = createHash('sha256');
for (const path of readdirSync(bundle, { recursive: true }).sort()) {
  const file = join(bundle, path);
  if (!statSync(file).isFile()) continue;
  const checksum = createHash('sha256').update(readFileSync(file)).digest('hex');
  hash.update(JSON.stringify([path, checksum]));
}
const digest = hash.digest('hex');
const marker = 'studio-canary.json';
writeFileSync(join(bundle, marker), JSON.stringify({ digest, commit: process.env.GITHUB_SHA }));

function runMakers(command, args) {
  const cli = join(process.env.RUNNER_TEMP, 'eo/node_modules/.bin/edgeone');
  const result = spawnSync(cli, [
    'makers', command, ...args, '--name', EDGEONE_PROJECT, '--token', EDGEONE_API_TOKEN, '--json',
  ], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  // The CLI can log signed URLs. Only report selected fields from the final JSON line.
  const lastLine = result.stdout?.trim().split('\n').at(-1);
  let report;
  try {
    report = JSON.parse(lastLine);
  } catch {
    throw new Error(`EdgeOne ${command} returned no JSON result (exit ${result.status}).`);
  }
  if (result.status !== 0 || report.status !== 'success') {
    const code = /^[A-Z_0-9]+$/.test(report.errorCode) ? report.errorCode : 'check the Makers deployment log';
    throw new Error(`EdgeOne ${command} failed: ${code}`);
  }
  if (report.projectId !== EDGEONE_PROJECT_ID) throw new Error('Check the Canary project ID and token workspace.');
  return report;
}

// Only diagnose a persistent authentication failure after the managed project
// has been linked and checked. Never pass CLI output or values to Actions logs.
function diagnoseRuntime() {
  const cli = join(process.env.RUNNER_TEMP, 'eo/node_modules/.bin/edgeone');
  const result = spawnSync(cli, [
    'makers', 'env', 'ls', '--environment', 'production', '--token', EDGEONE_API_TOKEN,
  ], { encoding: 'utf8', timeout: 30_000 });
  if (result.status !== 0) return;
  const names = new Set();
  for (const match of result.stdout.matchAll(/^(STUDIO_[A-Z_]+)=/gm)) names.add(match[1]);
  if (!names.size && !result.stdout.includes('No environment variables found')) return;

  const required = ['STUDIO_ORIGIN', 'STUDIO_STATE', 'STUDIO_SESSION_SECRET', 'STUDIO_GIT_URL'];
  if (!names.has('STUDIO_OIDC_ISSUER')) required.push('STUDIO_ADMIN_USER', 'STUDIO_ADMIN_PASSWORD_HASH');
  const missing = required.filter(key => !names.has(key));
  if (missing.length) console.error('Missing Makers Production settings: ' + missing.join(', '));
}

async function readLiveJson(path) {
  const url = new URL(path, origin);
  url.searchParams.set('check', Date.now());
  const response = await fetch(url, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (path === '/api/auth/config' && response.status === 503) {
    const message = await response.text();
    if (message.includes('管理中心部署配置不完整')) {
      throw new Error('HTTP 503: check STUDIO_STATE=blob, STUDIO_ORIGIN (HTTPS) and STUDIO_GIT_URL in Makers Production.');
    }
    if (message.includes('管理中心配置不可用')) {
      throw new Error('HTTP 503: check Studio session, authentication, Git and Blob configuration in Makers Production.');
    }
  }
  if (!response.ok) throw new Error(`${path} returned HTTP ${response.status}`);
  return response.json();
}

async function verifyLiveBuild() {
  const live = await readLiveJson(marker);
  if (live.digest !== digest) throw new Error('Canary artifact digest differs from the build.');
  const auth = await readLiveJson('/api/auth/config');
  if (auth.password !== true && !auth.oidc?.label) throw new Error('No Studio authentication method available.');
}

// Deploy by name can create a new project. Link and check the ID first.
runMakers('link', ['--mode', 'link_existing', '--skip-env-sync']);
if (process.env.GITHUB_EVENT_NAME === 'push') {
  try {
    await verifyLiveBuild();
    console.log('Canary already serves this bundle and the authentication API is healthy. Skipping upload.');
    process.exit(0);
  } catch {
    console.log('Could not confirm a matching healthy deployment. Uploading the verified bundle.');
  }
}

const deployment = runMakers('deploy', [bundle, '--env', 'production', '--skip-ai-gateway-sync']);
if (!deployment.deploymentId) throw new Error('Missing EdgeOne deployment ID.');
console.log(`EdgeOne deployment ${deployment.deploymentId} completed. Checking the Canary origin.`);
for (let attempt = 1; attempt <= 12; attempt++) {
  try {
    await verifyLiveBuild();
    break;
  } catch (error) {
    if (attempt === 12) {
      if (error.message.includes('503')) diagnoseRuntime();
      throw error;
    }
    await delay(5000);
  }
}
appendFileSync(process.env.GITHUB_STEP_SUMMARY,
  `[Studio Canary](${origin.origin}) · ${process.env.GITHUB_SHA} · EdgeOne ${deployment.deploymentId}\n`);
