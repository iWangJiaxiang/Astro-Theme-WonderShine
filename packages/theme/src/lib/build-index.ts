import type { readSiteIndex } from './content';

type SiteIndex = Awaited<ReturnType<typeof readSiteIndex>>;

// The integration runs in Node, while Astro loads pages in a separate Vite
// module graph. Pass the index in memory only within the same build. An
// isolated prerender worker without this slot can still read the original site.
const slot = Symbol.for('@wondershine/theme/build-index');
const scope = globalThis as typeof globalThis & {
  [slot]?: { id: string; index: SiteIndex };
};

export function saveBuildIndex(id: string, index: SiteIndex) {
  scope[slot] = { id, index };
}

export function takeBuildIndex(id: string) {
  const saved = scope[slot];
  if (saved?.id !== id) return;
  delete scope[slot];
  return saved.index;
}
