import { createHash } from 'node:crypto';
import { lstatSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parse } from 'smol-toml';
import { readSiteIndex, renderSite } from '../src/lib/content';
import { readFriends } from '../src/lib/friends';
import { ardManifestPath, geoEnabled } from '../src/lib/geo-paths';
import { renderMarkdown } from '../src/lib/markdown';
import { pageRoutes } from '../src/lib/route-index';
import { equipmentImagePattern, themePath } from '../src/lib/theme-paths';
import type { EquipmentGroup } from '../src/components/special/types';
import type { Site } from '../src/lib/types';

export function digest(value: string | Uint8Array) {
  return createHash('sha256').update(value).digest('hex');
}

interface CachedBody {
  result: ReturnType<typeof renderMarkdown>;
  links: [string, string][];
}

async function cachedBodies(filename: string): Promise<Record<string, CachedBody>> {
  try {
    return JSON.parse(await readFile(filename, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
    return {};
  }
}

export async function publicContent(root: string) {
  const index = await readSiteIndex({ root });
  const { site, publicSources } = index;
  index.visible = index.visible.filter(document => publicSources.has(document.relativePath));
  for (const document of index.visible) {
    document.translations = document.translations.filter(other => publicSources.has(other.relativePath));
  }
  site.documents = index.visible.filter(document => document.kind !== 'section');
  // Keep sections for explicitly enabled feeds and the public chapter hierarchy.
  const cacheFile = path.join(root, '.astro/wondershine/markdown.json');
  const previous = await cachedBodies(cacheFile);
  const next: Record<string, CachedBody> = {};
  const theme = JSON.parse(await readFile(themePath('package.json'), 'utf8'));
  const renderer = digest(JSON.stringify([1, theme.version, site.config]));
  let rendered = 0;
  renderSite(index, (body, context) => {
    const { relativePath, path, lang, layout } = context.document;
    const key = digest(JSON.stringify([renderer, relativePath, path, lang, layout, context.insertAnchorLinks, context.wechatPage, body]));
    const cached = previous[key];
    if (cached && cached.links.every(([source, target]) => context.documentsBySource.get(source)?.path === target)) {
      for (const [source] of cached.links) context.referencedSources?.add(source);
      next[key] = cached;
      return cached.result;
    }
    // Images belong to the publication. Never link to local SSG variants.
    const result = renderMarkdown(body, { ...context, root: undefined });
    const links: [string, string][] = [];
    for (const source of context.referencedSources ?? []) {
      links.push([source, context.documentsBySource.get(source)!.path]);
    }
    next[key] = { result, links };
    rendered++;
    return result;
  });
  if (rendered || Object.keys(previous).length !== index.visible.length) {
    await mkdir(path.dirname(cacheFile), { recursive: true });
    await writeFile(cacheFile, JSON.stringify(next));
  }
  return { site, visible: index.visible, rendered, renderer };
}

// SSG renders EquipmentImage during the build. In server mode a data-only
// edit can reference a missing import long after the template was built.
function checkEquipmentImages(site: Site, language: string) {
  const groups: EquipmentGroup[] = site.localizedData[language].equipment?.groups ?? [];
  for (const { img } of groups.flatMap(group => group.items ?? [])) {
    if (!img) continue;
    const matchesImport = typeof img === 'string' && path.posix.normalize(img) === img
      && path.posix.matchesGlob(img.toLowerCase(), equipmentImagePattern);
    if (!matchesImport || !lstatSync(path.join(site.root, img), { throwIfNoEntry: false })?.isFile()) {
      throw new Error(`Equipment image "${img}" not found for ${language}. Check src/assets/equipments/ and deploy the image first.`);
    }
  }
}

export async function publicationSettings(site: Site) {
  const publication: NonNullable<Site['publication']> = {
    hasGeo: geoEnabled(site), ardManifest: ardManifestPath(site),
    catalogs: {}, customCatalogs: {}, friends: {},
  };
  const paths = site.config.extra.i18n ?? {};
  for (const kind of ['theme', 'activity']) {
    const bundled = parse(await readFile(themePath('locales', kind + '.toml'), 'utf8'));
    const override = kind === 'theme' ? paths.catalog_path : paths.activity_catalog_path;
    publication.catalogs[kind] = bundled;
    if (override && publication.customCatalogs) {
      publication.customCatalogs[kind] = parse(await readFile(path.resolve(site.root, override), 'utf8'));
    }
  }
  const equipmentLanguages = new Set(pageRoutes(site)
    .filter(route => route.type === 'equipment' && !route.redirect)
    .map(route => route.lang));
  for (const lang of site.languages) {
    if (equipmentLanguages.has(lang)) checkEquipmentImages(site, lang);
    const friends = readFriends(site.root, lang);
    if (friends) publication.friends[lang] = friends;
  }
  return publication;
}
