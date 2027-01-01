import type { Repository } from '../shared/repository.js';
import { imageMime, imageExtension, mediaTypes } from '../shared/media.js';
import { StudioError } from './errors.js';
import { checkArticleMediaTarget, readUploadBody, validateUploadDirectory } from './media-validation.js';

interface ImageImport {
  url: string;
  directory: string;
  filename?: string;
  svgOnly?: boolean;
  newArticlePath?: string;
}

export type ImageDownload = (url: URL, signal: AbortSignal) => Promise<Response>;

function imageURL(value: string, base?: URL) {
  const invalid = new StudioError(400, '请填写公开的 HTTPS 图片链接');
  if (typeof value !== 'string' || value.length > 8192) throw invalid;
  let url: URL;
  try {
    url = new URL(value, base);
  } catch {
    throw invalid;
  }
  const host = url.hostname.replace(/\.$/, '');
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      !host.includes('.') || /(?:^|\.)(?:localhost|local|internal|\d+)$/i.test(host)) {
    throw invalid;
  }
  return url;
}

function imageName(url: URL, contentType: string, filename?: string) {
  let name = filename?.trim();
  if (!name) {
    try {
      name = decodeURIComponent(url.pathname.split('/').at(-1) || '');
    } catch {
      name = '';
    }
    name = name.replace(/[\\/\x00-\x1f\x7f%?#:*"<>|]/g, '-').replace(/^\.+/, '').trim() || 'image';
  }
  const mime = contentType.split(';')[0].trim().toLowerCase();
  const extension = mime === 'image/vnd.microsoft.icon'
    ? 'ico'
    : Object.keys(mediaTypes).find(key => mediaTypes[key] === mime);
  if (!extension || imageMime(name) === mediaTypes[extension]) return name;
  if (imageMime(name)) name = name.slice(0, name.lastIndexOf('.'));
  return name + '.' + extension;
}

export async function importMedia(
  repository: Repository,
  input: ImageImport,
  download: ImageDownload,
  limit: number,
) {
  if (!input || typeof input.directory !== 'string' ||
      (input.filename !== undefined && typeof input.filename !== 'string')) {
    throw new StudioError(400, '上传目录或文件名无效');
  }
  validateUploadDirectory(input.directory);
  const original = imageURL(input.url);
  let url = original;
  const signal = AbortSignal.timeout(30_000);
  let data: Uint8Array;
  let filename: string;
  try {
    for (let redirects = 0; ; redirects++) {
      const response = await download(url, signal);
      if (response.status === 200) {
        filename = imageName(original, response.headers.get('content-type') || '', input.filename);
        data = await readUploadBody(response, limit);
        break;
      }
      await response.body?.cancel();
      const location = response.headers.get('location');
      if (![301, 302, 303, 307, 308].includes(response.status) || !location || redirects >= 4) {
        throw new Error();
      }
      url = imageURL(location, url);
    }
  } catch (error) {
    if (error instanceof StudioError) throw error;
    throw new StudioError(400, '无法下载图片，请检查链接是否可直接访问');
  }
  if (input.svgOnly && imageExtension(filename) !== 'svg') throw new StudioError(400, '请选择 SVG 图片');
  // Each repository validates the bytes and creates a non-overwriting filename.
  await checkArticleMediaTarget(repository, input.directory, input.newArticlePath);
  return repository.uploadMedia(input.directory, filename, data);
}
