import * as files from 'node:fs/promises';
import { dirname, sep } from 'node:path';
import { StudioError } from '../core/errors.js';
import { validateSiteSetup } from '../core/site-setup.js';
import { missingFile, type WorkspaceFiles } from '../platform/filesystem.js';
import { hasPendingSetup, initializeSite, requireEmptyFolder } from '../platform/initialize-site.js';
import { readStarterFiles } from './starter-files.js';

const workspace = files as unknown as WorkspaceFiles;

// The destination comes only from server configuration. The browser cannot
// supply a path, a template or a Git remote.
export async function checkNewSiteDirectory(root: string) {
  if (sep === '/' && root.includes('\\')) throw new StudioError(400, '请选择有效的本地仓库文件夹');
  try {
    await requireEmptyFolder(workspace, root);
    await files.access(root, files.constants.W_OK);
    return 'empty';
  } catch (error) {
    if (!missingFile(error)) throw error;
    await files.access(dirname(root), files.constants.W_OK);
    return 'missing';
  }
}

export async function siteNeedsSetup(root: string) {
  try {
    const directory = await files.lstat(root);
    if (!directory.isDirectory() || directory.isSymbolicLink()) {
      throw new StudioError(400, '请选择普通文件夹，不能使用符号链接。');
    }
    if (await hasPendingSetup(workspace, root)) {
      throw new StudioError(409, '上次建站未完成。请保留原目录并修改 STUDIO_SITE_ROOT 指向空文件夹，重启服务。');
    }
    await files.lstat(root + '/config.toml');
    return false;
  } catch (error) {
    if (missingFile(error)) return true;
    throw error;
  }
}

export async function initializeLocalSite(root: string, input: unknown) {
  const site = validateSiteSetup(input);
  const template = typeof __STUDIO_STARTER__ === 'undefined' ? readStarterFiles() : __STUDIO_STARTER__;
  if (await checkNewSiteDirectory(root) === 'missing') await files.mkdir(root);
  await initializeSite(workspace, root.split(sep).join('/'), template, site);
}
