import { pageAt } from '../lib/route-index';
import { buildReferenceIndex } from '../lib/queries';
import type { Document, Site } from '../lib/types';

export type ReadObject = (key: string) => Promise<string | ArrayBuffer | ReadableStream<Uint8Array> | null>;

export interface Publication {
  format: 1;
  settings: Pick<Site, 'config' | 'localizedData' | 'languages' | 'defaultLanguage'>;
  publication: NonNullable<Site['publication']>;
  documents: (Omit<Document, 'translations' | 'assets'> & { translations: string[]; bodyKey?: string })[];
  files: Record<string, { key: string; contentType: string }>;
}

function restore(snapshot: Publication) {
  if (snapshot.format !== 1) throw new Error('Unsupported WonderShine publication');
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

export function createReader(read: ReadObject) {
  // Share pending reads, never a consumed response stream or a stale pointer.
  const pending = new Map<string, Promise<string>>();
  let latest: { revision: string; snapshot: ReturnType<typeof restore> } | undefined;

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

  async function current() {
    const revision = await text('current');
    if (!/^[a-f0-9]{64}$/.test(revision)) throw new Error('Invalid publication pointer');
    if (latest?.revision === revision) return latest.snapshot;
    const serialized = await text('indexes/' + revision);
    // A concurrent request may have decoded this same index.
    if (latest?.revision !== revision) latest = { revision, snapshot: restore(JSON.parse(serialized)) };
    return latest.snapshot;
  }

  return async function resolvePage(pathname: string) {
    const { site, files, bodyKeys } = await current();
    const file = Object.hasOwn(files, pathname) ? files[pathname] : undefined;
    if (file) {
      const contents = await read(file.key);
      if (contents == null) throw new Error('Published file unavailable');
      const response = new Response(contents, { headers: {
        'Content-Type': file.contentType,
        'X-Content-Type-Options': 'nosniff',
      } });
      return { site, response };
    }
    const route = pageAt(site, pathname);
    if (!route?.document || route.redirect) return { site, route };
    const bodyKey = bodyKeys.get(route.document.relativePath);
    if (!bodyKey) return { site, route };
    // The shared route holds a preview. Only this request needs the full article.
    const body = JSON.parse(await text(bodyKey));
    return { site, route: { ...route, document: { ...route.document, ...body } } };
  };
}
