import { invoke } from '@tauri-apps/api/core';
import * as native from '@tauri-apps/plugin-fs';
import { StudioError } from '../core/errors';
import type { FileInfo, WorkspaceFiles } from './filesystem';

export function nativeFileInfo(value: native.FileInfo): FileInfo {
  const mtimeMs = value.mtime?.getTime() || 0;
  return { size: value.size, mtimeMs, ctimeMs: value.birthtime?.getTime() ?? mtimeMs,
    mode: value.mode ?? (value.isDirectory ? 0o40755 : 0o100644),
    dev: value.dev ?? 0, ino: value.ino ?? 0, uid: value.uid ?? 0, gid: value.gid ?? 0,
    isFile: () => value.isFile, isDirectory: () => value.isDirectory, isSymbolicLink: () => value.isSymlink };
}

const missingPath = /not found|no such file|os error [23]\b|系统找不到/i;
const alreadyExists = /already exists|file exists|os error (?:17|80|183)\b/i;

/** App-scoped filesystem only. Repository symlinks are deliberately unsupported. */
export function tauriFiles(root: string, additionalRoots: string[] = [], privateCheckout?: string): WorkspaceFiles {
  const bases = [root, ...additionalRoots].map(value => value.replace(/\\/g, '/').replace(/\/$/, '')).sort((a, b) => b.length - a.length);
  function scoped(path: string): string {
    const normalized = path.replace(/\\/g, '/').split('/').filter(part => part !== '.').join('/').replace(/\/$/, '');
    if (!bases.some(base => normalized === base || normalized.startsWith(base + '/')) || normalized.split('/').some(part => part === '..' || part === '.') || normalized.includes('\0')) throw new Error('文件路径超出工作区');
    return normalized;
  }
  async function run<T>(operation: () => Promise<T>): Promise<T> {
    try { return await operation(); } catch (cause) {
      if (cause instanceof StudioError) throw cause;
      const message = String(cause);
      const code = missingPath.test(message) ? 'ENOENT' : alreadyExists.test(message) ? 'EEXIST' : 'EIO';
      throw Object.assign(new Error(message), { code });
    }
  }
  async function checked(path: string): Promise<{ path: string; info?: FileInfo }> {
    const result = scoped(path);
    if (privateCheckout && (result === privateCheckout || result.startsWith(privateCheckout + '/'))) {
      type Metadata = Omit<FileInfo, 'isFile' | 'isDirectory' | 'isSymbolicLink'> & { kind: 'file' | 'directory' | 'other' };
      try {
        const metadata = await invoke<Metadata | null>('native_workspace_stat', { path: result });
        if (!metadata) return { path: result };
        const { kind, ...properties } = metadata;
        return { path: result, info: { ...properties, isFile: () => kind === 'file', isDirectory: () => kind === 'directory', isSymbolicLink: () => false } };
      } catch (error) {
        if (error === 'Private workspace path contains a symlink') throw new StudioError(400, '不允许读写符号链接');
        throw error;
      }
    }
    const base = bases.find(base => result === base || result.startsWith(base + '/'))!;
    let info = await native.lstat(base);
    if (info.isSymlink) throw new StudioError(400, '不允许读写符号链接');
    let current = base;
    for (const part of result.slice(base.length).split('/').filter(Boolean)) {
      current += '/' + part;
      try { info = await native.lstat(current); if (info.isSymlink) throw new StudioError(400, '不允许读写符号链接'); }
      catch (error) { if (missingPath.test(String(error))) return { path: result }; throw error; }
    }
    // Metadata lives only for this operation; never cache a safety check across calls.
    return { path: result, info: nativeFileInfo(info) };
  }
  const statChecked = (path: string) => run(async () => {
    const location = await checked(path);
    if (!location.info) throw new Error('no such file');
    return location.info;
  });
  return {
    revisionNamespace: 'tauri-device-filesystem-v1',
    readFile: (path, options) => run(async () => { const bytes = await native.readFile((await checked(path)).path); return options === 'utf8' || typeof options === 'object' && options !== null && 'encoding' in options ? new TextDecoder().decode(bytes) : bytes; }),
    readCheckedFile: (path, limit) => run(async () => {
      if (!Number.isSafeInteger(limit) || limit < 0) throw new Error('文件大小限制无效');
      const location = await checked(path);
      if (!location.info) throw new Error('no such file');
      if (!location.info.isFile()) throw new StudioError(400, '请选择文件');
      if (location.info.size > limit) throw new StudioError(413, '文件超过编辑或预览限制');
      const bytes = await native.readFile(location.path);
      if (bytes.byteLength > limit) throw new StudioError(413, '文件超过编辑或预览限制');
      return bytes;
    }),
    readCheckedDirectory: path => run(async () => (await native.readDir((await checked(path)).path)).map(item => ({
      name: item.name, isFile: item.isFile, isDirectory: item.isDirectory, isSymbolicLink: item.isSymlink,
    }))),
    writeFile: (path, data, options) => run(async () => {
      const target = (await checked(path)).path;
      const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
      const settings = typeof options === 'object' && options !== null ? options : {};
      const createNew = 'flag' in settings && settings.flag === 'wx';
      const mode = 'mode' in settings && typeof settings.mode === 'number' ? settings.mode : undefined;
      await native.writeFile(target, bytes, { createNew, mode });
    }),
    readdir: path => run(async () => (await native.readDir((await checked(path)).path)).map(item => item.name)),
    mkdir: (path, options) => run(async () => native.mkdir((await checked(path)).path, options)),
    rmdir: path => run(async () => native.remove((await checked(path)).path)),
    unlink: path => run(async () => native.remove((await checked(path)).path)),
    rename: (from, to) => run(async () => native.rename((await checked(from)).path, (await checked(to)).path)),
    stat: statChecked,
    statChecked,
    lstat: path => run(async () => nativeFileInfo(await native.lstat(scoped(path)))),
    readlink: async () => { throw new Error('工作区不支持符号链接'); },
    symlink: async () => { throw new Error('工作区不支持符号链接'); },
    chmod: async () => { /* Application sandbox owns file permissions; executable files are not content. */ },
  };
}
