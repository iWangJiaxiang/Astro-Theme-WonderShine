import './buffer.js';
import { add, commit, init } from 'isomorphic-git';
import { StudioError } from '../core/errors.js';
import { newSiteFiles } from '../core/site-setup.js';
import type { SiteSetup } from '../shared/site-setup.js';
import { ensureDirectory, missingFile, parentPath, type WorkspaceFiles } from './filesystem.js';

export const studioAuthor = { name: 'WonderShine Studio', email: 'studio@localhost' };
const pendingSetup = '/.git/studio-initializing';

export async function hasPendingSetup(files: WorkspaceFiles, root: string) {
  try {
    await files.lstat(root + pendingSetup);
    return true;
  } catch (error) {
    if (missingFile(error)) return false;
    throw error;
  }
}

export async function requireEmptyFolder(files: WorkspaceFiles, root: string) {
  const info = await files.lstat(root);
  if (!info.isDirectory() || info.isSymbolicLink()) {
    throw new StudioError(400, '请选择普通文件夹，不能使用符号链接。');
  }
  if ((await files.readdir(root)).length) {
    throw new StudioError(409, '建站需要空文件夹。已有博客请直接打开，其他文件请保留在原处。');
  }
}

export async function initializeSite(
  files: WorkspaceFiles,
  root: string,
  template: Record<string, string>,
  site: SiteSetup,
) {
  const contents = newSiteFiles(template, site);
  await requireEmptyFolder(files, root);
  const options = { fs: { promises: files }, dir: root };
  try {
    // Reserve .git exclusively so two initializations cannot share a repository.
    await files.mkdir(root + '/.git');
    await files.writeFile(root + pendingSetup, 'pending', { flag: 'wx' });
    await init({ ...options, defaultBranch: 'main' });
    for (const [relative, text] of Object.entries(contents)) {
      const path = root + '/' + relative;
      await ensureDirectory(files, parentPath(path));
      await files.writeFile(path, text, { flag: 'wx' });
    }
    // Never stage unrelated files that appeared while we were writing.
    await add({ ...options, filepath: Object.keys(contents) });
    await commit({ ...options, message: 'Initialize WonderShine blog', author: studioAuthor });
    await files.unlink(root + pendingSetup);
  } catch {
    // A concurrent writer may now own files here. Never recursively delete the folder.
    throw new StudioError(409, '建站未完成。请检查文件夹权限和剩余空间，保留已写入的文件，改用空文件夹重试。');
  }
}
