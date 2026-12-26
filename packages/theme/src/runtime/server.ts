import { read } from 'virtual:wondershine/source';
import policy from 'virtual:wondershine/policy';
import { createReader } from './reader';
import type { APIContext } from 'astro';

export const resolvePage = createReader(read);

export function cachePublicResponse(headers: Headers, cache: APIContext['cache']) {
  const { maxAge, swr, platform } = policy;
  const directives = 's-maxage=' + maxAge + ', stale-while-revalidate=' + swr;
  if (platform === 'edgeone') {
    headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
    headers.set('EO-CDN-Cache-Control', directives + ', durable');
  } else if (cache.enabled) {
    cache.set({ maxAge, swr });
  } else {
    headers.set('Cache-Control', 'public, max-age=0, ' + directives);
  }
}
