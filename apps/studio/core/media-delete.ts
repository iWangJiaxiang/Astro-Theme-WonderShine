import { parse } from 'smol-toml';
import { StudioError } from './errors.js';
import { saveMediaValues } from './save-media.js';
import { validateMediaPath } from './media-validation.js';
import { revisionOf } from './portable.js';
import { threadLanguages } from './threads.js';
import { storedMediaPath } from '../shared/media.js';
import type { MediaReview } from '../shared/publication.js';
import type { Repository } from '../shared/repository.js';

async function referencesTo(repository: Repository, target: string) {
  if (!repository.listContentForValidation) throw new StudioError(409, '无法完整检查图片引用');
  const sources = await repository.listContentForValidation();
  const config = await repository.read('config.toml');
  if (!config) throw new StudioError(409, '无法完整检查图片引用');
  sources.push(config);
  const settings = parse(config.text);
  const { languages } = threadLanguages(settings);
  for (const suffix of ['', ...languages.map((language) => '.' + language)]) {
    for (const path of ['data' + suffix + '.toml', 'public/data/friends' + suffix + '.json']) {
      const source = await repository.read(path);
      if (source) sources.push(source);
    }
  }
  const references = new Set<string>();
  for (const source of sources) {
    for (const value of saveMediaValues(source.path, source.text)) {
      if (
        storedMediaPath(value, 'document', source.path) === target ||
        storedMediaPath(value, 'equipment') === target ||
        value === target
      ) {
        references.add(source.path);
        break;
      }
    }
    // Include absolute URLs, shortcodes and inline CSS. When an image name is
    // ambiguous prefer a possible reference over silently breaking a page.
    const name = target.slice(target.lastIndexOf('/') + 1);
    const decoded = source.text.replace(/(?:%[a-f0-9]{2})+/gi, (token) => {
      try {
        return decodeURIComponent(token);
      } catch {
        return token;
      }
    });
    if (
      decoded.includes(target.replace(/^public\//, '')) ||
      (target.startsWith('content/') &&
        source.path.slice(0, source.path.lastIndexOf('/')) === target.slice(0, target.lastIndexOf('/')) &&
        decoded.includes(name))
    )
      references.add(source.path);
  }
  return [...references];
}

export async function reviewPhoto(
  repository: Repository,
  path: string,
  authority: string,
  expiresAt = Date.now() + 5 * 60_000,
): Promise<MediaReview> {
  validateMediaPath(path);
  const references = await referencesTo(repository, path);
  const photo = await repository.readMedia(path);
  if (!photo) throw new StudioError(404, '仓库中未找到这张图片，请刷新媒体库');
  const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(photo.data));
  const fingerprint = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const confirmation = await revisionOf(
    JSON.stringify([authority, path, fingerprint, references, expiresAt]),
  );
  return { path, fingerprint, confirmation, references, expiresAt, localOnly: !repository.publishSelection };
}

export async function deletePhoto(repository: Repository, input: MediaReview, authority: string) {
  const path = input.path;
  async function guard(snapshot: Repository) {
    if (!Number.isSafeInteger(input.expiresAt) || input.expiresAt <= Date.now()) {
      throw new StudioError(409, '照片检查已过期，请重新检查引用');
    }
    const current = await reviewPhoto(snapshot, path, authority, input.expiresAt);
    if (current.references.length) throw new StudioError(409, '这张照片仍在使用，请先移除引用');
    if (input.confirmation !== current.confirmation || current.fingerprint !== input.fingerprint)
      throw new StudioError(409, '照片已变化，请重新检查后再删除');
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
