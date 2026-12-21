import { randomUUID } from 'node:crypto';
import { link, mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { MediaUploadResult } from '../shared/media.js';
import { safeMediaPath } from './media-files.js';
import { createUpload, validateUpload } from '../core/media-validation.js';
export { readUploadBody, validateUpload } from '../core/media-validation.js';

export async function uploadMediaFile(root: string, directory: string, name: string, data: Uint8Array): Promise<MediaUploadResult> {
  validateUpload(directory, name, data);
  const path = `${directory}/${name}`;
  const destination = await safeMediaPath(root, path);
  await mkdir(dirname(destination), { recursive: true });
  await safeMediaPath(root, path);
  const temporary = join(dirname(destination), `.studio-upload-${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, data, { flag: 'wx', mode: 0o600 });
    const item = await createUpload(directory, name, async candidate => {
      await link(temporary, await safeMediaPath(root, candidate));
    });
    return {
      item: { ...item, size: data.byteLength },
      message: '图片已上传，网站部署后可公开访问',
    };
  } finally { await rm(temporary, { force: true }); }
}
