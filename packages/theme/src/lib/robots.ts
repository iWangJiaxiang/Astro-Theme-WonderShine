import type { Route } from './routes';
import type { Site } from './types';

export const robotsPaths = ['/robots.txt', '/robot.txt'];

export function canCrawl(site: Site, route: Route): boolean {
  const rules = site.config.extra?.robots;
  if (rules?.allow === false || route.document?.extra.allow_crawling === false) return false;
  if (!rules) return true;

  // Filtered views belong to both their parent and the selected content type.
  const viewBase = route.base ?? route.redirect;
  const view = route.activityViews?.find(item => item.base === viewBase);
  const section = route.document?.kind === 'section' ? route.document.relativePath : '';
  const threadPage = view?.kind === 'thread' || route.document?.kind === 'thread' ||
    section.startsWith('threads/') || route.type === 'thread' || route.type === 'threads';
  const articlePage = view?.kind === 'article' || route.document?.kind === 'article' ||
    section.startsWith('articles/') || route.type === 'post' || route.type === 'archives';
  if (threadPage && rules.threads === false) return false;
  if (articlePage && rules.articles === false) return false;
  if (route.type === 'topic' || route.type === 'topics') return rules.topics !== false;
  if (route.type === 'taxonomy' || route.type === 'taxonomy-list') return rules.taxonomies !== false;
  if (route.type.startsWith('collection-')) return rules.collections !== false;
  if (['friends', 'about', 'equipment', 'music', 'wechat', 'timeline'].includes(route.type)) {
    return rules[route.type] !== false;
  }
  return true;
}

export function canIndex(site: Site, route: Route): boolean {
  if (route.redirect || route.document?.draft || !canCrawl(site, route)) return false;
  // Friends pages have historically opted out of indexing while allowing crawlers to read the page.
  return route.type !== 'friends' || site.config.extra?.robots?.index_friends === true;
}

export function renderRobots(site: Site, routes: Route[]): string {
  if (site.config.extra?.robots?.allow === false) return 'User-agent: *\nDisallow: /\n';

  const lines = ['User-agent: *', 'Allow: /'];
  const paths = new Map<string, boolean>();
  for (const route of routes) {
    // Encode non-ASCII paths and literal robots.txt pattern characters.
    const path = new URL(route.path, site.config.base_url).pathname.replaceAll('*', '%2A').replaceAll('$', '%24');
    paths.set(path, canCrawl(site, route));
  }

  // Emit a directory once. Add a more specific rule only when a nested page differs.
  const parents: string[] = [];
  for (const path of [...paths.keys()].sort()) {
    const allowed = paths.get(path);
    while (parents.length && !path.startsWith(parents[parents.length - 1])) {
      parents.pop();
    }
    const parent = parents.at(-1);
    const inherited = parent ? paths.get(parent) : true;
    if (allowed === inherited) continue;

    const directive = allowed ? 'Allow' : 'Disallow';
    if (path === '/') {
      // A custom page at the root must not block the entire site.
      lines.push('Disallow: /$', 'Disallow: /?', 'Disallow: /index.html$');
      continue;
    }
    if (path.endsWith('/')) {
      parents.push(path);
      lines.push(`${directive}: ${path}`);
    }
    // Also match the slashless URL and its query strings without matching sibling names.
    const exact = path.replace(/\/$/, '');
    lines.push(`${directive}: ${exact}$`, `${directive}: ${exact}?`);
  }
  // Search and user-triggered crawlers must still follow the full wildcard group.
  if (site.config.extra?.robots?.block_ai_training !== false) {
    lines.push('', 'User-agent: GPTBot', 'User-agent: ClaudeBot', 'User-agent: CCBot', 'Disallow: /', '');
  }
  lines.push(`Sitemap: ${new URL('/sitemap.xml', site.config.base_url).href}`);
  return lines.join('\n') + '\n';
}
