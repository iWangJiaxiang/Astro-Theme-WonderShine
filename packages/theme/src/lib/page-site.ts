import { loadSite } from './content';
import type { Site } from './types';

let snapshot: { buildId: string; site: Promise<Site> } | undefined;

export function loadPageSite(): Promise<Site> {
  const buildId = process.env.WONDERSHINE_BUILD_ID;
  if (!buildId) return loadSite();
  if (snapshot?.buildId === buildId) return snapshot.site;

  const site = loadSite().catch(error => {
    if (snapshot?.site === site) snapshot = undefined;
    throw error;
  });
  snapshot = { buildId, site };
  return site;
}
