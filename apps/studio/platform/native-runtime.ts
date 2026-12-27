import type { PreparePublication } from '../shared/publication.js';
import { publishSelection } from './publish-selection';
import { withWorkspaceLock } from './queue';
import { fetchWorkspace } from './fetch-workspace';
import { appPlatform } from './app-platform';
import type { ProgressCallback } from 'isomorphic-git';
import { NativeAiController } from './native-ai';
import { appDataDir } from '@tauri-apps/api/path';
import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import type { Inspection } from './git-status';
import { StudioError } from '../core/errors';
import { mkdir } from '@tauri-apps/plugin-fs';
import { fetch as nativeFetch } from '@tauri-apps/plugin-http';
import { createContentTransport } from '../core/transport';
import { createSummaryRuntime } from '../core/summary-runtime';
import type { SummaryIndexStore } from '../core/summary-index';
import { createNativeSummaryStore } from './summary-store';
import { validateMediaPath } from '../core/media-validation';
import { setMediaResolver } from '../shared/media';
import { setApiTransport } from '../src/api';
import { invalidateMediaListing, setMediaPreviewLoader } from '../src/media-store';
import { setMediaImageLoader } from '../src/components/MediaPreviewImage';
import { tauriFiles } from './tauri-filesystem';
import { FileRepository } from './file-repository';
import { workspaceCredential } from './git-vault';
import type { GitGrant } from './provider-auth';
import { nativeGitCredential } from './git-credential';
import { createGitHttp } from './git-http';
import { validateProfile, validateRemote, type WorkspaceProfile } from './hosting';
import { createLoadDiagnostics } from './load-diagnostics';
import { nativeReviewSource, openNativeWorkspaceReviews } from './review-store';
import { comparePathComponents, ensureDirectory, type MediaScan } from './filesystem';
import { createNativeMediaIndex } from './media-index';
import { createNativeMediaImageLoader } from './media-thumbnails';

const summaryRoots = ['articles', 'pages', 'collections', 'threads', 'topics'];
const summaryOrder = (a: string, b: string) => summaryRoots.indexOf(a.split('/')[1]) - summaryRoots.indexOf(b.split('/')[1]) || comparePathComponents(a, b);

export async function connectNativeWorkspace(profile: WorkspaceProfile, token: string, onDisconnect: () => void, onProgress?: ProgressCallback, summaryStore?: SummaryIndexStore, allowClone = true, grant?: GitGrant, includeSubmodules = false): Promise<() => void> {
  validateProfile(profile, { allowAutomaticBranch: true });
  const base = (await appDataDir()).replace(/\\/g, '/').replace(/\/$/, '');
  const folder = base + '/workspaces/' + profile.id;
  const root = profile.source === 'local' ? profile.localPath! : folder + '/repo', state = folder + '/state';
  const files = profile.source === 'local' ? tauriFiles(base, [root]) : tauriFiles(base, [], root);
  const checkoutRoot = root.replace(/\\/g, '/').replace(/\/$/, '');
  if (state === checkoutRoot || state.startsWith(checkoutRoot + '/') || checkoutRoot.startsWith(state + '/')) {
    throw new Error('Git 工作区与状态目录必须分开存储');
  }
  await mkdir(base, { recursive: true });
  await ensureDirectory(files, folder);
  if (profile.source === 'local') {
    const { inspectLocalRepository } = await import('./local-workspace');
    const detected = await inspectLocalRepository(files, root);
    Object.assign(profile, { branch: detected.branch, url: detected.url });
  }
  let httpsRemote = false;
  try { validateRemote(profile.url); httpsRemote = true; } catch { /* Local-only and SSH repositories can be edited offline. */ }
  const httpFor = (url: string) => createGitHttp(url, (input, init) => nativeFetch(input, { ...init, maxRedirections: 0 }));
  const http = httpsRemote ? httpFor(profile.url)
    : { request: async (): Promise<never> => { throw new Error('App 同步需要 HTTPS 远端；本地保存和提交仍可使用'); } };
  // Recover derived review locks only under the process-lifetime native owner,
  // before opening Git or exposing any workspace operation to the transport.
  await ensureDirectory(files, state);
  const reviewStore = await openNativeWorkspaceReviews(state, base);
  const reviews = { store: reviewStore, source: nativeReviewSource(root) };
  const credential = workspaceCredential(profile, grant || (token ? { token } : undefined));
  const localPath = profile.source === 'local' ? root : null;
  // Only bulk read-only projections use this path. Opening an individual
  // document and computing write revisions still take the snapshot locks.
  files.readMarkdown = async validation => {
    const options = { workspaceId: profile.id, localPath, validation };
    const documents: { path: string; text: string }[] = [];
    try {
      const paths = await invoke<string[]>('native_workspace_markdown', { ...options, paths: null });
      let offset = 0;
      while (offset < paths.length) {
        const batch = paths.slice(offset, offset + 64);
        const texts = await invoke<(string | null)[]>('native_workspace_markdown', { ...options, paths: batch });
        // The native reader can stop early to bound the response size.
        if (!texts.length || texts.length > batch.length) throw new Error('无法读取工作区内容');
        for (const text of texts) {
          const path = paths[offset++];
          if (text !== null) documents.push({ path, text });
        }
      }
      return documents;
    } catch (error) {
      if (error === '文件超过编辑或预览限制' || error === '仓库文件过多，请缩小工作区') throw new StudioError(413, error);
      if (error === '不允许读写符号链接') throw new StudioError(400, error);
      throw new StudioError(500, '无法读取工作区内容');
    }
  };
  files.scanMedia = async () => {
    try { return await invoke<MediaScan>('native_workspace_media', { workspaceId: profile.id, localPath }); }
    catch { throw new StudioError(500, '无法读取媒体目录'); }
  };
  async function readNativeStatus() {
    try { return await invoke<Inspection | null>('native_workspace_status', { profile, localPath }); }
    catch (error) { throw new StudioError(409, typeof error === 'string' ? error : '无法读取 Git 工作区'); }
  }
  const git = appPlatform() !== 'desktop'
    ? (await import('./mobile-git')).mobileGit(files, root, state, profile, credential.password, reviews, http)
    : new (await import('./git-engine')).NativeGitEngine(files, root, state, profile, http,
      async () => ({ username: profile.username || 'oauth2', password: await credential.password() }), reviews, httpFor,
      readNativeStatus);
  const diagnostics = createLoadDiagnostics(localStorage);
  const progress = diagnostics.progress(onProgress);
  try { await diagnostics.measure('git-open', () => git.open(progress.onProgress, allowClone, includeSubmodules)); }
  finally { progress.finish(); }
  const local = new FileRepository(files, root, state, () => git.assertWritable());
  await diagnostics.measure('recovery', () => local.recover());
  const checkout = Object.assign(local, {
    mode: 'git' as const, workspace: git,
    publishSelection: !httpsRemote ? undefined : (prepare: PreparePublication) => {
      if ('sendSelection' in git) return git.sendSelection(local, prepare);
      return withWorkspaceLock(root, async () => {
        await git.assertWritable();
        validateRemote(profile.url);
        const target = {
          fs: { promises: files }, dir: root, http, url: profile.url, branch: profile.branch,
          onAuth: async () => ({ username: profile.username || 'oauth2', password: await credential.password() }),
          author: { name: profile.authorName, email: profile.authorEmail },
        };
        await fetchWorkspace(files, target);
        return publishSelection(target, local, prepare);
      });
    },
  });
  // Bind persisted projections to the actual checkout, not merely a recent-list ID.
  const gitDirectory = profile.source === 'local' ? undefined : await files.lstat(root + '/.git').catch(() => undefined);
  const managed = !!gitDirectory?.isDirectory() && !gitDirectory.isSymbolicLink();
  const scope = [profile.id, profile.source ?? 'clone', root, profile.url, profile.branch];
  if (managed && gitDirectory) scope.push(JSON.stringify([gitDirectory.dev, gitDirectory.ino, gitDirectory.ctimeMs]));
  const summaryScope = JSON.stringify(['native-summary-v1', ...scope]);
  const media = createNativeMediaIndex(checkout, files, state, base, JSON.stringify(scope), managed);
  const { repository } = media;
  if (!summaryStore) {
    try { summaryStore = createNativeSummaryStore(files, state, base); }
    catch { /* Optional preview storage must not prevent opening a workspace. */ }
  }
  if (httpsRemote && token) await credential.persistInitial();
  const runtime = createSummaryRuntime(repository, { scope: summaryScope, store: summaryStore, managedOrder: managed ? summaryOrder : undefined });
  const ai = new NativeAiController(runtime.repository, (input, init) => nativeFetch(input, { ...init, maxRedirections: 0 }), localStorage, profile.id);
  if (httpsRemote) nativeGitCredential.current = credential;
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true; diagnostics.dispose(); ai.dispose(); runtime.dispose(); media.dispose(); credential.dispose();
    if (nativeGitCredential.current === credential) delete nativeGitCredential.current;
    setMediaImageLoader(); setMediaPreviewLoader(); setMediaResolver(); setApiTransport();
  };
  const transport = createContentTransport(repository, {
    downloadImage: (url, signal) => nativeFetch(url.href, {
      signal, credentials: 'omit', maxRedirections: 0, headers: { Accept: 'image/*' },
    }),
    runtime,
    externallyEditable: !managed,
    ai,
    themeFetch: (input, init) => nativeFetch(input, { ...init, maxRedirections: 0 }),
    aiUsesObservedRepository: true,
    identity: { id: profile.id, name: profile.authorName || profile.label },
    onLogout: () => {
      dispose();
      onDisconnect();
    },
  });
  setMediaResolver((path, version) => { validateMediaPath(path); return convertFileSrc(root + '/' + path) + `?v=${version}`; });
  setMediaImageLoader(createNativeMediaImageLoader(files, root, JSON.stringify(scope), repository, managed, media.thumbnailSource));
  setMediaPreviewLoader(managed ? undefined : media.preview);
  setApiTransport((path, init) => {
    if (disposed) return Promise.reject(new Error('连接已更换，请重试'));
    const request = new Request(new URL('/api' + path, 'https://studio.local'), init);
    const endpoint = new URL(request.url).pathname;
    if (request.method === 'GET' && endpoint === '/api/content') return diagnostics.measure('content-request', () => transport(request));
    if (request.method === 'GET' && endpoint === '/api/media') return diagnostics.measure('media-request', () => transport(request));
    if (request.method === 'POST' && ['/api/thread/publish', '/api/media/delete', '/api/workspace/sync', '/api/workspace/publish', '/api/workspace/discard', '/api/workspace/merge'].includes(endpoint)) {
      return transport(request).finally(() => { if (!disposed) invalidateMediaListing(); });
    }
    return transport(request);
  }, true);
  return dispose;
}
