import fs from 'node:fs';
import git, { type TreeEntry } from 'isomorphic-git';
import { StudioError } from '../core/errors.js';
import { gitBlobRevision } from '../core/revision.js';
import { imageMime, type MediaFile, type MediaListing } from '../shared/media.js';
import type { FileSnapshot } from '../shared/types.js';
import { validateRepositoryPath } from '../shared/repository.js';
import { contentDirectories, decodeRepositoryText } from './repository.js';
import { scanMedia, MAX_MEDIA_SIZE } from './media-files.js';

// A single immutable, shallow clone. The index and verified pack are shared only
// for this snapshot. Reads never populate the working tree or follow symlinks.
export class GitSnapshot {
  private trees = new Map<string, Promise<Map<string, TreeEntry>>>();
  private mediaSizes = new Map<string, number>();
  private mediaListing?: Promise<MediaListing>;
  private config?: Promise<FileSnapshot | null>;

  constructor(
    readonly directory: string,
    readonly head: string,
    private cache: object,
    private scope: string,
  ) {}

  private async entries(directory: string) {
    let oid = this.head;
    for (const part of directory ? directory.split('/') : []) {
      const entry = (await this.tree(oid)).get(part);
      if (entry?.mode === '120000') throw new StudioError(400, '不允许读写符号链接');
      if (entry?.type !== 'tree') return new Map<string, TreeEntry>();
      oid = entry.oid;
    }
    return this.tree(oid);
  }

  private tree(oid: string) {
    let pending = this.trees.get(oid);
    if (!pending) {
      pending = git.readTree({ fs, dir: this.directory, cache: this.cache, oid })
        .then(({ tree }) => new Map(tree.map(entry => [entry.path, entry])));
      this.trees.set(oid, pending);
    }
    return pending;
  }

  private async file(path: string) {
    const parts = path.split('/');
    const filename = parts.pop()!;
    const entries = await this.entries(parts.join('/'));
    const entry = entries.get(filename);
    if (!entry) return null;
    if (entry.mode === '120000') throw new StudioError(400, '不允许读写符号链接');
    if (entry.type !== 'blob') throw new StudioError(400, '请选择文件');
    return entry;
  }

  private async bytes(oid: string) {
    const { blob } = await git.readBlob({ fs, dir: this.directory, cache: this.cache, oid });
    return blob;
  }

  read(path: string) {
    if (path === 'config.toml') {
      this.config ??= this.readFile(path);
      return this.config.then(file => file && { ...file });
    }
    return this.readFile(path);
  }

  private async readFile(path: string): Promise<FileSnapshot | null> {
    const entry = await this.file(path);
    if (!entry) return null;
    const text = decodeRepositoryText(await this.bytes(entry.oid));
    return { path, text, revision: gitBlobRevision(this.scope, path, entry.oid) };
  }

  async listMarkdown(mode: 'documents'): Promise<FileSnapshot[]>;
  async listMarkdown(mode: 'summary' | 'validation'): Promise<Pick<FileSnapshot, 'path' | 'text'>[]>;
  async listMarkdown(mode: 'documents' | 'summary' | 'validation') {
    const directories = mode === 'validation' ? ['content'] : contentDirectories;
    const files: Pick<FileSnapshot, 'path' | 'text'>[] = [];
    const walk = async (directory: string) => {
      const entries = await this.entries(directory);
      for (const entry of entries.values()) {
        if (entry.path.startsWith('.') || entry.mode === '120000') continue;
        const path = directory + '/' + entry.path;
        if (entry.type === 'tree') {
          await walk(path);
        } else if (entry.type === 'blob' && path.endsWith('.md')) {
          if (mode !== 'validation') validateRepositoryPath(path);
          const text = decodeRepositoryText(await this.bytes(entry.oid));
          const revision = mode === 'documents' ? { revision: gitBlobRevision(this.scope, path, entry.oid) } : {};
          files.push({ path, text, ...revision });
        }
      }
    };
    for (const directory of directories) await walk(directory);
    return files;
  }

  async mediaPreview(path: string, ifNoneMatch?: string) {
    const entry = await this.file(path);
    if (!entry) return null;
    const etag = `"${entry.oid}"`;
    const mime = imageMime(path)!;
    if (ifNoneMatch === etag) return { etag, mime, data: null };
    const data = await this.bytes(entry.oid);
    this.mediaSizes.set(entry.oid, data.byteLength);
    if (data.byteLength > MAX_MEDIA_SIZE) throw new StudioError(413, '图片超过 20 MB 预览限制');
    return { etag, mime, data };
  }

  async readMedia(path: string): Promise<MediaFile | null> {
    const image = await this.mediaPreview(path);
    return image?.data ? { data: image.data, mime: image.mime, sourceVersion: image.etag.slice(1, -1) } : null;
  }

  private async mediaSize(oid: string) {
    const cached = this.mediaSizes.get(oid);
    if (cached !== undefined) return cached;
    const size = (await this.bytes(oid)).byteLength;
    this.mediaSizes.set(oid, size);
    return size;
  }

  async listMedia() {
    this.mediaListing ??= scanMedia(async directory => {
      const entries = await this.entries(directory);
      return [...entries.values()].filter(entry => entry.mode !== '120000' && entry.type !== 'commit').map(entry => ({
        name: entry.path,
        directory: entry.type === 'tree',
        metadata: async () => ({ size: await this.mediaSize(entry.oid), sourceVersion: entry.oid }),
      }));
    });
    return structuredClone(await this.mediaListing);
  }
}
