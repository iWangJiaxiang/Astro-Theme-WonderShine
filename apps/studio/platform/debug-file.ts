import { appDataDir } from '@tauri-apps/api/path';
import { lstat, mkdir, readFile, remove, writeFile } from '@tauri-apps/plugin-fs';
import type { DebugFile } from '../src/debug-log';

const limit = 512 * 1024;
async function path() { return (await appDataDir()).replace(/[\\/]$/, '') + '/studio-debug.log'; }
async function size(name: string) {
  try {
    const info = await lstat(name);
    if (!info.isFile || info.isSymlink) throw new Error('Invalid debug file');
    return info.size;
  } catch (error) {
    if (/ENOENT|not found|no such file|os error [23]\b/i.test(String(error))) return null;
    throw error;
  }
}

export const debugFile: DebugFile = {
  async exists() { return await size(await path()) !== null; },
  async append(line) {
    const name = await path(), length = await size(name);
    if (length === null) await mkdir(await appDataDir(), { recursive: true });
    const data = new TextEncoder().encode(line);
    await writeFile(name, data, { append: length !== null && length + data.length <= limit, mode: 0o600 });
  },
  async remove() {
    const name = await path();
    if (await size(name) !== null) await remove(name);
  },
  async read() {
    const name = await path(), length = await size(name);
    if (length === null) return '';
    if (length > limit) throw new Error('Invalid debug file size');
    return new TextDecoder().decode(await readFile(name));
  },
};
