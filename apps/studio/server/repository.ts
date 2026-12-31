import type { MediaFile, MediaListing, MediaUploadResult } from '../shared/media.js';
import { uploadMediaFile } from './media-upload.js';
import { listMediaFiles, readMediaFile, validateMediaPath } from './media-files.js';
import type { FileSnapshot, SaveResult } from '../shared/types.js';
import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, realpath, rename, rm, rmdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { StudioError } from '../core/errors.js';
import { contentRevisions, type RevisionRegistry, type SnapshotRevisionStrategy } from '../core/revision.js';
import { DiskRevisionStore, ensurePrivateDirectory } from './revision-store.js';

export const revisionOf = (text: string) => createHash('sha256').update(text).digest('hex');
export { validatePath, validateRepositoryPath } from '../shared/repository.js';
export type { Repository, RepositoryWrite, WriteGuard } from '../shared/repository.js';
import { headingAliasesPath, readInBatches, validateRepositoryPath, type Repository, type RepositoryWrite, type WriteGuard } from '../shared/repository.js';
interface SaveJournal {
  id: string;
  files: { path: string; before: string | null; afterHash: string | null }[];
}
const digest = (text: string | null) => text === null ? null : revisionOf(text);
const stagedPath = (file: string, id: string) => join(dirname(file), `.studio-${revisionOf(file)}-${id}.tmp`);

export const contentDirectories = ['content/articles', 'content/pages', 'content/collections', 'content/threads', 'content/topics'];

export function decodeRepositoryText(bytes: Uint8Array): string {
  if (bytes.byteLength > 1024 * 1024) throw new StudioError(413, '文件超过 1 MB 编辑限制');
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
}

export class LocalRepository implements Repository {
  readonly mode = 'local';
  constructor(
    public root: string,
    private snapshotRevisions?: SnapshotRevisionStrategy,
    private revisions?: RevisionRegistry,
    private readonly deletedMedia = resolve(root) + '.studio-deleted-media',
  ) {
    // Explicit in-memory injection is reserved for adapters/tests. Node defaults
    // must work across workers and restarts, including direct constructor users.
    if (!snapshotRevisions && !revisions) this.snapshotRevisions = new DiskRevisionStore(root);
  }
  get saveScope() { return resolve(this.root); }
  private async revision(path: string, text: string): Promise<string> {
    return await this.snapshotRevisions?.revision(path, text)
      ?? (this.revisions ?? contentRevisions).revision('local:' + await realpath(resolve(this.root)), path, text);
  }
  private async safePath(path: string): Promise<string> {
    validateRepositoryPath(path);
    return this.checkedLocation(path);
  }
  private async checkedLocation(path: string): Promise<string> {
    const root = await realpath(resolve(this.root));
    let current = root;
    for (const part of path.split('/')) {
      current = join(current, part);
      try {
        if ((await lstat(current)).isSymbolicLink()) throw new StudioError(400, '不允许读写符号链接');
      } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
    }
    return current;
  }
  private async readText(path: string): Promise<Pick<FileSnapshot, 'path' | 'text'> | null> {
    validateRepositoryPath(path);
    return this.readDiscoveredText(path);
  }
  private async readDiscoveredText(path: string): Promise<Pick<FileSnapshot, 'path' | 'text'> | null> {
    const file = await this.checkedLocation(path);
    try {
      const info = await lstat(file);
      if (!info.isFile()) throw new StudioError(400, '请选择文件');
      if (info.size > 1024 * 1024) throw new StudioError(413, '文件超过 1 MB 编辑限制');
      const bytes = await readFile(file);
      return { path, text: decodeRepositoryText(bytes) };
    } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null; throw error; }
  }
  async read(path: string): Promise<FileSnapshot | null> {
    // Disk baselines must not publish text acquired before waiting for their lock.
    // Keep safePath, file limits and decoding inside the serialized callback.
    if (this.snapshotRevisions?.snapshot) return this.snapshotRevisions.snapshot(path, () => this.readText(path));
    const file = await this.readText(path);
    return file ? { ...file, revision: await this.revision(path, file.text) } : null;
  }
  readHeadingAliases() { return this.readDiscoveredText(headingAliasesPath); }
  // Only read-only projections can batch. Revision snapshots keep their original serialization.
  async list(): Promise<FileSnapshot[]> { return this.listFiles(path => this.read(path), contentDirectories, 1); }
  async listForSummary(): Promise<Pick<FileSnapshot, 'path' | 'text'>[]> { return this.listFiles(path => this.readText(path)); }
  async listContentForValidation() {
    return this.listFiles(path => this.readDiscoveredText(path), ['content']);
  }
  private async listFiles<T>(
    read: (path: string) => Promise<T | null>, directories = contentDirectories, batchSize: 1 | 8 = 8,
  ): Promise<T[]> {
    const paths: string[] = [];
    const walk = async (directory: string): Promise<void> => {
      let entries;
      try { entries = await readdir(await this.checkedLocation(directory), { withFileTypes: true }); }
      catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; throw error; }
      for (const entry of entries) {
        if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue;
        const path = `${directory}/${entry.name}`;
        if (entry.isDirectory()) await walk(path);
        else if (entry.isFile() && entry.name.endsWith('.md')) paths.push(path);
      }
    };
    for (const directory of directories) await walk(directory);
    return readInBatches(paths, read, batchSize);
  }
  async listMedia(): Promise<MediaListing> { return listMediaFiles(this.root); }
  async readMedia(path: string): Promise<MediaFile | null> { return readMediaFile(this.root, path); }
  removeLocalPhoto(path: string, guard: WriteGuard) {
    return this.changeLocalPhoto(path, guard);
  }
  async changeLocalPhoto(path: string, guard: WriteGuard, replacement?: Uint8Array) {
    validateMediaPath(path);
    const lock = join(this.root, '.studio-write-lock');
    try { await mkdir(lock, { mode: 0o700 }); }
    catch { throw new StudioError(423, '工作区正在保存或同步，请稍后重试'); }
    try {
      await guard(this);
      const photo = await this.readMedia(path);
      if (!photo) throw new StudioError(404, '仓库中未找到这张图片，请刷新媒体库');

      // The private state and mounted site may live on different NAS volumes.
      // Preserve the original relative path and flush before removing the source.
      const backup = join(this.deletedMedia, randomUUID(), path);
      await ensurePrivateDirectory(await realpath(this.root), dirname(backup));
      await writeFile(backup, photo.data, { mode: 0o600, flag: 'wx', flush: true });
      await guard(this);
      const original = await this.checkedLocation(path);
      if (!replacement) return await rm(original);
      const temporary = join(dirname(original), '.studio-photo-' + randomUUID());
      await writeFile(temporary, replacement, { mode: 0o600, flag: 'wx', flush: true });
      try {
        await guard(this);
        await rename(temporary, original);
      } finally {
        await rm(temporary, { force: true });
      }
    } finally {
      await rmdir(lock);
    }
  }
  async uploadMedia(directory: string, name: string, data: Uint8Array): Promise<MediaUploadResult> { return uploadMediaFile(this.root, directory, name, data); }
  async write(path: string, text: string | null, expectedRevision: string | null, guard?: WriteGuard): Promise<SaveResult> {
    return this.writeBatch([{ path, text, expectedRevision }], guard);
  }
  async writeBatch(entries: RepositoryWrite[], guard?: WriteGuard): Promise<SaveResult> {
    if (!entries.length || new Set(entries.map(entry => entry.path)).size !== entries.length) throw new StudioError(400, '保存列表包含重复或空路径');
    for (const entry of entries) {
      await this.safePath(entry.path);
      if (entry.text !== null && Buffer.byteLength(entry.text) > 1024 * 1024) throw new StudioError(413, '文件超过 1 MB 编辑限制');
    }
    const lock = join(this.root, '.studio-write-lock');
    let acquired = false;
    for (let i = 0; i < 80; i++) {
      try { await mkdir(lock, { mode: 0o700 }); acquired = true; break; }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
        await new Promise(r => setTimeout(r, 25));
      }
    }
    if (!acquired) throw new StudioError(423, '保存锁被占用；若服务曾中断，请停服后检查保存日志');
    let keepJournal = false;
    const id = randomUUID();
    try {
      const staged: { path: string; file: string; temporary: string; previous: FileSnapshot | null; text: string | null }[] = [];
      try {
        // All revisions and guards are checked before any content is changed.
        for (const { path, text, expectedRevision } of entries) {
          const file = await this.safePath(path);
          const previous = await this.read(path);
          if ((previous?.revision ?? null) !== expectedRevision) throw new StudioError(409, '文件已更新，请重新加载并合并修改');
          if (/\/_index(?:\.[A-Za-z0-9-]+)?\.md$/.test(path) && text === null) {
            const children = await readdir(dirname(file));
            if (children.some(p => !/^_index(?:\.[A-Za-z0-9-]+)?\.md$/.test(p))) throw new StudioError(409, '专栏或合集仍有子内容，不能删除');
          }
          staged.push({ path, file, temporary: stagedPath(file, id), previous, text });
        }
        if (guard) await guard(this);
        const journal: SaveJournal = {
          id, files: staged.map(({ path, previous, text }) => ({
            path, before: previous?.text ?? null, afterHash: digest(text),
          })),
        };
        // Publish the complete rollback record before creating any staged file.
        await writeFile(join(lock, 'preparing'), JSON.stringify(journal), { mode: 0o600, flag: 'wx', flush: true });
        await rename(join(lock, 'preparing'), join(lock, 'transaction.json'));
        for (const { file, temporary, previous, text } of staged) {
          if (previous) {
            const history = join(this.root, '.studio-history');
            const backup = join(history, revisionOf(previous.path));
            for (const directory of [history, backup]) {
              try { if ((await lstat(directory)).isSymbolicLink()) throw new StudioError(400, '历史备份不允许使用符号链接'); }
              catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
              await mkdir(directory, { recursive: true, mode: 0o700 });
            }
            // Immutable backups: exclusive creation must never follow an existing symlink.
            try { await writeFile(join(backup, `${randomUUID()}.txt`), previous.text, { mode: 0o600, flag: 'wx' }); }
            catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
          }
          if (text !== null) {
            await mkdir(dirname(file), { recursive: true });
            await writeFile(temporary, text, { mode: 0o600, flag: 'wx' });
          }
        }
        const applied: typeof staged = [];
        try {
          for (const item of staged) {
            // External editors do not hold the Studio lock. Guards and staging can take time.
            const current = await this.readText(item.path);
            if (current?.text !== item.previous?.text) {
              throw new StudioError(409, '文件已更新，请重新加载并合并修改');
            }
            if (item.text === null) await rm(item.file, { force: true });
            else await rename(item.temporary, item.file);
            applied.push(item);
          }
          // Revision publication is part of the transaction: a failed durable
          // baseline must never masquerade as a failed save after content changed.
          const text = entries[0].text;
          return { revision: text === null ? '' : await this.revision(entries[0].path, text), message: '已保存到站点文件；需要构建后更新公开网站' };
        } catch (error) {
          // Recover completed mutations while still holding the repository lock.
          let recoveryFailed = false;
          for (const item of applied.reverse()) {
            try {
              const current = (await this.readText(item.path))?.text ?? null;
              if (current === (item.previous?.text ?? null)) continue;
              if (current !== item.text) {
                recoveryFailed = true;
                continue;
              }
              if (item.previous) {
                await writeFile(item.temporary, item.previous.text, { mode: 0o600, flag: 'wx' });
                await rename(item.temporary, item.file);
              } else await rm(item.file, { force: true });
            } catch { recoveryFailed = true; }
          }
          if (recoveryFailed) {
            keepJournal = true;
            throw new StudioError(500, '保存或版本记录失败，部分文件回滚未完成；结果不确定，请备份并重新读取文件后检查，勿重复覆盖');
          }
          throw error;
        }
      } finally { for (const item of staged) await rm(item.temporary, { force: true }); }
    } finally { if (!keepJournal) await rm(lock, { recursive: true, force: true }); }
  }

  /** Offline administrator operation: every worker using this checkout must be stopped. */
  async recoverInterruptedSave(): Promise<void> {
    const lock = join(this.root, '.studio-write-lock');
    const journalFile = join(lock, 'transaction.json');
    const lockInfo = await lstat(lock);
    if (!lockInfo.isDirectory()) throw new Error('Invalid save lock');
    const info = await lstat(journalFile);
    if (!info.isFile() || info.nlink !== 1) throw new Error('Invalid save journal');
    const journal: SaveJournal = JSON.parse(await readFile(journalFile, 'utf8'));
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(journal.id)
      || !Array.isArray(journal.files) || !journal.files.length) throw new Error('Invalid save journal');
    const seen = new Set<string>();
    const checked = [];
    for (const { path, before, afterHash } of journal.files) {
      if (seen.has(path) || (before !== null && typeof before !== 'string') ||
        (afterHash !== null && (typeof afterHash !== 'string' || !/^[0-9a-f]{64}$/.test(afterHash)))) throw new Error('Invalid save entry');
      seen.add(path);
      const file = await this.safePath(path);
      const current = (await this.readText(path))?.text ?? null;
      if (current !== before && digest(current) !== afterHash) throw new Error('File changed after interruption: ' + path);
      checked.push({ file, before, restore: current !== before });
    }
    for (const { file, before, restore } of checked) {
      const temporary = stagedPath(file, journal.id);
      await rm(temporary, { force: true });
      if (!restore) continue;
      if (before === null) await rm(file);
      else {
        await writeFile(temporary, before, { flag: 'wx', mode: 0o600, flush: true });
        await rename(temporary, file);
      }
    }
    await rm(journalFile);
    await rmdir(lock);
  }
}
