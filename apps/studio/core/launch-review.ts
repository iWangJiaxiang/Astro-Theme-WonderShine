import { parse } from 'smol-toml';
import { isLibraryItem } from '../shared/library.js';
import type { Repository } from '../shared/repository.js';
import type { ArticleSummary } from '../shared/types.js';
import { isPublicRoot } from '../shared/site-address.mjs';
import { isPublishedContent } from '../src/thread-detail.js';
import { getValue } from './content.js';
import { legacySocialDirectory } from './social-settings.js';
import { socialDirectory } from '../../../packages/theme/src/lib/social.js';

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
  const publicPaths = new Set(['/']);
  for (const article of published) {
    if (article.publicPath) publicPaths.add(article.publicPath);
    for (const alias of article.aliases ?? []) publicPaths.add(alias);
  }
  let links = 0;
  const uncheckedLinks: { field: string; names: string[]; address: string }[] = [];
  function checkMenus(entries: unknown, field: string, parents: string[]) {
    if (!Array.isArray(entries)) return;
    for (const [index, item] of entries.entries()) {
      if (!item || typeof item !== 'object') continue;
      const location = field + '.' + index;
      const names = typeof item.name === 'string' && item.name.trim() ? [...parents, item.name] : parents;
      checkMenus(item.menus, location + '.menus', names);
      const key = typeof item.href === 'string' ? 'href' : 'url';
      const address = item[key];
      if (typeof address !== 'string' || !address.trim()) continue;
      links++;
      const path = address.split(/[?#]/)[0];
      if (!publicPaths.has(path.replace(/\/+$/, '') + '/') || !path.startsWith('/')) {
        uncheckedLinks.push({ field: location + '.' + key, names, address });
      }
    }
  }
  for (const group of ['menu.nav_menu', 'menu.nav_left_menu', 'menu.footer_menu']) {
    checkMenus(getValue(data, group), group, []);
  }
  const siteInfo = [config.title, config.author].every(value => typeof value === 'string' && value.trim());
  // Inspect the same addresses that the editor shows. Menus have their own
  // review above, and a URL in unrelated settings is not a contact address.
  const sampleAddress = /(?:@|\/\/|\.)example\.(?:com|org|net)\b|@xxx\.com\b/i;
  const sampleEmail = sampleAddress.test(String(getValue(config, 'extra.site.email') ?? ''));
  const directory = socialDirectory(config) ?? legacySocialDirectory(config);
  const sampleSocialLinks = directory.links
    .filter(link => sampleAddress.test(link?.url ?? ''))
    .map(({ id, name, url }) => ({ id, name, url }));
  const sampleSocial = sampleSocialLinks.length > 0;
  return {
    siteInfo, links, unchecked: uncheckedLinks.length, uncheckedLinks,
    sampleContact: sampleEmail || sampleSocial, sampleEmail, sampleSocial, sampleSocialLinks,
    address: isPublicRoot(config.base_url) ? String(config.base_url) : '',
    dependencies: !manifest ? 'no-package' : lock ? 'locked' : 'no-lock',
    publicArticles: published.filter(article => article.kind === 'article' && isLibraryItem(article)).length,
    drafts: articles.filter(article => article.draft).length,
    errors: articles.filter(article => article.error).length,
  };
}

export type LaunchReview = Awaited<ReturnType<typeof reviewLaunch>>;
