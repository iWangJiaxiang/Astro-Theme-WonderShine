import { read } from 'virtual:wondershine/source';
import policy from 'virtual:wondershine/policy';
import { isEdgeOneCacheablePath } from './edgeone-cache';
import { createReader } from './reader';
import type { APIContext } from 'astro';

export const resolvePage = createReader(read);

export function cachePublicResponse(headers: Headers, cache: APIContext['cache'], url: URL, hasBody = true) {
  const { maxAge, swr, platform } = policy;
  // Publish jobs purge exact paths. A separate cache key for a query string
  // could otherwise serve an old article even after it was withdrawn.
  if (url.search || (platform === 'edgeone' && !isEdgeOneCacheablePath(url.pathname))) {
    headers.set('Cache-Control', 'no-store');
    if (platform === 'edgeone') headers.set('EO-CDN-Cache-Control', 'no-store');
    return;
  }
  const browser = 'public, max-age=0, must-revalidate';
  headers.set('Cache-Control', browser);
  if (platform === 'edgeone') {
    headers.set('EO-CDN-Cache-Control', `s-maxage=${maxAge}, stale-while-revalidate=${swr}, durable`);
  } else if (cache.enabled) {
    if (hasBody) cache.set({ maxAge, swr });
  } else {
    // Keep SWR at the CDN. Browser caches cannot be purged on publication.
    headers.set('Cache-Control', browser + ', s-maxage=' + maxAge);
    headers.set('CDN-Cache-Control', `max-age=${maxAge}, stale-while-revalidate=${swr}`);
  }
}
