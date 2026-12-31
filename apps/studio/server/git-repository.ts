import type { PreparePublication } from '../shared/publication.js';
import { publishSelection } from '../platform/publish-selection.js';
import type { WriteGuard, RepositoryWrite } from './repository.js';
import { headingAliasesPath } from '../shared/repository.js';
import fs from 'node:fs';
import { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { readGitBody } from '../shared/git-response.js';
import type { MediaFile, MediaListing, MediaUploadResult } from '../shared/media.js';
import { validateUpload } from './media-upload.js';
import { validateMediaPath } from './media-files.js';
import { GitSnapshot } from './git-snapshot.js';
import { MediaCheckout } from './media-checkout.js';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import git from 'isomorphic-git';
import type { HttpClient } from 'isomorphic-git';
import type { FileSnapshot, SaveResult } from '../shared/types.js';
import { LocalRepository, type Repository, validateRepositoryPath } from './repository.js';
import { checkGitAccess, StudioError } from '../core/errors.js';
import { gitBlobRevision } from '../core/revision.js';

export interface GitOptions { url: string; branch: string; username: string; token: string; name: string; email: string }
export function validateGitOptions(options: GitOptions): void {
  const url = new URL(options.url);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw new Error('Git URL 必须是无内嵌凭据的 HTTPS 地址');
  if (!/^[\w][\w/.-]*$/.test(options.branch) || options.branch.includes('..') || options.branch.endsWith('/') || options.branch.split('/').some(part => part.endsWith('.lock') || part.endsWith('.') || part.startsWith('.'))) throw new Error('Git 分支名称无效');
}
export function gitHttp(url: string): HttpClient {
  const origin = new URL(url).origin;
  return { request: async request => {
    // Never forward repository credentials through redirects or to another host.
    if (new URL(request.url).origin !== origin) throw new Error('Git 请求越过配置的域名');
    const timeout = AbortSignal.timeout(30_000);
    const options: RequestInit & { duplex?: 'half' } = {
      method: request.method,
      headers: request.headers,
      redirect: 'error',
      signal: request.signal ? AbortSignal.any([request.signal, timeout]) : timeout,
    };
    if (request.body) {
      options.body = NodeReadableStream.from(request.body) as ReadableStream<Uint8Array>;
      options.duplex = 'half';
    }

    const response = await fetch(request.url, options);
    // Git can retry discovery with credentials without reading the challenge body.
    const authChallenge = request.method === 'GET' && (response.status === 401 || response.status === 203);
    if (authChallenge) await response.body?.cancel();
    return {
      url: response.url,
      method: request.method,
      statusCode: response.status,
      statusMessage: response.statusText,
      headers: Object.fromEntries(response.headers),
      body: readGitBody(authChallenge ? null : response.body),
    };
  } };
}
export class GitRepository implements Repository {
  readonly mode = 'git';
  get saveScope() { return this.options.url + ':' + this.options.branch; }
  constructor(private options: GitOptions) {
    validateGitOptions(options);
    this.http = gitHttp(options.url);
  }
  private http: HttpClient;
  private get revisionScope() {
    return JSON.stringify([new URL(this.options.url).href, this.options.branch]);
  }
  private localRepository(directory: string, cache: object): LocalRepository {
    const scope = this.revisionScope;
    return new LocalRepository(directory, { revision: async (path, text) => {
      const head = await git.resolveRef({ fs, dir: directory, ref: 'HEAD' });
      try {
        const { oid, blob } = await git.readBlob({ fs, dir: directory, oid: head, filepath: path, cache });
        // Never assign a committed blob identity to different working-tree text.
        // This also handles LocalRepository's intermediate, pre-add save result.
        return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(blob) === text ? gitBlobRevision(scope, path, oid) : null;
      } catch (error) {
        if ((error as { code?: string }).code === 'NotFoundError') return null;
        throw error;
      }
    } });
  }
  private readonly auth = () => ({ username: this.options.username, password: this.options.token });

  readKey(revalidate = false) {
    return this.readCheckout.readKey(revalidate);
  }

  private readCheckout = new MediaCheckout(async () => {
    const directory = await mkdtemp(join(tmpdir(), 'wondershine-read-'));
    const cache = {};
    const started = performance.now();
    try {
      await git.clone({
        fs, dir: directory, cache, http: this.http,
        url: this.options.url, ref: this.options.branch,
        singleBranch: true, depth: 1, noTags: true, noCheckout: true,
        onAuth: this.auth,
      });
      const head = await git.resolveRef({ fs, dir: directory, ref: 'HEAD' });
      console.info('Studio Git snapshot ready', {
        elapsedMs: Math.round(performance.now() - started),
        rssMiB: Math.round(process.memoryUsage.rss() / 1024 / 1024),
      });
      return new GitSnapshot(directory, head, cache, this.revisionScope);
    } catch (error) {
      console.error('Studio Git snapshot failed', {
        type: error instanceof Error ? error.name : 'unknown',
        elapsedMs: Math.round(performance.now() - started),
      });
      await rm(directory, { recursive: true, force: true });
      checkGitAccess(error, 'server');
      throw new StudioError(502, 'Git 操作失败，请检查仓库连接、权限和分支；本次修改尚未确认发布');
    }
  }, value => rm(value.directory, { recursive: true, force: true }), 5 * 60_000, {
    interval: 30_000,
    isCurrent: async snapshot => {
      const ref = 'refs/heads/' + this.options.branch;
      try {
        const refs = await git.listServerRefs({
          http: this.http, url: this.options.url, onAuth: this.auth, protocolVersion: 1, prefix: ref,
        });
        return refs.some(entry => entry.ref === ref && entry.oid === snapshot.head);
      } catch (error) {
        checkGitAccess(error, 'server');
        throw new StudioError(502, 'Git 操作失败，请检查仓库连接、权限和分支；本次修改尚未确认发布');
      }
    },
  });
  async listMedia(refresh = false): Promise<MediaListing> {
    return this.readCheckout.use(snapshot => snapshot.listMedia(), refresh);
  }
  async readMedia(path: string): Promise<MediaFile | null> {
    validateMediaPath(path);
    return this.readCheckout.use(snapshot => snapshot.readMedia(path));
  }
  mediaPreview(path: string, ifNoneMatch?: string) {
    validateMediaPath(path);
    return this.readCheckout.use(snapshot => snapshot.mediaPreview(path, ifNoneMatch));
  }
  clearReadCache() { this.readCheckout.clear(); }
  clearMediaCache() { this.clearReadCache(); }
  publishSelection(prepare: PreparePublication) {
    return this.checkout(async (repository, dir) => {
      try {
        return await publishSelection({
          fs, dir, http: this.http, onAuth: this.auth,
          url: this.options.url, branch: this.options.branch,
          author: { name: this.options.name, email: this.options.email },
        }, repository, prepare);
      } finally {
        this.clearMediaCache();
      }
    });
  }
  async uploadMedia(directory: string, name: string, data: Uint8Array): Promise<MediaUploadResult> {
    validateUpload(directory, name, data);
    return this.checkout(async (repo, dir) => {
      const saved = await repo.uploadMedia(directory, name, data);
      await git.add({ fs, dir, filepath: saved.item.path });
      const commit = await git.commit({ fs, dir, message: `feat(media): upload ${saved.item.path}`,
        author: { name: this.options.name, email: this.options.email } });
      try {
        const pushed = await git.push({ fs, http: this.http, dir, remote: 'origin', ref: this.options.branch,
          force: false, onAuth: this.auth });
        if (!pushed.ok) throw new Error('push rejected');
      } catch (error) {
        checkGitAccess(error, 'server');
        throw new StudioError(409, 'Git 推送未确认，请刷新媒体库检查图片是否已保存后再重试');
      }
      finally { this.clearMediaCache(); }
      return { ...saved, commit };
    });
  }
  private async checkout<T>(operation: (repo: LocalRepository, directory: string) => Promise<T>): Promise<T> {
    const directory = await mkdtemp(join(tmpdir(), 'wondershine-studio-'));
    const cache = {};
    try {
      await git.clone({ fs, cache, http: this.http, dir: directory, url: this.options.url, ref: this.options.branch,
        singleBranch: true, depth: 1, noTags: true, onAuth: this.auth });
      return await operation(this.localRepository(directory, cache), directory);
    } catch (error) {
      checkGitAccess(error, 'server');
      throw new StudioError(502, 'Git 操作失败，请检查仓库连接、权限和分支；本次修改尚未确认发布');
    } finally { this.clearReadCache(); await rm(directory, { recursive: true, force: true }); }
  }
  async read(path: string): Promise<FileSnapshot | null> {
    validateRepositoryPath(path);
    return this.readCheckout.use(snapshot => snapshot.read(path));
  }
  readHeadingAliases() {
    return this.readCheckout.use(snapshot => snapshot.read(headingAliasesPath));
  }
  async list(): Promise<FileSnapshot[]> {
    return this.readCheckout.use(snapshot => snapshot.listMarkdown('documents'));
  }
  async listForSummary(): Promise<Pick<FileSnapshot, 'path' | 'text'>[]> {
    return this.readCheckout.use(snapshot => snapshot.listMarkdown('summary'));
  }
  async listContentForValidation(): Promise<Pick<FileSnapshot, 'path' | 'text'>[]> {
    return this.readCheckout.use(snapshot => snapshot.listMarkdown('validation'));
  }
  async write(path: string, text: string | null, expectedRevision: string | null, guard?: WriteGuard): Promise<SaveResult> {
    return this.writeBatch([{ path, text, expectedRevision }], guard);
  }
  async writeBatch(entries: RepositoryWrite[], guard?: WriteGuard): Promise<SaveResult> {
    for (const entry of entries) validateRepositoryPath(entry.path);
    return this.checkout(async (repo, dir) => {
      const saved = await repo.writeBatch(entries, guard);
      for (const { path, text } of entries) {
        if (text === null) await git.remove({ fs, dir, filepath: path });
        else await git.add({ fs, dir, filepath: path });
      }
      const commit = await git.commit({ fs, dir, message: entries[0].commitMessage ?? `docs(content): ${entries[0].text === null ? 'remove' : 'update'} ${entries[0].path}`,
        author: { name: this.options.name, email: this.options.email } });
      try {
        const pushed = await git.push({ fs, http: this.http, dir, remote: 'origin', ref: this.options.branch,
          force: false, onAuth: this.auth });
        if (!pushed.ok) throw new Error('push rejected');
      } catch (error) {
        checkGitAccess(error, 'server');
        throw new StudioError(409, 'Git 推送未确认，可能有新提交或分支保护。请重新加载检查，勿重复覆盖');
      }
      const revision = entries[0].text === null ? '' : (await repo.read(entries[0].path))!.revision;
      return { ...saved, revision, commit, message: '已提交到 Git；网站是否上线请以部署平台结果为准' };
    });
  }
}
