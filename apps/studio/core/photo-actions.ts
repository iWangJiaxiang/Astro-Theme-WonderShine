import { MAX_UPLOAD_SIZE, imageMime, numberedImageName, type MediaItem } from '../shared/media.js';
import type { MediaReview } from '../shared/publication.js';
import type { Repository } from '../shared/repository.js';
import { StudioError } from './errors.js';
import { checkRemoval, deletePhoto, photoFingerprint } from './media-delete.js';
import { checkArticleMediaTarget, validateMediaPath, validateUpload } from './media-validation.js';

async function readPhoto(repository: Repository, path: string, limit: number, includeVersion = false) {
  validateMediaPath(path);
  const photo = await repository.readMedia(path, includeVersion);
  if (!photo) throw new StudioError(404, '仓库中未找到这张图片，请刷新媒体库');
  if (photo.data.length > limit) throw new StudioError(413, '图片超过当前部署的预览限制，请压缩后使用');
  return photo;
}

type PhotoAction = { action: 'move' | 'copy' | 'delete'; directory: string; review: MediaReview; newArticlePath?: string };

export async function managePhoto(repository: Repository, input: PhotoAction, authority: string, limit = MAX_UPLOAD_SIZE) {
  const { action, directory, review } = input;
  const path = review?.path;
  validateMediaPath(path);
  if (action === 'delete') return deletePhoto(repository, review, authority, true);
  if (action !== 'move' && action !== 'copy') throw new StudioError(400, '操作失败');
  const name = path.split('/').pop()!;
  if (action === 'move' && path === directory + '/' + name) throw new StudioError(400, '请选择其他目录');
  const { data } = await readPhoto(repository, path, limit);
  validateUpload(directory, name, data);
  if (await photoFingerprint(data) !== review.fingerprint)
    throw new StudioError(409, '照片已变化，请重新检查');
  if (action === 'copy') {
    await checkArticleMediaTarget(repository, directory, input.newArticlePath);
    return repository.uploadMedia(directory, name, data);
  }

  if (repository.changeLocalPhoto) {
    await checkRemoval(repository, review, authority);
    await checkArticleMediaTarget(repository, directory, input.newArticlePath);
    const saved = await repository.uploadMedia(directory, name, data);
    try {
      await repository.changeLocalPhoto(path, async snapshot => {
        await checkRemoval(snapshot, review, authority);
        const { data: copy } = await readPhoto(snapshot, saved.item.path, limit);
        if (await photoFingerprint(copy) !== review.fingerprint) throw new StudioError(409, '照片已变化，请重新检查');
      });
    } catch {
      throw new StudioError(409, '已复制，但未能移除原图，请刷新后检查两个位置');
    }
    return saved;
  }
  if (!repository.publishSelection) throw new StudioError(409, '当前工作区不支持移动图片');
  let item: MediaItem | undefined;
  const receipt = await repository.publishSelection(async snapshot => {
    await checkRemoval(snapshot, review, authority);
    await checkArticleMediaTarget(snapshot, directory, input.newArticlePath);
    for (let suffix = 0; ; suffix++) {
      const filename = numberedImageName(name, suffix);
      const destination = directory + '/' + filename;
      validateMediaPath(destination);
      if (await snapshot.readMedia(destination)) continue;
      item = { path: destination, directory, name: filename, size: data.length, mime: imageMime(filename)! };
      // One tree change, with the same blob at the new path.
      return {
        move: { from: path, to: destination },
        files: [{ path, data: null }, { path: destination, data }],
        message: 'media: move ' + path + ' to ' + destination,
        receipt: { path: destination, url: '', fingerprint: review.fingerprint },
      };
    }
  });
  return { ...receipt, item };
}

export async function reviewOptimization(repository: Repository, path: string, limit = MAX_UPLOAD_SIZE) {
  const photo = await readPhoto(repository, path, limit, true);
  if (imageMime(path) === 'image/jpeg') {
    const { checkBaseline } = await import('./photo-compression.js');
    checkBaseline(photo.data);
  }
  return { fingerprint: await photoFingerprint(photo.data), sourceVersion: photo.sourceVersion };
}

export type Optimization = { path: string; size: number; fingerprint: string; quality?: number };

async function prepareOptimization(repository: Repository, input: Optimization, limit: number) {
  const { path, size, fingerprint } = input;
  const { data: original } = await readPhoto(repository, path, limit);
  if (original.length !== size || await photoFingerprint(original) !== fingerprint) {
    throw new StudioError(409, '照片已变化，请重新检查');
  }
  const mime = imageMime(path)!;
  const separator = path.lastIndexOf('/');
  const directory = path.slice(0, separator);
  const filename = path.slice(separator + 1);
  validateUpload(directory, filename, original);
  const { compressPhoto } = await import('./photo-compression.js');
  const { data, losslessFallback } = await compressPhoto(original, mime, input.quality);
  if (data.length < size) validateUpload(directory, filename, data);
  return { data: data.length < size ? data : original, mime, losslessFallback };
}

// Confirmation rechecks the selected version. A preview never opens a write transaction.
export async function previewOptimization(repository: Repository, input: Optimization, limit = MAX_UPLOAD_SIZE) {
  const { data, mime, losslessFallback } = await prepareOptimization(repository, input, limit);
  if (data.length === input.size) return { size: data.length, losslessFallback };
  // Use whole base64 triples and keep the argument count bounded on native runtimes.
  const chunkSize = 3 * 8192;
  let url = 'data:' + mime + ';base64,';
  for (let offset = 0; offset < data.length; offset += chunkSize) {
    url += btoa(String.fromCharCode(...data.subarray(offset, offset + chunkSize)));
  }
  return { size: data.length, url, losslessFallback };
}

export async function optimizePhoto(repository: Repository, input: Optimization, limit = MAX_UPLOAD_SIZE) {
  const { path, size, fingerprint } = input;
  const { data, losslessFallback } = await prepareOptimization(repository, input, limit);
  const result = losslessFallback ? { losslessFallback } : {};
  if (data.length >= size) return { ...result, size };
  const updated = await photoFingerprint(data);
  async function guard(snapshot: Repository) {
    const { data: current } = await readPhoto(snapshot, path, limit);
    if (await photoFingerprint(current) !== fingerprint) throw new StudioError(409, '照片已变化，请重新检查');
  }
  if (repository.changeLocalPhoto) {
    await repository.changeLocalPhoto(path, guard, data);
    return { ...result, size: data.length, fingerprint: updated };
  }
  if (!repository.publishSelection) throw new StudioError(409, '当前工作区不支持照片优化');
  const receipt = await repository.publishSelection(async snapshot => {
    await guard(snapshot);
    return {
      files: [{ path, data }],
      message: 'media: optimize ' + path,
      receipt: { path, url: '', fingerprint: updated },
    };
  });
  return { ...result, size: data.length, fingerprint: updated, refreshRequired: receipt.refreshRequired };
}
