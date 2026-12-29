import { createHash } from 'node:crypto';
import { appendFileSync, lstatSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { runMakers } from '../apps/studio/scripts/release/edgeone-cli.mjs';

const bundle = 'temp/public';
const marker = 'public-site.json';
const commit = process.env.GITHUB_SHA;
const routes = [
  '/', '/studio/', '/download/', '/docs/', '/docs/getting-started/',
  '/docs/pagefind/pagefind-entry.json', '/docs/pagefind/pagefind.js',
];

function routeFile(route) {
  const file = route.endsWith('/') ? route + 'index.html' : route;
  return join(bundle, file);
}

function bundleDigest() {
  const hash = createHash('sha256');
  for (const path of readdirSync(bundle, { recursive: true }).sort()) {
    if (['cloud-functions', 'edge-functions', 'edgeone.json', '.edgeone', 'package.json'].includes(path)) {
      throw new Error('Unexpected entry in the static site: ' + path);
    }
    const file = join(bundle, path);
    const entry = lstatSync(file);
    if (entry.isDirectory()) continue;
    if (!entry.isFile()) throw new Error('Expected a static file: ' + path);
    if (path === marker) continue;
    const checksum = createHash('sha256').update(readFileSync(file)).digest('hex');
    hash.update(JSON.stringify([path, checksum]));
  }
  for (const route of routes) {
    const file = lstatSync(routeFile(route));
    if (!file.isFile() || !file.size) throw new Error('Missing site content for ' + route);
  }
  return hash.digest('hex');
}

async function verifyLiveFile(route) {
  const url = new URL(route, process.env.WEBSITE_URL);
  // Confirm the new release first, then check the exact URLs visitors use.
  if (route === '/' + marker) url.searchParams.set('check', Date.now());
  const response = await fetch(url, { redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(10_000) });
  if (response.status !== 200) throw new Error(`${route} returned HTTP ${response.status}`);
  if (route.endsWith('/') && !response.headers.get('content-type')?.startsWith('text/html')) {
    throw new Error('Expected an HTML page at ' + route);
  }
  const content = Buffer.from(await response.arrayBuffer());
  if (!content.equals(readFileSync(routeFile(route)))) {
    throw new Error('Live content differs from the verified artifact at ' + route);
  }
  console.log(`HTTP 200 ${route} matches the verified artifact (${content.length} bytes).`);
}

async function verifyLiveSite() {
  await verifyLiveFile('/' + marker);
  await Promise.all(routes.map(verifyLiveFile));
}

async function deploy(digest, version) {
  if (process.env.GITHUB_REF !== 'refs/heads/main') throw new Error('Deploy the public sites from main.');
  if (digest !== process.env.EXPECTED_DIGEST || readFileSync(join(bundle, marker), 'utf8') !== version) {
    throw new Error('The downloaded artifact does not match the verified sites and commit.');
  }
  if (!process.env.EDGEONE_PROJECT || !process.env.EDGEONE_PROJECT_ID || !process.env.EDGEONE_API_TOKEN) {
    throw new Error('Set WEBSITE_EDGEONE_PROJECT, WEBSITE_EDGEONE_PROJECT_ID and WEBSITE_EDGEONE_API_TOKEN in website-production.');
  }

  // Linking first checks the existing project ID before the CLI can create or update anything.
  await runMakers('link', ['--mode', 'link_existing', '--skip-env-sync']);
  if (process.env.GITHUB_EVENT_NAME === 'push' || process.env.GITHUB_EVENT_NAME === 'repository_dispatch') {
    try {
      await verifyLiveSite();
      console.log('The production domain already serves this verified build. Skipping upload.');
      return;
    } catch {
      console.log('Could not confirm a matching live build. Uploading the verified sites.');
    }
  }

  const deployment = await runMakers('deploy', [bundle, '--env', 'production', '--skip-ai-gateway-sync']);
  console.log(`EdgeOne deployment ${deployment.deploymentId}: ${deployment.status}. Checking the production domain.`);
  for (let attempt = 1; attempt <= 12; attempt++) {
    try {
      await verifyLiveSite();
      break;
    } catch (error) {
      if (attempt === 12) throw error;
      if (attempt === 1) console.log('Waiting for the public sites: ' + error.message);
      await delay(5000);
    }
  }
  appendFileSync(process.env.GITHUB_STEP_SUMMARY,
    `[WonderShine](${process.env.WEBSITE_URL}) / ${commit} / EdgeOne ${deployment.deploymentId}\n`);
}

const digest = bundleDigest();
const version = JSON.stringify({ digest, commit });
if (process.argv[2] === '--prepare') {
  writeFileSync(join(bundle, marker), version, { flag: 'wx' });
  appendFileSync(process.env.GITHUB_OUTPUT, `digest=${digest}\n`);
} else if (process.argv[2] === '--deploy') {
  await deploy(digest, version);
} else {
  throw new Error('Expected --prepare or --deploy.');
}
