import { promotionSettings, shortLinkRoutes, type ShortLinkTarget } from './promotion';
import type { Document, Site } from './types';
import { normalizeLayout, paginationSize } from './site-config';
import { activityIndex, articles, isPublic, threads, groupTaxonomyDocuments, taxonomyDocuments, taxonomyName, taxonomySlug } from './queries';

export interface ActivityView {
  kind: 'all' | 'article' | 'thread';
  base: string;
  pages: number;
  count: number;
}

export interface Route {
  path: string;
  lang: string;
  type: string;
  title: string;
  document?: Document;
  items?: Document[];
  page?: number;
  pages?: number;
  base?: string;
  paginatePath?: string;
  activityViews?: ActivityView[];
  taxonomy?: string;
  term?: string;
  feedBase?: string;
  redirect?: string;
  shortLink?: ShortLinkTarget;
}

function pageCount(length: number, size: number) {
  return size ? Math.max(1, Math.ceil(length / size)) : 1;
}

export function pagePath(base: string, page: number, suffix: string) {
  return page === 1 ? base : `${base}${suffix}/${page}/`;
}

export function routes(site: Site): Route[] {
  const result = new Map<string, Route>();
  const add = (route: Route) => {
    if (result.has(route.path)) throw new Error(`Duplicate route ${route.path}`);
    result.set(route.path, route);
  };
  const paginate = (route: Route, items: Document[], size: number, paginatePath = 'page') => {
    const pages = pageCount(items.length, size);
    for (let page = 1; page <= pages; page++) {
      const start = (page - 1) * size;
      add({
        ...route, path: pagePath(route.path, page, paginatePath), base: route.path,
        page, pages, paginatePath, items: size ? items.slice(start, start + size) : items,
      });
    }
    if (size) add({ ...route, path: `${route.path}${paginatePath}/1/`, redirect: route.path });
  };
  for (const document of [...site.sections, ...site.documents]) {
    if (!isPublic(document, site)) continue;
    const type = normalizeLayout(document.layout) || (document.kind === 'section' ? 'index' : document.kind === 'article' ? 'post' : document.kind);
    const route: Route = { path: document.url, lang: document.lang, type, title: document.title, document };
    const paginatePath = document.frontmatter.paginate_path || 'page';
    const defaultSize = type === 'index' ? 8 : 12;
    const size = document.frontmatter.paginate_by === undefined ? document.paginateBy || defaultSize : document.paginateBy;
    if (type === 'index' || type === 'threads') {
      const items = type === 'index' ? articles(site, document.lang) : threads(site, document.lang);
      paginate(route, items, size, paginatePath);
    } else if (type === 'timeline' || type === 'topic' || type === 'topics') {
      const index = activityIndex(site, document.lang);
      let items = index.timeline;
      if (type === 'topics') items = index.rankedTopics;
      if (type === 'topic') items = index.members.get(document.extra.id) ?? [];

      const groups: {kind: ActivityView['kind']; base: string; items: Document[]}[] = [
        {kind: 'all', base: route.path, items},
      ];
      if (type !== 'topics') {
        for (const kind of ['article', 'thread'] as const) {
          const matches = items.filter(item => item.kind === kind);
          if (matches.length) groups.push({kind, base: `${route.path}filter/${kind}/`, items: matches});
        }
      }
      const activityViews = groups.map(group => ({
        kind: group.kind, base: group.base, count: group.items.length, pages: pageCount(group.items.length, size),
      }));
      for (const group of groups) {
        paginate({...route, path: group.base, activityViews}, group.items, size, paginatePath);
      }
    } else if (type === 'archives') {
      paginate(route, articles(site, document.lang), document.paginateBy, paginatePath);
    } else {
      add(route);
    }
    for (const alias of document.aliases) if (alias !== document.url) add({ ...route, path: alias, redirect: document.url });
  }
  for (const lang of site.languages) {
    const prefix = lang === site.defaultLanguage ? '/' : `/${lang}/`;
    const taxonomyConfig = lang === site.defaultLanguage ? site.config.taxonomies : site.config.languages?.[lang]?.taxonomies;
    for (const taxonomy of taxonomyConfig || []) {
      const base = `${prefix}${taxonomy.name}/`;
      const size = paginationSize(taxonomy.paginate_by, base);
      const docs = taxonomyDocuments(site, lang, taxonomy.name);
      // Zola does not create a taxonomy root when that language has no terms.
      if (!docs.length) continue;
      add({ path: base, lang, type: 'taxonomy-list', taxonomy: taxonomy.name, title: taxonomy.display_name || taxonomy.name, items: docs });
      const groups = groupTaxonomyDocuments(docs, taxonomy.name);
      for (const term of [...groups.keys()].sort()) {
        const termPath = taxonomySlug(site, term);
        const termBase = `${base}${termPath}/`;
        paginate({ path: termBase, feedBase: taxonomy.feed ? termBase : undefined, lang, type: 'taxonomy', taxonomy: taxonomy.name, term, title: taxonomyName(site, taxonomy.name, term, lang) }, groups.get(term)!, size, taxonomy.paginate_path || 'page');
      }
    }
  }
  if (site.data?.shortlinks) {
    const settings = promotionSettings(site.data.shortlinks);
    for (const target of shortLinkRoutes(settings, site.config.base_url)) {
      add({
        path: target.path,
        lang: site.defaultLanguage,
        type: 'shortlink',
        title: target.event.target_host,
        redirect: target.destination,
        shortLink: target,
      });
    }
  }
  return [...result.values()];
}

export function archiveRoot(routes: Route[], lang: string, preferredPath: string) {
  let first: Route | undefined;
  for (const route of routes) {
    if (route.type !== 'archives' || route.lang !== lang || route.redirect || (route.page ?? 1) !== 1) continue;
    if (route.path === preferredPath) return route;
    first ??= route;
  }
  return first;
}
