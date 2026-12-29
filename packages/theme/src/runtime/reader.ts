import { pageAt } from '../lib/route-index';
import { buildReferenceIndex } from '../lib/queries';
import type { Document, Site } from '../lib/types';

export type ReadObject = (key: string) => Promise<string | ArrayBuffer | ReadableStream<Uint8Array> | null>;

export interface Publication {
  format: 1;
  settings: Pick<Site, 'config' | 'localizedData' | 'languages' | 'defaultLanguage' | 'personalityImages'>;
  publication: NonNullable<Site['publication']>;
  documents: (Omit<Document, 'translations' | 'assets'> & { translations: string[]; bodyKey?: string })[];
  files: Record<string, { key: string; contentType: string }>;
}

function restore(snapshot: Publication) {
  const { settings, publication, documents, files } = snapshot;
  const bySource = new Map<string, Document>();
  const bodyKeys = new Map<string, string>();
  for (const { translations, bodyKey, ...document } of documents) {
    bySource.set(document.relativePath, { ...document, assets: [], translations: [] });
    if (bodyKey) bodyKeys.set(document.relativePath, bodyKey);
  }
  for (const document of documents) {
    const target = bySource.get(document.relativePath)!;
    target.translations = document.translations.map(source => bySource.get(source)!);
  }
  const all = [...bySource.values()];
  const site: Site = {
    ...settings, publication, root: '', assets: [],
    data: settings.localizedData[settings.defaultLanguage],
    documents: all.filter(document => document.kind !== 'section'),
    sections: all.filter(document => document.kind === 'section'),
  };
  if (site.config.extra.activity?.enable) {
    site.referenceIndex = buildReferenceIndex(site, bySource, new Set(bySource.keys()));
  }
  return { site, bodyKeys, files };
}

type Revision = {
  revision: string;
  data: { raw: Publication; files: Publication['files'] } | ReturnType<typeof restore>;
};
type ArticleBody = Pick<Document, 'html' | 'excerpt' | 'toc'>;

export function createReader(read: ReadObject) {
  // Share pending reads, never a consumed response stream or a stale pointer.
  const pending = new Map<string, Promise<string>>();
  const bodies = new Map<string, ArticleBody>();
  let latest: Revision | undefined;

  function text(key: string) {
    const existing = pending.get(key);
    if (existing) return existing;
    const request = read(key).then(value => {
      if (typeof value !== 'string') throw new Error('Publication object unavailable');
      return value;
    }).finally(() => pending.delete(key));
    pending.set(key, request);
    return request;
  }

  async function current(): Promise<Revision> {
    const revision = await text('current');
    if (!/^[a-f0-9]{64}$/.test(revision)) throw new Error('Invalid publication pointer');
    if (latest?.revision === revision) return latest;
    const serialized = await text('indexes/' + revision);
    // A concurrent request may have decoded this same index.
    if (latest?.revision !== revision) {
      const raw: Publication = JSON.parse(serialized);
      if (raw.format !== 1) throw new Error('Unsupported WonderShine publication');
      latest = { revision, data: { raw, files: raw.files } };
    }
    return latest;
  }

  async function articleBody(key: string) {
    // Keys include the content digest. A new version cannot reuse an old body.
    const cached = bodies.get(key);
    if (cached) return cached;
    const serialized = await text(key);
    // Concurrent requests shared the read. Reuse the first decoded body too.
    const shared = bodies.get(key);
    if (shared) return shared;
    const body: ArticleBody = JSON.parse(serialized);
    if (serialized.length <= 64 * 1024) {
      if (bodies.size >= 8) bodies.delete(bodies.keys().next().value!);
      bodies.set(key, body);
    }
    return body;
  }

  return async function resolvePage(pathname: string, request: Request) {
    const version = await current();
    const { files } = version.data;
    const file = Object.hasOwn(files, pathname) ? files[pathname] : undefined;
    if (file) {
      const tag = '"' + file.key + ':' + encodeURIComponent(file.contentType) + '"';
      const headers = {
        'Content-Type': file.contentType,
        'X-Content-Type-Options': 'nosniff',
        'ETag': 'W/' + tag,
      };
      const tags = request.headers.get('if-none-match')?.split(',').map(value => value.trim().replace(/^W\//, ''));
      if (tags?.includes(tag) || tags?.includes('*')) return new Response(null, { status: 304, headers });
      if (request.method === 'HEAD') return new Response(null, { headers });
      const contents = await read(file.key);
      if (contents == null) throw new Error('Published file unavailable');
      return new Response(contents, { headers });
    }
    // A cold request for an image or feed needs no page or reference indexes.
    if ('raw' in version.data) version.data = restore(version.data.raw);
    const { site, bodyKeys } = version.data;
    const route = pageAt(site, pathname);
    if (!route || route.redirect || pathname !== new URL(route.path, site.config.base_url).pathname) {
      return { site, route };
    }
    if (request.method === 'HEAD') {
      return new Response(null, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }
    const bodyKey = route.document && bodyKeys.get(route.document.relativePath);
    if (!route.document || !bodyKey) return { site, route };
    // The shared route holds a preview. Only this request needs the full article.
    const body = await articleBody(bodyKey);
    return { site, route: { ...route, document: { ...route.document, ...body } } };
  };
}
