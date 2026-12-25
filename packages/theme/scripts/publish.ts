import { lstat, readFile } from 'node:fs/promises';
import path from 'node:path';
import { walk } from '../src/lib/content';
import { feeds, renderFeed } from '../src/lib/feeds';
import { localeHome } from '../src/lib/locale';
import { activeMilliseconds, articleList, articleListPath, articleNeighbors, hasMathMarkup, plain } from '../src/lib/queries';
import { pageRoutes } from '../src/lib/route-index';
import { renderRobots } from '../src/lib/robots';
import { renderSitemap } from '../src/lib/sitemap';
import type { Publication } from '../src/runtime/reader';
import type { ContentAsset, Document, Site } from '../src/lib/types';
import { digest, publicContent, publicationSettings } from './publication-content';

export interface PublishOptions {
  root?: string;
  store: {
    get(key: string): Promise<string | null>;
    set(key: string, value: string | ArrayBuffer): Promise<unknown>;
  };
  invalidate?: (paths: string[]) => Promise<void>;
}

// Only the publisher needs the previous hashes and outstanding invalidations.
interface PublishState {
  revision: string;
  objects: string[];
  routes: Record<string, string>;
  pending: string[];
}

const contentTypes: Record<string, string> = {
  '.avif': 'image/avif', '.gif': 'image/gif', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp4': 'video/mp4',
  '.webm': 'video/webm', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
};

async function uploads(root: string): Promise<ContentAsset[]> {
  const publicRoot = path.join(root, 'public');
  const directory = path.join(publicRoot, 'uploads');
  try {
    if (!(await lstat(publicRoot)).isDirectory() || !(await lstat(directory)).isDirectory()) return [];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  return (await walk(directory)).map(source => ({
    source, path: '/' + path.relative(publicRoot, source).split(path.sep).join('/'),
  }));
}

function pathname(value: string) {
  if (!value.startsWith('/') || value.startsWith('//') || /[?#\\]|%2f|%5c/i.test(value)) {
    throw new Error('Invalid publication path ' + value);
  }
  return new URL(value, 'https://site.invalid').pathname;
}

function routeHashes(site: Site, snapshot: Publication) {
  const settings = digest(JSON.stringify([snapshot.settings, snapshot.publication]));
  const hashes = new Map<string, string>();
  const byLanguage = new Map<string, string[]>();
  for (const document of snapshot.documents) {
    const hash = digest(JSON.stringify(document));
    hashes.set(document.relativePath, hash);
    const language = byLanguage.get(document.lang) ?? [];
    language.push(hash);
    byLanguage.set(document.lang, language);
  }
  const content = (document?: Document) => document && hashes.get(document.relativePath);
  const routes: Record<string, string> = {};
  for (const { document, items, ...route } of pageRoutes(site)) {
    const url = pathname(route.path);
    if (routes[url] || snapshot.files[url]) throw new Error('Duplicate publication path ' + url);
    const neighbors = document?.kind === 'article' ? articleNeighbors(site, document) : undefined;
    const citations = document && site.referenceIndex?.threadsByArticle.get(document.relativePath);
    // Home includes recent threads and curated posts outside its paginated list.
    const home = route.path === localeHome(route.lang, site);
    const dependencies = [
      settings, route, content(document), items?.map(content), citations?.map(content),
      neighbors?.newer?.url, neighbors?.older?.url, document?.translations.map(other => other.url),
      home ? byLanguage.get(route.lang) : undefined,
    ];
    routes[url] = digest(JSON.stringify(dependencies));
  }
  return routes;
}

function generatedFiles(site: Site) {
  const robots = renderRobots(site, pageRoutes(site));
  const files: [string, string][] = [
    ['/sitemap.xml', renderSitemap(site)], ['/robots.txt', robots], ['/robot.txt', robots],
  ];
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
export async function publishSite({ root = process.cwd(), store, invalidate }: PublishOptions) {
  const { site, visible, rendered } = await publicContent(path.resolve(root));
  const { config, localizedData, languages, defaultLanguage } = site;
  const [publication, state, active, media] = await Promise.all([
    publicationSettings(site), store.get('publish-state'), store.get('current'), uploads(site.root),
  ]);
  // Use the public view before computing feeds, page lists and neighbors.
  // All three can now reuse the same language and taxonomy indexes.
  site.publication = publication;
  const snapshot: Publication = {
    format: 1, settings: { config, localizedData, languages, defaultLanguage },
    publication, documents: [], files: {},
  };
  const previous: PublishState | null = state ? JSON.parse(state) : null;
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
      snapshot.documents.push({ ...entry, bodyKey, html: plain(html).slice(0, 300), toc: [] });
    } else {
      snapshot.documents.push({ ...entry, html, excerpt, toc });
    }
  }

  function addFile(url: string, key: string) {
    const name = pathname(url);
    if (snapshot.files[name]) throw new Error('Duplicate published file ' + name);
    const contentType = contentTypes[path.extname(name).toLowerCase()] ?? 'application/octet-stream';
    const file = { key, contentType };
    snapshot.files[name] = file;
    return file;
  }
  for (const [url, contents] of generatedFiles(site)) {
    const key = 'files/' + digest(contents);
    addFile(url, key);
    queue(key, contents);
  }

  // Reserve URLs in source order so upload timing cannot change the revision.
  // Translated bundles may share one physical file at several public paths.
  const bySource = new Map<string, Publication['files'][string][]>();
  for (const asset of [...site.assets, ...media]) {
    const destinations = bySource.get(asset.source) ?? [];
    destinations.push(addFile(asset.path, ''));
    bySource.set(asset.source, destinations);
  }
  const routes = routeHashes(site, snapshot);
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
  for (const [url, file] of Object.entries(snapshot.files)) routes[url] = file.key;
  const index = JSON.stringify(snapshot);
  const revision = digest(index);
  const pending = new Set(previous?.pending);
  if (previous && invalidate) {
    for (const url of new Set([...Object.keys(previous.routes), ...Object.keys(routes)])) {
      if (previous.routes[url] !== routes[url]) pending.add(url);
    }
  }
  const changed = previous?.revision !== revision;
  const next: PublishState = { revision, objects: [...objects], routes, pending: [...pending] };
  if (changed) {
    await store.set('indexes/' + revision, index);
    await store.set('publish-state', JSON.stringify(next));
  }
  if (active !== revision) await store.set('current', revision);
  // Keep the invalidation list until the CDN confirms it. A retry can finish
  // after a failed purge or pointer write without uploading the content again.
  if (invalidate && pending.size) {
    await invalidate([...pending]);
    await store.set('publish-state', JSON.stringify({ ...next, pending: [] }));
  }
  return { revision, rendered, uploaded, invalidated: invalidate ? pending.size : 0 };
}
