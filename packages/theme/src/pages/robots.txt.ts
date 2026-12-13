import { loadPageSite, pageRoutes } from '../lib/page-site';
import { renderRobots } from '../lib/robots';

export async function GET() {
  const site = await loadPageSite();
  return new Response(renderRobots(site, pageRoutes(site)), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
