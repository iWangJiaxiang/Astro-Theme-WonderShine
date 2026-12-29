import { parse } from 'smol-toml';
import { isLibraryItem } from '../shared/library.js';
import type { Repository } from '../shared/repository.js';
import type { ArticleSummary } from '../shared/types.js';
import { isPublicRoot } from '../shared/site-address.mjs';
import { isPublishedContent } from '../src/thread-detail.js';
import { getValue } from './content.js';

// Read only Studio's normal repository files. Never visit user-provided links,
// execute repository scripts, or send config and unpublished titles to a provider.
export async function reviewLaunch(repository: Repository, articles: ArticleSummary[]) {
  const [configFile, dataFile, manifest, lock] = await Promise.all([
    repository.read('config.toml'), repository.read('data.toml'),
    repository.read('package.json'), repository.read('package-lock.json'),
  ]);
  const config = parse(configFile?.text || '');
  const data = parse(dataFile?.text || '');
  const activity = getValue(config, 'extra.activity.enable') !== false;
  const now = Date.now();
  const published = articles.filter(article =>
    isPublishedContent(article, now, String(config.timezone || 'UTC')) &&
    (activity || !['thread', 'topic'].includes(article.kind)),
  );
  const publicPaths = new Set(['/', '/articles/', '/collections/']);
  if (activity) {
    publicPaths.add('/threads/');
    publicPaths.add('/topics/');
    publicPaths.add('/timeline/');
  }
  for (const article of published) {
    if (article.publicPath) publicPaths.add(article.publicPath);
  }
  let links = 0;
  let unchecked = 0;
  function checkMenus(entries: unknown) {
    if (!Array.isArray(entries)) return;
    for (const item of entries) {
      if (!item || typeof item !== 'object') continue;
      checkMenus(item.menus);
      if (typeof item.href !== 'string' || !item.href.trim()) continue;
      links++;
      const path = item.href.split(/[?#]/)[0];
      if (!publicPaths.has(path.replace(/\/+$/, '') + '/') || !path.startsWith('/')) unchecked++;
    }
  }
  for (const group of ['nav_menu', 'nav_left_menu', 'footer_menu']) checkMenus(getValue(data, 'menu.' + group));
  const siteInfo = [config.title, config.author].every(value => typeof value === 'string' && value.trim());
  const sampleContact = /(?:@|\/\/|\.)example\.(?:com|org|net)\b|@xxx\.com\b/i.test(JSON.stringify([config.extra, data.menu]));
  return {
    siteInfo, links, unchecked, sampleContact,
    address: isPublicRoot(config.base_url) ? String(config.base_url) : '',
    dependencies: !manifest ? 'no-package' : lock ? 'locked' : 'no-lock',
    publicArticles: published.filter(article => article.kind === 'article' && isLibraryItem(article)).length,
    drafts: articles.filter(article => article.draft).length,
    errors: articles.filter(article => article.error).length,
  };
}

export type LaunchReview = Awaited<ReturnType<typeof reviewLaunch>>;
