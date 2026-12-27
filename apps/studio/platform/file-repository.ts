import type { Repository, RepositoryWrite, WriteGuard } from '../shared/repository';
import type { FileSnapshot, SaveResult } from '../shared/types';
import { mediaDirectories, imageMime, isMediaPath, MAX_UPLOAD_SIZE, type MediaFile, type MediaListing, type MediaUploadResult } from '../shared/media';
import { isRepositoryPath } from '../shared/repository-path';
import { StudioError } from '../core/errors';
import { createUpload, validateUpload, validateMediaPath } from '../core/media-validation';
import { ensureDirectory, missingFile, parentPath, type DirectoryEntry, type MediaMetadata, type WorkspaceFiles } from './filesystem';
import { withWorkspaceLock } from './queue';
import { withSnapshotLocks } from './snapshot-queue';
import { contentRevisions, type RevisionRegistry } from '../core/revision';

const filesystemScopes = new WeakMap<WorkspaceFiles, string>();
function filesystemScope(files: WorkspaceFiles): string {
  if (files.revisionNamespace) return files.revisionNamespace;
  let scope = filesystemScopes.get(files);
  if (!scope) { scope = crypto.randomUUID(); filesystemScopes.set(files, scope); }
  return scope;
}
interface JournalEntry { path: string; previous: string | null; next: string | null }
export class FileRepository implements Repository {
  readonly mode: 'local' | 'git' = 'local';
  constructor(readonly files: WorkspaceFiles, readonly root: string, private stateRoot: string, private assertWritable: () => Promise<void> = async () => {}, private revisions: RevisionRegistry = contentRevisions) {}
  private get revisionScope() { return JSON.stringify(['native', filesystemScope(this.files), this.root.replace(/\\/g, '/').replace(/\/+$/, '')]); }
  private check(path: string): string {
    if (!isRepositoryPath(path)) throw new StudioError(400, '不允许访问此文件路径');
    return this.root + '/' + path;
  }
  private location(path: string): string {
    if (path.includes('\\') || path.split('/').some(part => !part || part === '..' || part === '.')) throw new StudioError(400, '不允许访问此文件路径');
    return this.root + '/' + path;
  }
  private async safe(path: string): Promise<string> {
    this.location(path);
    let current = this.root;
    for (const part of path.split('/')) {
      current += '/' + part;
      try { if ((await this.files.lstat(current)).isSymbolicLink()) throw new StudioError(400, '不允许读写符号链接'); }
      catch (error) { if (missingFile(error)) break; throw error; }
    }
    return current === this.root + '/' + path ? current : this.root + '/' + path;
  }
  private async bytes(path: string, limit: number): Promise<Uint8Array | null> {
    try {
      if (this.files.readCheckedFile) return await this.files.readCheckedFile(this.location(path), limit);
      const location = await this.safe(path);
      const stat = await this.files.stat(location);
      if (!stat.isFile()) throw new StudioError(400, '请选择文件');
      if (stat.size > limit) throw new StudioError(413, '文件超过编辑或预览限制');
      const data = await this.files.readFile(location);
      const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
      if (bytes.byteLength > limit) throw new StudioError(413, '文件超过编辑或预览限制');
      return bytes;
    } catch (error) { if (missingFile(error)) return null; throw error; }
  }
  private async readText(path: string): Promise<Pick<FileSnapshot, 'path' | 'text'> | null> {
    this.check(path);
    return this.readDiscoveredText(path);
  }
  private async readDiscoveredText(path: string): Promise<Pick<FileSnapshot, 'path' | 'text'> | null> {
    const bytes = await this.bytes(path, 1024 * 1024);
    return bytes ? { path, text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes) } : null;
  }
  async read(path: string): Promise<FileSnapshot | null> {
    return withSnapshotLocks(this.revisionScope, [path], () => this.readSnapshotUnlocked(path));
  }
  private async readSnapshotUnlocked(path: string): Promise<FileSnapshot | null> {
    const file = await this.readText(path);
    return file ? { ...file, revision: this.revisions.revision(this.revisionScope, path, file.text) } : null;
  }
  private async walk(directory: string, accept: (path: string) => boolean, limit = 20000, includeGenerated = false): Promise<{ paths: string[]; truncated: boolean }> {
    const paths: string[] = [];
    let visited = 0;
    let truncated = false;
    type Entry = { name: string } & Partial<DirectoryEntry>;
    const readDirectory = async (relative: string): Promise<Entry[]> => {
      try {
        return this.files.readCheckedDirectory
          ? await this.files.readCheckedDirectory(this.location(relative))
          : (await this.files.readdir(await this.safe(relative))).map(name => ({ name }));
      } catch (error) {
        if (missingFile(error)) return [];
        throw error;
      }
    };
    const discover = async (relative: string, entry: Entry) => {
      const { name } = entry;
      if (name.startsWith('.') || (!includeGenerated && ['node_modules', 'dist', 'processed_images'].includes(name))) return;
      const path = relative + '/' + name;
      // Entry types guide discovery only. Reads and recursion recheck paths.
      let { isFile, isDirectory, isSymbolicLink } = entry;
      if (isSymbolicLink === undefined || (!isFile && !isDirectory && !isSymbolicLink)) {
        const info = await this.files.lstat(this.location(path));
        isSymbolicLink = info.isSymbolicLink();
        isDirectory = info.isDirectory();
        isFile = info.isFile();
      }
      if (isSymbolicLink) return;
      if (isDirectory) return { path, children: await readDirectory(path) };
      if (isFile) return { path };
    };
    const visit = async (relative: string, entries: Entry[]): Promise<void> => {
      // Match Array<string>.sort() ordering, independent of the device locale.
      entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
      // Prefetch one level of siblings, then consume in the original depth-first
      // order. No recursive fan-out or pending reads after truncation/failure.
      let offset = 0;
      while (offset < entries.length) {
        if (visited >= limit) { truncated = true; return; }
        const siblings = entries.slice(offset, offset + Math.min(8, limit - visited));
        offset += siblings.length;
        const batch = await Promise.allSettled(siblings.map(entry => discover(relative, entry)));
        for (const result of batch) {
          if (++visited > limit) { truncated = true; return; }
          if (result.status === 'rejected') throw result.reason;
          if (!result.value) continue;
          const { path, children } = result.value;
          if (children) await visit(path, children);
          else if (accept(path)) paths.push(path);
          if (truncated) return;
        }
      }
    };
    await visit(directory, await readDirectory(directory));
    return { paths, truncated };
  }
  async list(): Promise<FileSnapshot[]> {
    return this.listFiles(path => this.read(path));
  }
  async listForSummary(): Promise<Pick<FileSnapshot, 'path' | 'text'>[]> {
    if (this.files.readMarkdown) return this.files.readMarkdown(false);
    return this.listFiles(path => this.readText(path));
  }
  async listContentForValidation() {
    if (this.files.readMarkdown) return this.files.readMarkdown(true);
    const { paths, truncated } = await this.walk('content', path => path.endsWith('.md'), 20000, true);
    if (truncated) throw new StudioError(413, '仓库文件过多，请缩小工作区');
    return this.readFiles(paths, path => this.readDiscoveredText(path));
  }
  private async listFiles<T>(read: (path: string) => Promise<T | null>): Promise<T[]> {
    const paths: string[] = [];
    for (const kind of ['articles', 'pages', 'collections', 'threads', 'topics']) {
      const result = await this.walk('content/' + kind, isRepositoryPath);
      if (result.truncated) throw new StudioError(413, '仓库文件过多，请缩小工作区');
      paths.push(...result.paths);
    }
    return this.readFiles(paths, read);
  }
  private async readFiles<T>(paths: string[], read: (path: string) => Promise<T | null>): Promise<T[]> {
    const snapshots: T[] = [];
    // Bound native filesystem work while retaining each reader's safety checks.
    // Drain each batch before rejecting so no reads outlive a failed listing.
    for (let offset = 0; offset < paths.length; offset += 8) {
      const batch = await Promise.allSettled(paths.slice(offset, offset + 8).map(read));
      for (const result of batch) {
        if (result.status === 'rejected') throw result.reason;
        if (result.value) snapshots.push(result.value);
      }
    }
    return snapshots;
  }
  async listMedia(_refresh?: boolean, onFile?: (path: string, info: MediaMetadata) => void): Promise<MediaListing> {
    const result: MediaListing = { items: [], truncated: false, maxFileSize: MAX_UPLOAD_SIZE };
    function mediaItem(path: string, info: MediaMetadata) {
      onFile?.(path, info);
      return {
        path, directory: parentPath(path), name: path.split('/').at(-1)!, size: info.size, mime: imageMime(path)!,
        ...(info.size > MAX_UPLOAD_SIZE ? { unavailable: '图片超过 20 MB 预览限制' } : {}),
      };
    }
    if (this.files.scanMedia) {
      const listing = await this.files.scanMedia();
      result.truncated = listing.truncated;
      for (const item of listing.items) {
        if (isMediaPath(item.path)) result.items.push(mediaItem(item.path, item));
      }
      return result;
    }
    for (const directory of mediaDirectories) {
      const listing = await this.walk(directory, isMediaPath);
      result.truncated ||= listing.truncated;
      const paths = listing.paths.slice(0, 5000 - result.items.length);
      result.truncated ||= paths.length < listing.paths.length;
      for (let offset = 0; offset < paths.length; offset += 8) {
        const batch = await Promise.allSettled(paths.slice(offset, offset + 8).map(async path => {
          try {
            const info = this.files.statChecked ? await this.files.statChecked(this.location(path)) : await this.files.stat(await this.safe(path));
            if (!info.isFile()) return;
            return mediaItem(path, info);
          } catch (error) { if (!missingFile(error)) throw error; }
        }));
        for (const item of batch) {
          if (item.status === 'rejected') throw item.reason;
          if (item.value) result.items.push(item.value);
        }
      }
    }
    return result;
  }
  async readMedia(path: string): Promise<MediaFile | null> {
    validateMediaPath(path); const bytes = await this.bytes(path, MAX_UPLOAD_SIZE);
    return bytes ? { data: bytes, mime: imageMime(path)! } : null;
  }
  removeLocalPhoto(path: string, guard: WriteGuard) {
    return this.changeLocalPhoto(path, guard);
  }
  async changeLocalPhoto(path: string, guard: WriteGuard, replacement?: Uint8Array) {
    validateMediaPath(path);
    return withWorkspaceLock(this.root, async () => {
      await this.assertWritable();
      await guard(this);
      const photo = await this.readMedia(path);
      if (!photo) throw new StudioError(404, '仓库中未找到这张图片，请刷新媒体库');
      const backup = this.stateRoot + '/deleted-media';
      await ensureDirectory(this.files, backup);
      await this.files.writeFile(backup + '/' + crypto.randomUUID() + '-' + path.split('/').pop(), photo.data);
      await guard(this);
      const original = await this.safe(path);
      if (!replacement) return await this.files.unlink(original);
      const temporary = parentPath(original) + '/.studio-photo-' + crypto.randomUUID();
      await this.files.writeFile(temporary, replacement, { flag: 'wx' });
      try {
        await guard(this);
        await this.files.rename(temporary, original);
      } catch (error) {
        await this.files.unlink(temporary).catch(() => {});
        throw error;
      }
    });
  }
  async uploadMedia(directory: string, name: string, data: Uint8Array): Promise<MediaUploadResult> {
    validateUpload(directory, name, data);
    return withWorkspaceLock(this.root, async () => {
      await this.assertWritable();
      await ensureDirectory(this.files, await this.safe(directory));
      const item = await createUpload(directory, name, async path => {
        const file = await this.safe(path);
        await this.files.writeFile(file, data, { flag: 'wx' });
      });
      return {
        item: { ...item, size: data.byteLength },
        message: '图片已保存到设备，提交并同步后可发布',
      };
    });
  }
  async recover(): Promise<void> {
    return withWorkspaceLock(this.root, async () => { await this.assertWritable(); await this.recoverUnlocked(); });
  }
  private async recoverUnlocked(): Promise<void> {
    const journal = this.stateRoot + '/transaction.json';
    let entries: JournalEntry[];
    try {
      const text = await this.files.readFile(journal, 'utf8');
      entries = JSON.parse(String(text)) as JournalEntry[];
      if (!Array.isArray(entries) || entries.some(entry => !isRepositoryPath(entry.path) || entry.previous !== null && typeof entry.previous !== 'string' || entry.next !== null && typeof entry.next !== 'string')) throw new Error('工作区恢复记录无效');
    } catch (error) { if (missingFile(error)) return; throw error; }
    await withSnapshotLocks(this.revisionScope, entries.map(entry => entry.path), () => this.rollbackUnlocked(entries, journal));
  }
  // Caller holds every affected snapshot path, as well as the workspace lock.
  private async rollbackUnlocked(entries: JournalEntry[], journal: string): Promise<void> {
    // Preflight every file before rollback: external edits after a crash must survive.
    const pending: JournalEntry[] = [];
    for (const entry of entries) {
      const current = (await this.readText(entry.path))?.text ?? null;
      if (current === entry.previous) continue;
      if (current !== entry.next) throw new StudioError(409, '恢复时发现新的本地修改，请先备份并检查工作区；现有文件未被覆盖');
      pending.push(entry);
    }
    for (const entry of pending) {
      const file = await this.safe(entry.path);
      if (entry.previous === null) { try { await this.files.unlink(file); } catch (error) { if (!missingFile(error)) throw error; } }
      else { await ensureDirectory(this.files, parentPath(file)); await this.files.writeFile(file, entry.previous); }
    }
    await this.files.unlink(journal);
  }
  write(path: string, text: string | null, expectedRevision: string | null, guard?: WriteGuard): Promise<SaveResult> {
    return this.writeBatch([{ path, text, expectedRevision }], guard);
  }
  async writeBatch(entries: RepositoryWrite[], guard?: WriteGuard): Promise<SaveResult> {
    return withWorkspaceLock(this.root, async () => {
      await this.assertWritable();
      await this.recoverUnlocked();
      if (!entries.length || new Set(entries.map(entry => entry.path)).size !== entries.length) throw new StudioError(400, '保存列表包含重复或空路径');
      const backup: JournalEntry[] = [];
      for (const entry of entries) {
        this.check(entry.path);
        if (entry.text !== null && new TextEncoder().encode(entry.text).byteLength > 1024 * 1024) throw new StudioError(413, '文件超过 1 MB 编辑限制');
        const previous = await this.read(entry.path);
        if ((previous?.revision ?? null) !== entry.expectedRevision) throw new StudioError(409, '文件已更新，请重新加载并合并修改');
        backup.push({ path: entry.path, previous: previous?.text ?? null, next: entry.text });
      }
      if (guard) await guard(this);
      // Guards may read/list the repository. Acquire snapshot locks only afterwards.
      return withSnapshotLocks(this.revisionScope, entries.map(entry => entry.path), async () => {
        // Preflight may have gone stale while the guard or earlier snapshots ran.
        for (const entry of entries) {
          const current = await this.readSnapshotUnlocked(entry.path);
          if ((current?.revision ?? null) !== entry.expectedRevision) throw new StudioError(409, '文件已更新，请重新加载并合并修改');
          if (entry.text === null && /\/_index(?:\.[A-Za-z0-9-]+)?\.md$/.test(entry.path)) {
            const children = await this.files.readdir(await this.safe(parentPath(entry.path)));
            if (children.some(name => !/^_index(?:\.[A-Za-z0-9-]+)?\.md$/.test(name))) throw new StudioError(409, '专栏或合集仍有子内容，不能删除');
          }
        }
        await ensureDirectory(this.files, this.stateRoot);
        const journal = this.stateRoot + '/transaction.json';
        await this.files.writeFile(journal + '.tmp', JSON.stringify(backup));
        await this.files.rename(journal + '.tmp', journal);
        try {
          for (const entry of entries) {
            const file = await this.safe(entry.path);
            if (entry.text === null) { try { await this.files.unlink(file); } catch (error) { if (!missingFile(error)) throw error; } }
            else { await ensureDirectory(this.files, parentPath(file)); await this.files.writeFile(file, entry.text); }
          }
          // Keep immutable history outside the Git worktree; it is never published.
          await this.files.rename(journal, this.stateRoot + `/history-${crypto.randomUUID()}.json`);
        } catch (error) { await this.rollbackUnlocked(backup, journal); throw error; }
        return { revision: entries[0].text === null ? '' : this.revisions.revision(this.revisionScope, entries[0].path, entries[0].text), message: '已保存到设备；提交并同步后更新 Git 仓库' };
      });
    });
  }
}
