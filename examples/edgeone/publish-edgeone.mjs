import { getStore } from '@edgeone/pages-blob';
import { isEdgeOneCacheablePath, publishSite } from '@wondershine/theme/publish';

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error('Missing ' + name);
  return value;
}

// Scope credentials to the CI process. Never derive the purge host from a post.
const origin = new URL(required('EDGEONE_ORIGIN'));
if (origin.protocol !== 'https:' || origin.href !== origin.origin + '/') {
  throw new Error('EDGEONE_ORIGIN must be an HTTPS origin without a path or credentials');
}
const token = required('PURGE_TOKEN');
const blob = getStore({
  name: 'wondershine-blog',
  projectId: required('EDGEONE_PROJECT_ID'),
  token: required('EDGEONE_API_TOKEN'),
  consistency: 'strong',
});
const store = {
  get(key) {
    return blob.get(key);
  },
  set(key, value) {
    const mutable = key === 'current' || key === 'publish-state';
    return blob.set(key, value, {
      cacheControl: mutable ? 'no-store' : 'public, max-age=31536000, immutable',
    });
  },
};

async function invalidate(paths) {
  const endpoint = new URL('/__edgeone_revalidate', origin);
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-revalidate-token': token },
    body: JSON.stringify({ paths }),
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error('EdgeOne purge failed with status ' + response.status);
  const result = await response.json();
  const confirmed = new Set(result.urls);
  if (!result.revalidated || result.purged !== paths.length ||
      !paths.every(path => confirmed.has(origin.origin + path))) {
    throw new Error('EdgeOne did not confirm all requested URLs on the configured origin');
  }
}

const result = await publishSite({
  store,
  deployment: {
    id: required('WONDERSHINE_DEPLOYMENT_ID'),
    confirmed: process.env.WONDERSHINE_CONFIRM_DEPLOYMENT === 'true',
  },
  invalidate,
  invalidateBatchSize: 50,
  isCacheable: isEdgeOneCacheablePath,
});
console.log(JSON.stringify(result));
