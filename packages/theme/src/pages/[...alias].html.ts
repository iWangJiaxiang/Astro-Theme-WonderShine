import { loadPageSite, pageRoutes } from '../lib/page-site';
import { xml } from '../lib/feeds';
import { aliasRedirect, movedHeadingIds } from '../lib/alias-redirect';
import type { APIContext } from 'astro';

export async function getStaticPaths() {
  const site = await loadPageSite();
  return pageRoutes(site)
    .filter(route => route.redirect && route.path.endsWith('.html'))
    .map(route => ({ params: { alias: route.path.slice(1, -5) }, props: { site, route } }));
}

export function GET({ props }: APIContext) {
  const { site, route } = props;
  const target = xml(route.redirect);
  const headings = xml(movedHeadingIds(site, route) ?? '');
  const canonical = xml(new URL(route.redirect, site.config.base_url).href);
  const html = `<!doctype html><html lang="${xml(route.lang)}"><head>
    <meta charset="utf-8">
    <link rel="canonical" href="${canonical}">
    <meta name="robots" content="noindex">
    <title>${xml(route.title)}</title>
    <script data-target="${target}" data-headings="${headings}">${aliasRedirect}</script>
    <meta http-equiv="refresh" content="0;url=${target}">
  </head><body><a href="${target}">${xml(route.title)}</a></body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
