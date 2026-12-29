import { parse } from 'smol-toml';
import { StudioError } from './errors.js';
import { MediaReferences } from './media-references.js';
import { validateMediaPath } from './media-validation.js';
import { revisionOf } from './portable.js';
import { threadLanguages } from './threads.js';
import { MAX_UPLOAD_SIZE, type UnusedMedia } from '../shared/media.js';
import type { MediaReview } from '../shared/publication.js';
import type { Repository } from '../shared/repository.js';

async function repositoryReferences(repository: Repository) {
  if (!repository.listContentForValidation) throw new StudioError(409, '无法完整检查图片引用');
  const sources = await repository.listContentForValidation();
  const config = await repository.read('config.toml');
  if (!config) throw new StudioError(409, '无法完整检查图片引用');
  sources.push(config);
  const settings = parse(config.text);
  const { languages } = threadLanguages(settings);
  for (const suffix of ['', ...languages.map((language) => '.' + language)]) {
    const friends = '/data/friends' + suffix + '.json';
    for (const path of ['data' + suffix + '.toml', 'public' + friends, 'static' + friends]) {
      const source = await repository.read(path);
      if (source) sources.push(source);
    }
  }
  const references = new MediaReferences();
  for (const source of sources) references.add(source.path, source.text);
  return references;
}

// These paths can be selected by the theme or browser without a content reference.
const implicitImages = /^public\/(?:favicon\.ico$|img\/(?:mbti\/|(?:404|avatar|default-cover|lazyload|logo|mail|rss|wechat)\.svg$))/i;

export async function unusedMedia(repository: Repository, limit = MAX_UPLOAD_SIZE): Promise<UnusedMedia> {
  const listing = await repository.listMedia(true);
  const references = await repositoryReferences(repository);
  const items = listing.items.filter(item =>
    !item.unavailable && item.size <= limit && !implicitImages.test(item.path) && !references.uses(item.path),
  );
  return {
    items,
    truncated: listing.truncated,
    localOnly: !repository.publishSelection,
    canDelete: !!(repository.publishSelection || repository.removeLocalPhoto),
  };
}

export async function reviewPhoto(
  repository: Repository,
  path: string,
  authority: string,
  expiresAt = Date.now() + 5 * 60_000,
): Promise<MediaReview> {
  validateMediaPath(path);
  const index = await repositoryReferences(repository);
  const references = [...new Set(index.referencesTo(path))].sort();
  const photo = await repository.readMedia(path, true);
  if (!photo) throw new StudioError(404, '仓库中未找到这张图片，请刷新媒体库');
  const fingerprint = await photoFingerprint(photo.data);
  const confirmation = await revisionOf(
    JSON.stringify([authority, path, fingerprint, references, expiresAt]),
  );
  return { path, fingerprint, sourceVersion: photo.sourceVersion, confirmation, references, expiresAt, localOnly: !repository.publishSelection };
}

export async function photoFingerprint(data: Uint8Array) {
  const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(data));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function checkRemoval(snapshot: Repository, input: MediaReview, authority: string) {
  const path = input.path;
  if (implicitImages.test(path)) throw new StudioError(409, '这张照片仍在使用，请先移除引用');
  if (!Number.isSafeInteger(input.expiresAt) || input.expiresAt <= Date.now()) {
    throw new StudioError(409, '照片检查已过期，请重新检查引用');
  }
  const current = await reviewPhoto(snapshot, path, authority, input.expiresAt);
  if (current.references.length) throw new StudioError(409, '这张照片仍在使用，请先移除引用');
  if (input.confirmation !== current.confirmation || current.fingerprint !== input.fingerprint)
    throw new StudioError(409, '照片已变化，请重新检查后再删除');
}

export async function deletePhoto(repository: Repository, input: MediaReview, authority: string, workspaceOnly = false) {
  const path = input.path;
  const guard = (snapshot: Repository) => checkRemoval(snapshot, input, authority);
  if (workspaceOnly && repository.changeLocalPhoto) {
    await repository.changeLocalPhoto(path, guard);
    return { path, localOnly: true };
  }
  if (repository.publishSelection) {
    return repository.publishSelection(async (snapshot) => {
      await guard(snapshot);
      return {
        files: [{ path, data: null }],
        message: 'media: remove ' + path,
        receipt: { path, url: '', fingerprint: input.fingerprint },
      };
    });
  }
  if (!repository.removeLocalPhoto) throw new StudioError(409, '当前工作区不支持删除图片');
  await repository.removeLocalPhoto(path, guard);
  return { path, localOnly: true };
}
