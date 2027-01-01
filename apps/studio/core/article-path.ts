import { promotionSettings, shortLinkRoutes, type Promotion, type StoredPromotion } from '../../../packages/theme/src/lib/promotion.js';
import { parse } from 'smol-toml';
import { aliasPath, canonicalPath } from '../../../packages/theme/src/lib/content-paths.js';
import { createContentSummaryContext, projectContentSummaries, readContentSummaryFacts, updateContentSummaryFacts, type ContentSummaryContext } from './content-summary.js';
import { calendarDay } from '../../../packages/theme/src/lib/date-display.js';
import { normalizedDate } from '../../../packages/theme/src/lib/date-parts.js';
import { slugify } from '../../../packages/theme/src/lib/slugify.js';
import { articleBundle, localizedArticlePath } from '../../../packages/theme/src/lib/article-paths.js';
import { articleSlugOccupied, validArticleSlug } from '../shared/library.js';
import { translationLocation } from '../shared/translation.js';
import type { ContentLanguages, Json } from '../shared/types.js';
import { patchToml, removeTomlFields, splitDocument } from './content.js';
import type { Repository, RepositoryWrite } from '../shared/repository.js';
import { StudioError } from './errors.js';
import { listRepositoryText } from './repository-text.js';

const alphabet = 'abcdefghijklmnopqrstuvwxyz';

export async function generateArticlePath(repository: Repository, date: string, timeZone?: string): Promise<string> {
  const day = calendarDay(normalizedDate(date), timeZone);
  if (!day) throw new StudioError(400, '请选择有效的日期和时间');

  // Only scan when assigning a path. Also reserve URLs used by aliases and drafts.
  const documents = await listRepositoryText(repository);
  for (let attempt = 0; attempt < 10; attempt++) {
    const randomValues = crypto.getRandomValues(new Uint32Array(5));
    let suffix = '';
    for (const value of randomValues) {
      suffix += alphabet[value % alphabet.length];
    }
    const candidate = day + '-' + suffix;
    if (!documents.some(document => document.text.includes(candidate))) return candidate;
  }
  throw new StudioError(409, '未能生成可用的文章路径，请重试或手动填写路径');
}

// An explicit front-matter path already includes the language prefix.
// Only the default-language document owns the editable slug.
export async function articleRoutes(
  repository: Repository,
  path: string,
  requestedSlug: unknown,
  languages: ContentLanguages,
) {
  const bundle = articleBundle(path)!;
  const { defaultLanguage } = languages;
  const { sourceLanguage, translationKey } = translationLocation(path, defaultLanguage, languages);
  const isDefault = sourceLanguage === defaultLanguage;
  const source = await repository.read(translationKey);
  const metadata = source && splitDocument(source.text).metadata;
  const previousSlug = metadata?.slug ?? articleBundle(translationKey, metadata?.path)?.slug;
  const selected = isDefault ? requestedSlug ?? previousSlug : previousSlug;
  const candidate = selected || slugify(bundle.folder).slice(0, 200).replace(/-+$/, '');
  if (!validArticleSlug(candidate)) {
    throw new StudioError(400, '请输入单个有效的网址标识，例如 first-song');
  }

  const slug = candidate;
  const route = localizedArticlePath(bundle.year, slug, sourceLanguage, defaultLanguage);
  const entries: RepositoryWrite[] = [];
  const revisions = new Map<string, string | null>();
  if (!isDefault) revisions.set(translationKey, source?.revision ?? null);

  // Change the derived paths in the same revision-checked write as the original.
  if (isDefault && slug !== previousSlug) {
    for (const language of languages.languages) {
      if (language === defaultLanguage) continue;
      const siblingPath = translationLocation(path, language, languages).path;
      const sibling = await repository.read(siblingPath);
      revisions.set(siblingPath, sibling?.revision ?? null);
      if (!sibling) continue;
      const document = splitDocument(sibling.text);
      const header = patchToml(removeTomlFields(document.header, ['slug']), {
        path: localizedArticlePath(bundle.year, slug, language, defaultLanguage),
      });
      const text = sibling.text.slice(0, document.start) + header + sibling.text.slice(document.end);
      if (text !== sibling.text) entries.push({ path: siblingPath, text, expectedRevision: sibling.revision });
    }
  }

  async function guard(current: Repository) {
    for (const [file, revision] of revisions) {
      const latest = await current.read(file);
      if ((latest?.revision ?? null) !== revision) {
        throw new StudioError(409, '文件已更新，请重新加载并合并修改');
      }
    }
    if (previousSlug === slug) return;
    const reserved = new Set(languages.languages.map(language =>
      localizedArticlePath(bundle.year, slug, language, defaultLanguage)));
    for (const file of await listRepositoryText(current)) {
      if (!file.path.endsWith('.md')) continue;
      const other = articleBundle(file.path);
      if (other?.year === bundle.year && other.folder === bundle.folder) continue;
      let metadata;
      try {
        metadata = splitDocument(file.text).metadata;
      } catch {
        continue;
      }
      const paths = [metadata.path, ...(Array.isArray(metadata.aliases) ? metadata.aliases : [])];
      if (other?.year === bundle.year && file.path.endsWith('/index.md') && !metadata.path) {
        paths.push(`articles/${other.year}/${metadata.slug || slugify(other.folder)}`);
      }
      if (paths.some(value => typeof value === 'string' && reserved.has(value.replace(/^\/+|\/+$/g, '')))) {
        throw new StudioError(409, articleSlugOccupied);
      }
    }
  }
  return { path: route, slug: isDefault ? slug : undefined, entries, guard };
}

function aliasAddress(alias: string, path: string) {
  try {
    return canonicalPath(alias);
  } catch {
    throw new StudioError(400, '请先检查 {path} 中的旧网址列表。', { path });
  }
}

function preserveRedirect(write: RepositoryWrite, oldUrl: string, newUrl: string) {
  if (write.text === null) return;
  const doc = splitDocument(write.text);
  const aliases = doc.metadata.aliases ?? [];
  if (!Array.isArray(aliases) || aliases.some(alias => typeof alias !== 'string')) {
    throw new StudioError(400, '请先检查 {path} 中的旧网址列表。', { path: write.path });
  }
  const redirects: string[] = [];
  let hasOldAddress = false;
  for (const alias of aliases) {
    const address = aliasAddress(String(alias), write.path);
    if (address === newUrl) continue;
    if (address === oldUrl) hasOldAddress = true;
    redirects.push(String(alias));
  }
  if (!hasOldAddress) redirects.push(oldUrl);
  const header = patchToml(doc.header, { aliases: redirects });
  write.text = write.text.slice(0, doc.start) + header + write.text.slice(doc.end);
}

// Only an explicit address change reaches this path. Patch the original and its
// affected translations in the same revision-checked batch as the new address.
export async function preserveArticleAddresses(repository: Repository, writes: RepositoryWrite[]) {
  const config = await repository.read('config.toml');
  const context = createContentSummaryContext(config ? parse(config.text) as Record<string, Json> : {});
  const previous = [];
  const next = [];
  for (const write of writes) {
    const file = await repository.read(write.path);
    if ((file?.revision ?? null) !== write.expectedRevision || write.text === null) {
      throw new StudioError(409, '文件已更新，请重新加载并合并修改');
    }
    if (file) previous.push(readContentSummaryFacts(file));
    next.push(readContentSummaryFacts({ path: write.path, text: write.text }));
  }
  const before = new Map(projectContentSummaries(previous, context).map(item => [item.path, item.publicPath]));
  const after = new Map(projectContentSummaries(next, context).map(item => [item.path, item.publicPath]));
  const reserved = new Map<string, string>();
  function reserve(url: string, path: string) {
    const owner = reserved.get(url);
    if (owner && owner !== path) throw new StudioError(400, '网址 {url} 已被 {path} 使用，请更换网址。', { url, path });
    reserved.set(url, path);
  }
  for (const write of writes) {
    const oldUrl = before.get(write.path);
    const newUrl = after.get(write.path);
    if (!newUrl || newUrl === '/') throw new StudioError(400, '公开路径无效，请检查内容的路径设置');
    if (oldUrl === newUrl) continue;
    reserve(newUrl, write.path);
    if (!oldUrl || oldUrl === '/') continue;
    reserve(oldUrl, write.path);
    preserveRedirect(write, oldUrl, newUrl);
  }
  if (!reserved.size) return;

  return async (current: Repository) => {
    if ((await current.read('config.toml'))?.revision !== config?.revision) {
      throw new StudioError(409, '文件已更新，请重新加载并合并修改');
    }
    await checkShortLinks(current, context, reserved);
    await checkContentAddresses(current, context, reserved);
  };
}

async function checkShortLinks(repository: Repository, context: ContentSummaryContext, reserved: ReadonlyMap<string, string>) {
  if (![...reserved.keys()].some(url => url.startsWith('/s/'))) return;
  const data = await repository.read('data.toml');
  const stored = data && parse(data.text).shortlinks;
  if (!stored) return;
  const settings = promotionSettings(stored as StoredPromotion);
  for (const target of shortLinkRoutes(settings, String(context.config.base_url ?? ''))) {
    if (reserved.has(target.path)) {
      throw new StudioError(400, '网址 {url} 已用于短链 {code}。请更换网址，或先在推广与短链中核对并停用该短链。', {
        url: target.path, code: target.event.code,
      });
    }
  }
}

// Check newly claimed routes. An unrelated old conflict must not prevent disabling a link.
export async function checkPromotionAddresses(repository: Repository, settings: Promotion, previous: Promotion) {
  const active = new Set(previous.links.filter(link => link.enabled).map(link => link.code));
  const channels = new Set(previous.channels.map(channel => channel.code));
  const config = await repository.read('config.toml');
  const context = createContentSummaryContext(config ? parse(config.text) as Record<string, Json> : {});
  const reserved = new Map<string, string>();
  for (const target of shortLinkRoutes(settings, String(context.config.base_url ?? ''))) {
    const { code, channel } = target.event;
    if (active.has(code) && (channel === 'generic' || channels.has(channel))) continue;
    reserved.set(target.path, 'data.toml');
  }
  if (reserved.size) await checkContentAddresses(repository, context, reserved);
}

async function checkContentAddresses(
  repository: Repository,
  context: ContentSummaryContext,
  reserved: Map<string, string>,
  change?: { path: string; text: string },
) {
  const moved = new Map<string, { before: string; after: string }>();
  function check(url: string, path: string, isAlias = false) {
    const owner = reserved.get(url);
    if (owner && owner !== path) {
      // Files and directories must not claim the same name on disk. Show the
      // actual public address of an existing file, without the comparison slash.
      const address = isAlias ? aliasPath(url) : url;
      throw new StudioError(400, '网址 {url} 已被 {path} 使用，请更换网址。', { url: address, path });
    }
  }
  const files = repository.listContentForValidation
    ? await repository.listContentForValidation()
    : (await listRepositoryText(repository)).filter(file => file.path.endsWith('.md'));
  const facts = files.map(readContentSummaryFacts);
  let summaries = projectContentSummaries(facts, context);
  if (change) {
    // A section slug may move several descendants, including translated chapters.
    const before = new Map(summaries.map(item => [item.path, item.publicPath]));
    const updated = updateContentSummaryFacts(facts, new Map([[change.path, readContentSummaryFacts(change)]]));
    summaries = projectContentSummaries(updated, context);
    for (const item of summaries) {
      if (item.path === change.path && item.linkWarning === '公开路径无效，请检查内容的路径设置') {
        throw new StudioError(400, item.linkWarning);
      }
      const oldUrl = before.get(item.path);
      if (!item.publicPath || item.publicPath === oldUrl) continue;
      check(item.publicPath, item.path);
      reserved.set(item.publicPath, item.path);
      if (oldUrl && oldUrl !== '/' && item.publicPath !== '/') {
        check(oldUrl, item.path);
        reserved.set(oldUrl, item.path);
        moved.set(item.path, { before: oldUrl, after: item.publicPath });
      }
    }
    if (!reserved.size) return moved;
    await checkShortLinks(repository, context, reserved);
  }
  for (const item of summaries) {
    if (item.publicPath) check(item.publicPath, item.path);
  }
  for (const file of files) {
    let aliases;
    try {
      aliases = splitDocument(file.text).metadata.aliases;
    } catch {
      continue;
    }
    if (!Array.isArray(aliases)) continue;
    for (const alias of aliases) {
      if (typeof alias === 'string') check(aliasAddress(alias, file.path), file.path, true);
    }
  }
  return moved;
}

async function checkPageAddresses(repository: Repository, change: { path: string; text: string }) {
  const config = await repository.read('config.toml');
  const context = createContentSummaryContext(config ? parse(config.text) as Record<string, Json> : {});
  return checkContentAddresses(repository, context, new Map(), change);
}

// A section move can affect chapters in more than one language. Save all
// redirects in the same transaction and confirm the route set under its lock.
export async function preparePageAddresses(repository: Repository, change: { path: string; text: string; expectedRevision: string | null }) {
  const moves = await checkPageAddresses(repository, change);
  const entries: RepositoryWrite[] = [];
  for (const [path, move] of moves) {
    if (path === change.path) {
      preserveRedirect(change, move.before, move.after);
      continue;
    }
    const file = await repository.read(path);
    if (!file) throw new StudioError(409, '文件已更新，请重新加载并合并修改');
    const write = { path, text: file.text, expectedRevision: file.revision };
    preserveRedirect(write, move.before, move.after);
    if (write.text !== file.text) entries.push(write);
  }
  async function guard(current: Repository) {
    const latest = await checkPageAddresses(current, change);
    if (moves.size !== latest.size || [...moves].some(([path, move]) =>
      latest.get(path)?.before !== move.before || latest.get(path)?.after !== move.after)) {
      throw new StudioError(409, '文件已更新，请重新加载并合并修改');
    }
  }
  return { entries, guard };
}
