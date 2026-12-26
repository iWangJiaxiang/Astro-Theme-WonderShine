import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { runMakers } from './edgeone-cli.mjs';
import { checkCanarySource } from './context.mjs';

const { EDGEONE_API_TOKEN, EDGEONE_PROJECT, EDGEONE_PROJECT_ID, EDGEONE_ORIGIN } = process.env;
if (!EDGEONE_PROJECT || !EDGEONE_PROJECT_ID || !EDGEONE_ORIGIN) {
  throw new Error('Set EDGEONE_PROJECT, EDGEONE_PROJECT_ID and EDGEONE_ORIGIN in studio-canary.');
}
const address = EDGEONE_ORIGIN.trim();
const origin = URL.parse(address.includes('://') ? address : 'https://' + address);
if (!origin || origin.protocol !== 'https:' || origin.username || origin.password ||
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

console.log('Validated Makers artifact. SHA-256:', digest);

// Only diagnose a persistent authentication failure after the managed project
// has been linked and checked. Never pass CLI output or values to Actions logs.
function diagnoseRuntime() {
  const cli = join(process.env.RUNNER_TEMP, 'eo/node_modules/.bin/edgeone');
  const result = spawnSync(cli, [
    'makers', 'env', 'ls', '--environment', 'production', '--token', EDGEONE_API_TOKEN,
  ], { encoding: 'utf8', timeout: 30_000, env: { ...process.env, EDGEONE_CLS_DISABLE: '1' } });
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
  const response = await fetch(url, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10000) })
    .catch(error => {
      const reason = error.name === 'TimeoutError' ? 'timed out' : 'network or redirect error';
      throw new Error(`${path} request failed: ${reason}`);
    });
  if (path === '/api/auth/config' && response.status === 503) {
    const message = await response.text().catch(() => '');
    if (message.includes('管理中心部署配置不完整')) {
      throw new Error('HTTP 503: check STUDIO_STATE=blob, STUDIO_ORIGIN (HTTPS) and STUDIO_GIT_URL in Makers Production.');
    }
    if (message.includes('管理中心配置不可用')) {
      throw new Error('HTTP 503: check Studio session, authentication, Git and Blob configuration in Makers Production.');
    }
  }
  if (!response.ok) throw new Error(`${path} returned HTTP ${response.status}`);
  return response.json().catch(() => {
    throw new Error(`${path} did not return valid JSON.`);
  });
}

async function verifyLiveBuild({ requireCurrentCommit = false } = {}) {
  const live = await readLiveJson(marker);
  if (live?.digest !== digest) throw new Error('Canary artifact digest differs from the build.');
  if (requireCurrentCommit && (!live.commit || live.commit !== process.env.GITHUB_SHA)) {
    throw new Error('Canary commit differs from the current push.');
  }
  const auth = await readLiveJson('/api/auth/config');
  if (auth?.password !== true && !auth?.oidc?.label) throw new Error('No Studio authentication method available.');
}

// Deploy by name can create a new project. Link and check the ID first.
await runMakers('link', ['--mode', 'link_existing', '--skip-env-sync']);
if (process.env.GITHUB_EVENT_NAME === 'push') {
  try {
    await verifyLiveBuild();
    console.log('Canary already serves this bundle and the authentication API is healthy. Skipping upload.');
    process.exit(0);
  } catch {
    console.log('Could not confirm a matching healthy deployment. Uploading the verified bundle.');
  }
}

const deployment = await runMakers('deploy', [bundle, '--env', 'production', '--skip-ai-gateway-sync']);
const unconfirmed = deployment.status === 'unconfirmed';
console.log(`EdgeOne deployment ${deployment.deploymentId}: ${deployment.status}. Checking the Canary origin.`);
const verificationStart = Date.now();
for (let attempt = 1; attempt <= 12; attempt++) {
  try {
    await verifyLiveBuild({ requireCurrentCommit: unconfirmed });
    console.log(`Canary digest and authentication API verified in ${Date.now() - verificationStart} ms.`);
    break;
  } catch (error) {
    if (attempt === 1) console.log(`Waiting for Canary: ${error.message}`);
    if (attempt === 12) {
      if (error.message.includes('503')) diagnoseRuntime();
      throw error;
    }
    await delay(5000);
  }
}
const verification = unconfirmed ? ' (poll timed out, verified live)' : '';
appendFileSync(process.env.GITHUB_STEP_SUMMARY,
  `[Studio Canary](${origin.origin}) / ${process.env.GITHUB_SHA} / EdgeOne ${deployment.deploymentId}${verification}\n`);
