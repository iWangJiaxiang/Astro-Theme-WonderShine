import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { copyBrowserAssets } from './browser-assets';
import { readSiteIndex, siteSettings, localeConfig } from '../src/lib/content';
import { saveBuildIndex } from '../src/lib/build-index';
import { articleList, articleListPath } from '../src/lib/queries';
import { shortLinkTracking } from '../src/lib/analytics';
import { promotionSettings, shortLinkRoutes } from '../src/lib/promotion';
import { ardPath } from '../src/lib/geo-paths';
import { robotsPaths } from '../src/lib/robots';
import type { Site } from '../src/lib/types';
import { prepareResponsiveImages, publishImageManifest } from './responsive-images';

import { themePath } from '../src/lib/theme-paths';
const inside = (parent: string, child: string) => child === parent || child.startsWith(parent + path.sep);

export function assetSourceDirectories(root: string) {
  return [themePath('assets'), path.resolve(root, 'static'), path.resolve(root, 'public')];
}
export function siteConfigurationFiles(root: string, ...catalogPaths: (string | undefined)[]): string[] {
  return [path.join(root, 'config.toml'), path.join(root, 'compatibility/heading-aliases.json'), themePath('defaults/config.toml'),
    themePath('locales/theme.toml'), themePath('locales/activity.toml'), ...catalogPaths.flatMap(file => file ? [path.resolve(root, file)] : [])];
}

/** Filesystem inputs are outside Astro's module graph, so dev must watch them explicitly. */
export function isSiteInput(filename: string, root: string, ...catalogPaths: (string | undefined)[]): boolean {
  const absolute = path.resolve(filename);
  if (siteConfigurationFiles(root, ...catalogPaths).includes(absolute)) return true;
  if ([path.resolve(root, 'content'), ...assetSourceDirectories(root)].some(source => inside(source, absolute))) return true;
  return path.dirname(absolute) === path.resolve(root) && /^(?:config\.toml|data(?:\.[^.]+)?\.toml|_headers|_redirects)$/.test(path.basename(absolute));
}

async function optionalSourceStat(filename: string) {
  try {
    return await fs.lstat(filename);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

function webManifest(site: Pick<Site, 'config'>) {
  const language = site.config.default_language || 'en';
  const config = localeConfig(site, language);
  const name = config.title || config.author || 'WonderShine';
  const byline = language.startsWith('zh') ? `作者：${config.author}` : `By ${config.author}`;
  const description = [config.author && byline, config.description].filter(Boolean).join(' — ');
  const logo = config.extra.site.logo || '/img/logo.svg';
  const icon = /\.svg(?:[?#]|$)/i.test(logo)
    ? { src: logo, sizes: 'any', type: 'image/svg+xml' }
    : { src: logo };

  return {
    name,
    short_name: name,
    description,
    lang: language,
    start_url: '/',
    display: 'standalone',
    background_color: '#fff',
    theme_color: config.extra.style.theme_light_skin,
    icons: [icon],
  };
}

// Hash the prepared files so site overrides keep their precedence. Keep the
// original paths available for existing links and relative URLs inside CSS.
async function publishStylesheets(staging: string) {
  const stylesheets: Record<string, string> = {};
  for (const directory of ['css', 'dist/css', 'icon']) {
    const source = themePath('assets', directory);
    for (const name of await fs.readdir(source)) {
      if (!name.endsWith('.css')) continue;
      const file = path.join(staging, directory, name);
      const content = await fs.readFile(file);
      const digest = createHash('sha256').update(content).digest('hex').slice(0, 16);
      const versioned = path.basename(name, '.css') + '.' + digest + '.css';
      await fs.writeFile(path.join(staging, directory, versioned), content);
      stylesheets['/' + directory + '/' + name] = '/' + directory + '/' + versioned;
    }
  }
  return stylesheets;
}

/** Prepare only static resources; Astro owns all page generation. */
export async function prepareAssets(root: string, destination: string, options: { server?: boolean; buildId?: string } = {}) {
  root = path.resolve(root);
  destination = path.resolve(destination);
  // Content in a server deployment is served from a separate publication.
  // Never let a deployment-time copy of an attachment shadow a later change.
  const index = options.server ? undefined : await readSiteIndex({ root });
  const site = index?.site ?? { ...await siteSettings(root), assets: [] };
  const sources = assetSourceDirectories(root);
  if (inside(destination, root) || [path.join(root, 'content'), ...sources].some(source => inside(source, destination) || inside(destination, source))) {
    throw new Error('Generated assets must be outside source directories');
  }
  const staging = destination + `.staging-${randomUUID()}`;
  const previous = destination + `.previous-${randomUUID()}`;
  let movedPrevious = false;
  await fs.mkdir(staging, { recursive: true });
  try {
    await copyBrowserAssets(staging);
    // A site can replace the generated default through static/ or public/.
    await fs.writeFile(path.join(staging, 'manifest.json'), JSON.stringify(webManifest(site), null, 2) + '\n');
    for (const source of sources) {
      if ((await optionalSourceStat(source))?.isDirectory()) {
        const uploads = path.join(root, 'public/uploads');
        const manifest = path.join(source, ardPath);
        const wellKnown = path.dirname(manifest);
        await fs.cp(source, staging, { recursive: true, filter: async file => {
          if (options.server && file === uploads) return false;
          // Only the authored ARD manifest may pass through this hidden directory.
          if (file === wellKnown) return (await fs.lstat(file)).isDirectory();
          if (path.dirname(file) === wellKnown) return file === manifest && (await fs.lstat(file)).isFile();
          return !path.basename(file).startsWith('.') && !(await fs.lstat(file)).isSymbolicLink();
        } });
      }
    }
    for (const asset of site.assets) {
      const target = path.resolve(staging, '.' + asset.path);
      if (!target.startsWith(staging + path.sep)) throw new Error(`Unsafe asset path: ${asset.path}`);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.copyFile(asset.source, target);
    }
    for (const url of robotsPaths) {
      if ((await optionalSourceStat(path.join(staging, url)))?.isFile()) {
        console.warn(`[WonderShine] A custom file overrides ${url}. Check its crawl and AI training rules separately.`);
      }
    }
    // Keep the full list of post URLs out of every static page.
    if (index) {
      for (const lang of index.site.languages) {
        const target = path.join(staging, articleListPath(lang));
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.writeFile(target, articleList(index.site, lang), { flag: 'wx' });
      }
    }
    for (const name of ['_headers', '_redirects']) {
      const source = path.join(root, name);
      const stat = await optionalSourceStat(source);
      if (!stat || stat.isSymbolicLink()) continue;
      if (!stat.isFile()) throw new Error(`Expected a regular file at ${source}`);
      await fs.copyFile(source, path.join(staging, name));
    }
    // Static hosts that understand _redirects can respond before loading the HTML fallback.
    // Forwarding selected request parameters requires a runtime, so keep it on the page.
    if (index?.site.data.shortlinks) {
      const settings = promotionSettings(index.site.data.shortlinks);
      const rules: string[] = [];
      if (!shortLinkTracking(index.site)) {
        for (const target of shortLinkRoutes(settings, site.config.base_url)) {
          if (target.forward.length) continue;
          rules.push(target.path + ' ' + target.destination + ' 302');
        }
      }
      if (rules.length) {
        await fs.appendFile(path.join(staging, '_redirects'), '\n' + rules.join('\n') + '\n');
      }
      if (settings.links.some(link => link.enabled)) {
        await fs.appendFile(path.join(staging, '_headers'), '\n/s/*\n  Cache-Control: no-store\n');
      }
    }
    const stylesheets = await publishStylesheets(staging);
    const images = options.server ? undefined : await prepareResponsiveImages(root, staging, {
      avif: site.config.extra?.other?.avif_enable !== false,
    });
    if (images) await publishImageManifest(root, images, path.join(staging, '_images/manifest.json'));
    // Publish a complete snapshot only after all reads succeed, including deletions.
    await fs.rename(destination, previous).then(() => { movedPrevious = true; }).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
    });
    try { await fs.rename(staging, destination); }
    catch (error) { if (movedPrevious) await fs.rename(previous, destination); throw error; }
    if (movedPrevious) await fs.rm(previous, { recursive: true, force: true });
    if (images) await publishImageManifest(root, images);
    if (index && options.buildId) saveBuildIndex(options.buildId, index);
    return stylesheets;
  } finally {
    await fs.rm(staging, { recursive: true, force: true });
  }
}
