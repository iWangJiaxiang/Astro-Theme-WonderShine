import './buffer.js';
import { Buffer } from 'buffer';
import {
  indexPack, listServerRefs, packObjects, readCommit, readTree, resolveRef,
  type AuthCallback, type HttpClient,
} from 'isomorphic-git';
import { StudioError } from '../core/errors.js';
import type { GitMaintenance } from '../shared/workspace.js';
import { workspaceChanged, type WorkspaceReviewAdapter } from '../shared/workspace-confirmation.js';
import { ensureDirectory, missingFile, type WorkspaceFiles } from './filesystem.js';
import type { WorkspaceProfile } from './hosting.js';
import { withWorkspaceLock } from './queue.js';

interface MaintenanceOptions {
  files: WorkspaceFiles;
  root: string;
  profile: WorkspaceProfile;
  reviews: WorkspaceReviewAdapter;
  http: HttpClient;
  onAuth: AuthCallback;
  /** Inspect under the existing workspace lock, including the engine's write guards. */
  inspect(): Promise<{ head: string | null; rows: unknown[] }>;
}

const protectedData = () => new StudioError(409, '仓库含有其他分支、标签、储藏记录、恢复引用或特殊 Git 数据，无法安全瘦身。');
const outOfSync = () => new StudioError(409, '当前提交与远端分支不一致，请先同步 Git。');

async function inventory(files: WorkspaceFiles, directory: string) {
  const entries = new Map<string, number>();
  async function visit(path: string, prefix: string) {
    for (const name of await files.readdir(path)) {
      const child = path + '/' + name;
      const info = await files.lstat(child);
      if (info.isSymbolicLink()) throw protectedData();
      if (info.isFile()) entries.set(prefix + name, info.size);
      else if (info.isDirectory()) await visit(child, prefix + name + '/');
      else throw protectedData();
    }
  }
  await visit(directory, '');
  return entries;
}

// A reset or amended commit can leave unpublished work reachable only via a reflog.
async function checkReflogs(files: WorkspaceFiles, root: string, logs: string[], head: string) {
  const pending = new Set<string>();
  for (const name of logs) {
    const contents = await files.readFile(root + '/.git/logs/' + name, 'utf8');
    for (const line of String(contents).split('\n')) {
      if (!line) continue;
      const match = /^([a-f0-9]{40}) ([a-f0-9]{40}) /.exec(line);
      if (!match) throw protectedData();
      pending.add(match[1]);
      pending.add(match[2]);
    }
  }
  pending.delete('0'.repeat(40));
  pending.delete(head);
  const git = { fs: { promises: files }, dir: root, cache: {} };
  const queue = [head];
  const seen = new Set<string>();
  while (pending.size && queue.length) {
    const oid = queue.pop()!;
    if (seen.has(oid)) continue;
    seen.add(oid);
    let entry;
    try {
      entry = await readCommit({ ...git, oid });
    } catch (error) {
      if ((error as { code?: string })?.code === 'NotFoundError') throw protectedData();
      throw error;
    }
    for (const parent of entry.commit.parent) {
      pending.delete(parent);
      queue.push(parent);
    }
  }
  if (pending.size) throw protectedData();
}

// Only the current branch and its tracking refs may depend on this object store.
// Reject unfamiliar files instead of removing them with a recursive directory delete.
async function inspectStorage(files: WorkspaceFiles, root: string, branch: string, head: string) {
  const gitdir = root + '/.git';
  const names = new Set(await files.readdir(gitdir));
  if (['worktrees', 'commondir', 'modules', 'reftable', 'ORIG_HEAD', 'index.lock', 'HEAD.lock', 'shallow.lock', 'packed-refs.lock']
    .some(name => names.has(name))) throw protectedData();
  const allowed = new Set(['heads/' + branch, 'remotes/origin/' + branch, 'remotes/origin/HEAD']);
  const refs = await inventory(files, gitdir + '/refs');
  if (names.has('packed-refs')) {
    const packed = await files.readFile(gitdir + '/packed-refs', 'utf8');
    for (const line of String(packed).split('\n')) {
      if (!line || line.startsWith('#')) continue;
      const match = /^[a-f0-9]{40} refs\/(.+)$/.exec(line);
      if (!match || !line.startsWith(head + ' ')) throw protectedData();
      refs.set(match[1], 0);
    }
  }
  const git = { fs: { promises: files }, dir: root };
  if (!refs.has('remotes/origin/' + branch)) throw outOfSync();
  for (const name of refs.keys()) {
    if (!allowed.has(name)) throw protectedData();
    if (await resolveRef({ ...git, ref: 'refs/' + name }) !== head) throw outOfSync();
  }
  const logs = names.has('logs') ? [...(await inventory(files, gitdir + '/logs')).keys()] : [];
  for (const name of logs) {
    if (name !== 'HEAD' && !(name.startsWith('refs/') && allowed.has(name.slice(5)))) throw protectedData();
  }
  await checkReflogs(files, root, logs, head);
  const objects = await inventory(files, gitdir + '/objects');
  let bytes = 0;
  for (const [name, size] of objects) {
    const loose = /^[a-f0-9]{2}\/[a-f0-9]{38}$/.test(name);
    const packed = /^pack\/pack-[a-f0-9]{40}\.(pack|idx|rev)$/.test(name);
    if (!loose && !packed) throw protectedData();
    bytes += size;
  }
  return { objects, bytes, logs };
}

// The commit object is kept byte-for-byte. Its parents are outside the shallow
// boundary. Gitlinks refer to a different repository and must not be traversed.
async function snapshotObjects(files: WorkspaceFiles, root: string, head: string) {
  const git = { fs: { promises: files }, dir: root, cache: {} };
  const { commit } = await readCommit({ ...git, oid: head });
  const objects = new Set([head, commit.tree]);
  const trees = [commit.tree];
  while (trees.length) {
    const { tree } = await readTree({ ...git, oid: trees.pop()! });
    for (const entry of tree) {
      if (entry.type === 'commit' || objects.has(entry.oid)) continue;
      objects.add(entry.oid);
      if (entry.type === 'tree') trees.push(entry.oid);
    }
  }
  return { git, objects };
}

// A shallow marker alone can hide objects still stored in the same pack.
// The v2 index lists every object ID after its header and 256-entry fanout table.
async function matchesIndex(files: WorkspaceFiles, path: string, objects: Set<string>) {
  const bytes = await files.readFile(path);
  if (typeof bytes === 'string') return false;
  const index = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const start = 8 + 256 * 4;
  if (index.length < start + 28 * objects.size + 40) return false;
  if (index.readUInt32BE(0) !== 0xff744f63 || index.readUInt32BE(4) !== 2) return false;
  if (index.readUInt32BE(start - 4) !== objects.size) return false;
  const expected = [...objects].sort();
  return expected.every((oid, position) => {
    const offset = start + position * 20;
    return index.toString('hex', offset, offset + 20) === oid;
  });
}

// Release the source pack cache and output buffer before re-reading the new
// pack to build its index. A media-heavy workspace can be large on mobile.
async function writeSnapshot(files: WorkspaceFiles, root: string, head: string, path: string) {
  const { git, objects } = await snapshotObjects(files, root, head);
  const { filename, packfile } = await packObjects({ ...git, oids: [...objects] });
  if (!packfile) throw new StudioError(409, '新 Git 数据包校验失败，已保留原有历史。');
  await files.writeFile(path, packfile, { flag: 'wx' });
  return { filename, objects, size: packfile.byteLength };
}

export function createGitMaintenance(options: MaintenanceOptions): GitMaintenance {
  const { files, root, profile, reviews, http, onAuth, inspect } = options;
  const gitdir = root + '/.git';

  async function localReview() {
    if (profile.source === 'local') throw protectedData();
    const { head, rows } = await inspect();
    if (rows.length) throw new StudioError(409, '请先提交本地修改，再同步远端；未保存到 Git 的内容不会被覆盖');
    if (!head) throw outOfSync();
    return { scope: 'compact:' + root, branch: profile.branch, head, rows: [] };
  }

  async function checkWorkspace() {
    const review = await localReview();
    const { head, branch } = review;
    const storage = await inspectStorage(files, root, branch, head);
    const ref = 'refs/heads/' + branch;
    let remote;
    try {
      remote = await listServerRefs({ http, onAuth, url: profile.url, protocolVersion: 1, prefix: ref });
    } catch (error) {
      if (error instanceof StudioError) throw error;
      const status = (error as { data?: { statusCode?: number } })?.data?.statusCode;
      if (status === 401 || status === 403) throw new StudioError(403, '仓库授权失败，请重新登录或更新访问令牌');
      throw new StudioError(502, '暂时无法连接 Git 远端，本地文件和提交已保留');
    }
    if (!remote.some(entry => entry.ref === ref && entry.oid === head)) throw outOfSync();
    return { ...storage, review };
  }

  return {
    review: () => withWorkspaceLock(root, async () => {
      const { review, bytes, objects } = await checkWorkspace();
      const result = { branch: review.branch, head: review.head, beforeBytes: bytes };
      const index = [...objects.keys()].find(name => name.endsWith('.idx'));
      if (objects.size === 2 && index && objects.has(index.replace(/\.idx$/, '.pack'))) {
        try {
          const shallow = await files.readFile(gitdir + '/shallow', 'utf8');
          if (String(shallow).trim() === review.head) {
            const snapshot = await snapshotObjects(files, root, review.head);
            if (await matchesIndex(files, gitdir + '/objects/' + index, snapshot.objects)) return result;
          }
        } catch (error) {
          if (!missingFile(error)) throw error;
        }
      }
      const { confirmation } = await reviews.store.createReview(review, reviews.source);
      return { ...result, confirmation };
    }),

    compact: confirmation => withWorkspaceLock(root, async () => {
      const review = await localReview();
      await reviews.store.validateReview(confirmation, review, reviews.source);
      const temporary = '.git/studio-compact-' + crypto.randomUUID();
      const prefix = root + '/' + temporary;
      try {
        const { filename, objects, size } = await writeSnapshot(files, root, review.head, prefix + '.pack');
        const { oids } = await indexPack({ fs: { promises: files }, dir: root, filepath: temporary + '.pack' });
        if (oids.length !== objects.size || oids.some(oid => !objects.has(oid))
          || !await matchesIndex(files, prefix + '.idx', objects)) {
          throw new StudioError(409, '新 Git 数据包校验失败，已保留原有历史。');
        }
        const afterBytes = size + (await files.lstat(prefix + '.idx')).size;
        await files.writeFile(prefix + '.shallow', review.head + '\n', { flag: 'wx' });

        // Recheck after packing. Never remove an old object until the complete
        // new pack, index and shallow boundary have all been installed.
        const current = await checkWorkspace();
        if (current.review.head !== review.head || current.review.branch !== review.branch) {
          throw new StudioError(409, workspaceChanged);
        }
        if (afterBytes >= current.bytes) {
          throw new StudioError(409, '重新打包无法节省磁盘空间，已保留原有历史。');
        }
        const pack = 'pack/' + filename;
        const index = pack.replace(/\.pack$/, '.idx');
        const store = gitdir + '/objects/';
        await ensureDirectory(files, store + 'pack');
        await files.rename(prefix + '.pack', store + pack);
        try {
          await files.rename(prefix + '.idx', store + index);
          await files.rename(prefix + '.shallow', gitdir + '/shallow');
        } catch (error) {
          // A retry can use an existing pack with the same content hash.
          if (!current.objects.has(index)) await files.unlink(store + index).catch(() => {});
          if (!current.objects.has(pack)) await files.unlink(store + pack).catch(() => {});
          throw error;
        }
        try {
          for (const log of current.logs) await files.unlink(gitdir + '/logs/' + log);
          // Remove each retired index before its pack so an interrupted cleanup
          // never leaves Git looking up objects in a missing pack.
          for (const name of [...current.objects.keys()].sort()) {
            if (name !== pack && name !== index) await files.unlink(store + name);
          }
        } catch {
          throw new StudioError(500, '已保留最新提交，但部分旧对象未清理。请检查磁盘权限后重试。');
        }
        return { beforeBytes: current.bytes, afterBytes };
      } finally {
        for (const extension of ['.pack', '.idx', '.shallow']) {
          await files.unlink(prefix + extension).catch(() => {});
        }
      }
    }),
  };
}
