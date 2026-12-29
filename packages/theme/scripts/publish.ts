import { lstat, readFile } from 'node:fs/promises';
import path from 'node:path';
import { lookup } from 'mrmime';
import { hasStaticFile, walk } from '../src/lib/content';
import { feeds, referenceExcerpt, renderFeed } from '../src/lib/feeds';
import { geoFiles } from '../src/lib/geo';
import { escapeHtml } from '../src/lib/escape-html';
import { visibleFolder } from '../src/components/collection/data';
import { localeHome } from '../src/lib/locale';
import { activeMilliseconds, activityIndex, articleList, articleListPath, articleNeighbors, hasMathMarkup, plain } from '../src/lib/queries';
import { pageRoutes } from '../src/lib/route-index';
import { renderRobots, robotsPaths } from '../src/lib/robots';
import { renderSitemap } from '../src/lib/sitemap';
import { assetSourceDirectories } from '../src/lib/theme-paths';
import type { Publication } from '../src/runtime/reader';
import type { ContentAsset, Document, Site } from '../src/lib/types';
import { digest, publicContent, publicationSettings } from './publication-content';
export { isEdgeOneCacheablePath } from '../src/runtime/edgeone-cache';

export interface PublishOptions {
  root?: string;
  store: {
    get(key: string): Promise<string | null>;
    set(key: string, value: string | ArrayBuffer): Promise<unknown>;
  };
  /** Content-only jobs must match the last confirmed template deployment. */
  deployment?: { id: string; confirmed: boolean };
  invalidate?: (paths: string[]) => Promise<void>;
  /** Maximum paths confirmed by one call. By default send the whole queue. */
  invalidateBatchSize?: number;
  /** Match the adapter's response cache policy, including when retrying a purge. */
  isCacheable?: (pathname: string) => boolean;
}

// Only the publisher needs the previous hashes and outstanding invalidations.
interface PublishState {
  revision: string;
  renderer?: string;
  objects: string[];
  routes: Record<string, string>;
  documents?: Record<string, { lang: string; url: string }>;
  pending: string[];
}

const contentTypes: Record<string, string> = {
  '.avif': 'image/avif', '.gif': 'image/gif', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp4': 'video/mp4',
  '.webm': 'video/webm', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
};

// Static files are served before the cloud function. Index their paths once
// so a content update cannot appear to succeed behind a fixed copy.
async function publicationAssets(root: string) {
  const publicRoot = path.join(root, 'public');
  const media: ContentAsset[] = [];
  const staticPaths = new Set(['/manifest.json']);
  for (const directory of assetSourceDirectories(root)) {
    try {
      if (!(await lstat(directory)).isDirectory()) continue;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
      throw error;
    }
    for (const source of await walk(directory)) {
      const url = '/' + path.relative(directory, source).split(path.sep).join('/');
      if (directory === publicRoot && url.startsWith('/uploads/')) {
        media.push({ source, path: url });
      } else {
        staticPaths.add(url);
      }
    }
  }
  return { media, staticPaths };
}

function pathname(value: string) {
  if (!value.startsWith('/') || value.startsWith('//') || /[?#\\]|%2f|%5c/i.test(value)) {
    throw new Error('Invalid publication path ' + value);
  }
  return new URL(value, 'https://site.invalid').pathname;
}

function routeHashes(site: Site, snapshot: Publication, staticPaths: Set<string>) {
  // SiteLayout reads only these two short-link settings. Destinations and
  // channels live in uncached redirects and must not evict every article.
  const { localizedData, ...configuration } = snapshot.settings;
  const pageData = Object.entries(localizedData).map(([language, { shortlinks, ...data }]) => [language, data]);
  const { aliases, restore_url } = site.data.shortlinks ?? {};
  const settings = digest(JSON.stringify([configuration, pageData, aliases, restore_url, snapshot.publication]));
  const hashes = new Map<string, string>();
  const topicLinks = new Map<string, Map<string, string[]>>();
  if (site.config.extra.activity?.enable) {
    for (const language of site.languages) {
      const links = new Map<string, string[]>();
      for (const topic of activityIndex(site, language).publicTopics) {
        links.set(topic.extra.id, [topic.title, topic.url]);
      }
      topicLinks.set(language, links);
    }
  }
  const sectionLanguages = new Map(site.sections.map(section => [section.relativePath, section.lang]));
  const collectionTotals = new Map<string, { words: number; minutes: number }>();
  for (const document of snapshot.documents) {
    const links = topicLinks.get(document.lang);
    const topics = Array.isArray(document.extra.topics)
      ? document.extra.topics.map(id => links?.get(id))
      : undefined;
    hashes.set(document.relativePath, digest(JSON.stringify([document, topics])));
    if (document.kind === 'section') continue;
    for (const ancestor of document.ancestors) {
      // Layouts can fall back to the original section. Its reading time cannot.
      if (sectionLanguages.get(ancestor) !== document.lang) continue;
      const totals = collectionTotals.get(ancestor) ?? { words: 0, minutes: 0 };
      totals.words += document.wordCount;
      totals.minutes += document.readingTime;
      collectionTotals.set(ancestor, totals);
    }
  }
  const content = (document?: Document) => document && hashes.get(document.relativePath);
  // Hash what a card renders, in dependency order. A reference may disappear
  // or resolve to a different translation without the thread itself changing.
  for (const [source, references] of site.referenceIndex?.referencesByThread ?? []) {
    const targets = references.map(reference => content(reference?.chosen));
    hashes.set(source, digest(JSON.stringify([hashes.get(source), targets])));
  }
  if (site.config.extra.activity?.enable) {
    for (const language of site.languages) {
      const { publicTopics, members } = activityIndex(site, language);
      for (const topic of publicTopics) {
        const entries = members.get(topic.extra.id) ?? [];
        hashes.set(topic.relativePath, digest(JSON.stringify([content(topic), entries.map(content)])));
      }
    }
  }

  // Every chapter shares a navigation tree. Compute it once per language
  // without invalidating every chapter when only the body of one page changes.
  const collections = new Map<string, string>();
  const homePages = new Map<string, string>();
  for (const language of site.languages) {
    const documents = snapshot.documents.filter(document => document.lang === language);
    const navigation = documents
      .filter(document => document.relativePath.startsWith('collections/'))
      .map(document => [
        document.relativePath, document.parent, document.render, document.url, document.title,
        document.weight, document.description, document.extra.cover, document.extra.global_cover, document.extra.tags,
      ]);
    collections.set(language, digest(JSON.stringify(navigation)));
    homePages.set(language, digest(JSON.stringify(documents.map(document => hashes.get(document.relativePath)))));
  }
  const routes: Record<string, string> = {};
  const seen = new Set<string>();
  for (const { document, items, ...route } of pageRoutes(site)) {
    const url = pathname(route.path);
    const pageFile = route.path.endsWith('/') ? route.path + 'index.html' : route.path;
    if (staticPaths.has(pageFile)) throw new Error('Static file shadows published page ' + pageFile);
    if (seen.has(url) || snapshot.files[url]) throw new Error('Duplicate publication path ' + url);
    seen.add(url);
    // Redirects and tracked short links always return no-store. A former page
    // that becomes a redirect will still be purged as a removed route.
    if (route.redirect || route.shortLink) continue;
    const neighbors = document?.kind === 'article' ? articleNeighbors(site, document) : undefined;
    const citations = document && site.referenceIndex?.threadsByArticle.get(document.relativePath);
    // Home includes recent threads and curated posts outside its paginated list.
    const home = route.path === localeHome(route.lang, site);
    const dependencies = [
      settings, route, content(document), items?.map(content), citations?.map(content),
      content(neighbors?.newer), content(neighbors?.older), document?.translations.map(other => other.url),
      route.type.startsWith('collection-') ? collections.get(route.lang) : undefined,
      route.type === 'collection-detail' && document ? collectionTotals.get(document.relativePath) : undefined,
      home ? homePages.get(route.lang) : undefined,
    ];
    routes[url] = digest(JSON.stringify(dependencies));
  }
  return routes;
}

function generatedFiles(site: Site) {
  const robots = renderRobots(site, pageRoutes(site));
  const files: [string, string][] = [['/sitemap.xml', renderSitemap(site)]];
  for (const url of robotsPaths) {
    // Static overrides ship with the server. Bundled files are uploaded below.
    if (site.assets.some(asset => asset.path === url) || hasStaticFile(site.root, url)) continue;
    files.push([url, robots]);
  }
  for (const file of geoFiles(site)) files.push(file);
  for (const feed of feeds(site)) {
    // Stable Atom timestamps keep unchanged feeds byte-identical on retry.
    const updated = feed.items.reduce((latest, item) => Math.max(latest, activeMilliseconds(item)), 0);
    files.push(['/' + feed.path + '.xml', renderFeed(site, feed, new Date(updated))]);
  }
  for (const lang of site.languages) {
    files.push([articleListPath(lang), articleList(site, lang)]);
  }
  return files;
}

/** Run once per trusted Git revision, with one writer per production store. */
export async function publishSite({
  root = process.cwd(), store, deployment, invalidate, invalidateBatchSize, isCacheable,
}: PublishOptions) {
  if (invalidateBatchSize !== undefined && (!Number.isSafeInteger(invalidateBatchSize) || invalidateBatchSize < 1)) {
    throw new Error('invalidateBatchSize must be a positive integer');
  }
  if (deployment && !deployment.id.trim()) throw new Error('A deployment ID is required');
  const { site, visible, rendered, renderer } = await publicContent(path.resolve(root));
  const { config, localizedData, languages, defaultLanguage } = site;
  const [publication, state, active, { media, staticPaths }] = await Promise.all([
    publicationSettings(site), store.get('publish-state'), store.get('current'), publicationAssets(site.root),
  ]);
  // Use the public view before computing feeds, page lists and neighbors.
  // All three can now reuse the same language and taxonomy indexes.
  site.publication = publication;
  const snapshot: Publication = {
    format: 1, settings: { config, localizedData, languages, defaultLanguage, personalityImages: site.personalityImages },
    publication, documents: [], files: {},
  };
  const previous: PublishState | null = state ? JSON.parse(state) : null;
  // A template or stylesheet change can affect HTML without changing the
  // content index. Keep the deployment identity out of the public snapshot.
  const template = digest(JSON.stringify([renderer, deployment?.id]));
  const templateChanged = previous?.renderer !== template;
  if (deployment && !deployment.confirmed && templateChanged) {
    throw new Error('Deploy the updated site first, then confirm its deployment with a manual content publish.');
  }
  const existing = new Set(previous?.objects);
  const objects = new Set<string>();
  const writes: Array<() => Promise<void>> = [];
  let uploaded = 0;

  function needsUpload(key: string) {
    if (objects.has(key)) return false;
    objects.add(key);
    return !existing.has(key);
  }

  function queue(key: string, value: string) {
    if (!needsUpload(key)) return;
    writes.push(async () => {
      await store.set(key, value);
      uploaded++;
    });
  }

  for (const document of visible) {
    const { translations, assets, body, html, excerpt, toc, frontmatter, ...metadata } = document;
    // The remaining authored values already have normalized fields on Document.
    const { authors, visit, generate_feeds, paginate_path, paginate_by } = frontmatter;
    const entry = {
      ...metadata, translations: translations.map(other => other.relativePath),
      frontmatter: { authors, visit, generate_feeds, paginate_path, paginate_by },
      hasMath: hasMathMarkup(document), body: '',
    };
    // Thread cards render inline. Long articles and collection pages need
    // only a preview in the index, plus one object on detail requests.
    if (document.kind === 'article' || document.kind === 'page') {
      const detail = JSON.stringify({ html, excerpt, toc });
      const bodyKey = 'bodies/' + digest(detail);
      queue(bodyKey, detail);
      const preview = escapeHtml(referenceExcerpt(document));
      snapshot.documents.push({ ...entry, bodyKey, html: plain(html).slice(0, 300), excerpt: preview, toc: [] });
    } else {
      snapshot.documents.push({ ...entry, html, excerpt, toc });
    }
  }

  // Non-rendering folders organize public chapters, but their own text,
  // arbitrary metadata and assets must never be sent to the public reader.
  for (const section of site.sections) {
    if (section.render || !section.relativePath.startsWith('collections/') || !visibleFolder(section, site)) continue;
    const { relativePath, lang, parent, title, weight, ancestors } = section;
    snapshot.documents.push({
      relativePath, lang, parent, title, weight, ancestors, kind: 'section', render: false,
      id: relativePath, draft: false, url: '', path: '', slug: '', description: '', transparent: false,
      body: '', html: '', frontmatter: {}, extra: {}, taxonomies: {}, toc: [], aliases: [], translations: [],
      wordCount: 0, readingTime: 0, paginateBy: 0,
    });
  }

  function addFile(url: string, key: string, bundleType?: string) {
    if (staticPaths.has(url)) throw new Error('Static file shadows published file ' + url);
    const name = pathname(url);
    if (snapshot.files[name]) throw new Error('Duplicate published file ' + name);
    const contentType = contentTypes[path.extname(name).toLowerCase()]
      ?? (typeof bundleType === 'string' ? bundleType : 'application/octet-stream');
    const file = { key, contentType };
    snapshot.files[name] = file;
    return file;
  }
  for (const [url, contents] of generatedFiles(site)) {
    const key = 'files/' + digest(contents);
    addFile(url, key, url.endsWith('.md') ? 'text/markdown; charset=utf-8' : undefined);
    queue(key, contents);
  }

  // Reserve URLs in source order so upload timing cannot change the revision.
  // Translated bundles may share one physical file at several public paths.
  const bySource = new Map<string, Publication['files'][string][]>();
  function addAsset(asset: ContentAsset, bundleType?: string) {
    const destinations = bySource.get(asset.source) ?? [];
    destinations.push(addFile(asset.path, '', bundleType));
    bySource.set(asset.source, destinations);
  }
  // Authored bundles can contain stylesheets and modules. Keep the narrower
  // media allowlist for uploads, even if they have the same name or bytes.
  for (const asset of site.assets) addAsset(asset, lookup(asset.source));
  for (const asset of media) addAsset(asset);
  const routes = routeHashes(site, snapshot, staticPaths);
  for (const [source, destinations] of bySource) {
    writes.push(async () => {
      const bytes = await readFile(source);
      const key = 'files/' + digest(bytes);
      for (const destination of destinations) destination.key = key;
      if (!needsUpload(key)) return;
      const contents = bytes.buffer instanceof ArrayBuffer && bytes.byteLength === bytes.buffer.byteLength
        ? bytes.buffer : Uint8Array.from(bytes).buffer;
      await store.set(key, contents);
      uploaded++;
    });
  }

  // A worker owns the buffer until its upload finishes. Stop assigning work
  // after a failure and drain active uploads before a caller can retry.
  let position = 0;
  async function upload() {
    while (position < writes.length) {
      const write = writes[position++];
      await write();
    }
  }
  const workers = Array.from({ length: Math.min(4, writes.length) }, upload);
  try {
    await Promise.all(workers);
  } catch (error) {
    position = writes.length;
    await Promise.allSettled(workers);
    throw error;
  }
  for (const [url, file] of Object.entries(snapshot.files)) {
    routes[url] = file.key + ':' + file.contentType;
  }
  const index = JSON.stringify(snapshot);
  const revision = digest(index);
  const changed = previous?.revision !== revision;
  const documents = Object.fromEntries(snapshot.documents.map(({ relativePath, lang, url }) => [
    relativePath, { lang, url },
  ]));
  const pending = new Set(previous?.pending);
  if (previous && (changed || templateChanged) && invalidate) {
    for (const url of new Set([...Object.keys(previous.routes), ...Object.keys(routes)])) {
      if (previous.routes[url] !== routes[url] || (templateChanged && !snapshot.files[url])) pending.add(url);
    }
    // Sidebars and recommendations can repeat a withdrawn document on any
    // page in its language, even if another document takes over the same URL.
    const withdrawnLanguages = new Set<string>();
    for (const [source, before] of Object.entries(previous.documents ?? {})) {
      const after = documents[source];
      if (after?.lang !== before.lang || after.url !== before.url) withdrawnLanguages.add(before.lang);
    }
    if (!previous.documents || withdrawnLanguages.size) {
      for (const route of pageRoutes(site)) {
        if (route.redirect || route.shortLink) continue;
        if (!previous.documents || withdrawnLanguages.has(route.lang)) pending.add(pathname(route.path));
      }
    }
  }
  // An older publisher may have queued paths the adapter cannot purge.
  // Filter the combined queue even when retrying an unchanged revision.
  const paths = [...pending];
  const targets = invalidate && isCacheable ? paths.filter(isCacheable) : paths;
  const next: PublishState = { revision, renderer: template, objects: [...objects], routes, documents, pending: targets };
  if (changed) await store.set('indexes/' + revision, index);
  if (changed || templateChanged || targets.length !== paths.length) {
    await store.set('publish-state', JSON.stringify(next));
  }
  if (active !== revision) await store.set('current', revision);
  // Keep the invalidation list until the CDN confirms it. A retry can finish
  // after a failed purge or pointer write without uploading the content again.
  if (invalidate && targets.length) {
    const batchSize = invalidateBatchSize ?? targets.length;
    for (let start = 0; start < targets.length; start += batchSize) {
      try {
        await invalidate(targets.slice(start, start + batchSize));
      } catch (error) {
        // Save progress only on failure to avoid a Blob write per batch.
        if (start > 0) await store.set('publish-state', JSON.stringify({ ...next, pending: targets.slice(start) }));
        throw error;
      }
    }
    await store.set('publish-state', JSON.stringify({ ...next, pending: [] }));
  }
  return { revision, rendered, uploaded, invalidated: invalidate ? targets.length : 0 };
}
