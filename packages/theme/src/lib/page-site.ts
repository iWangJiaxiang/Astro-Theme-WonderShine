import { loadSite, renderSite } from './content';
import { takeBuildIndex } from './build-index';
import { geoFiles } from './geo';
export { pageAt, pageRoutes } from './route-index';
import type { Site } from './types';

let snapshot: { buildId: string; site: Promise<Site> } | undefined;

export function loadPageSite(): Promise<Site> {
  const buildId = process.env.WONDERSHINE_BUILD_ID;
  if (!buildId) return loadSite();
  if (snapshot?.buildId === buildId) return snapshot.site;

  const site = Promise.resolve().then(() => {
    const index = takeBuildIndex(buildId);
    return index ? renderSite(index) : loadSite();
  }).catch(error => {
    if (snapshot?.site === site) snapshot = undefined;
    throw error;
  });
  snapshot = { buildId, site };
  return site;
}

// The .txt and .md endpoints share one conversion of the rendered documents.
const geoBySite = new WeakMap<Site, Map<string, string>>();

export async function geoPaths(extension: '.txt' | '.md') {
  const site = await loadPageSite();
  let files = geoBySite.get(site);
  if (!files) {
    files = geoFiles(site);
    geoBySite.set(site, files);
  }
  const paths = [];
  for (const [path, contents] of files) {
    if (!path.endsWith(extension)) continue;
    const geo = path.slice(1, -extension.length);
    paths.push({ params: { geo }, props: { contents } });
  }
  return paths;
}
