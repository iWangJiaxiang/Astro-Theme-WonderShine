import './buffer.js';
import {
  checkout,
  commit,
  currentBranch,
  deleteRef,
  push,
  resolveRef,
  statusMatrix,
  writeRef,
  type FsClient,
  type HttpClient,
} from 'isomorphic-git';
import type { Repository } from '../shared/repository.js';
import type { PreparePublication, Publication } from '../shared/publication.js';
import { StudioError } from '../core/errors.js';
import { buildSnapshotTree } from './branch-save.js';

interface Target {
  fs: FsClient;
  dir: string;
  branch: string;
  url: string;
  http: HttpClient;
  onAuth: () => { username: string; password: string } | Promise<{ username: string; password: string }>;
  author: { name: string; email: string };
}

export function checkSelection(
  rows: readonly (readonly [string, number, number, number])[],
  plan: Publication,
) {
  const filepaths = plan.files.map((file) => file.path);
  const deleting = plan.files.some((file) => file.data === null);
  for (const [path, before, worktree, index] of rows) {
    if (before === worktree && before === index) continue;
    // Shared configuration changes and pending references cannot be inferred from
    // the candidate. A deletion must check both the published and local sources.
    if (
      deleting ||
      before !== index ||
      filepaths.includes(path) ||
      plan.dependencies?.includes(path) ||
      !path.startsWith('content/') ||
      !path.endsWith('.md') ||
      path.includes('/_index.')
    ) {
      throw new StudioError(409, '还有其他修改需要先处理。本次没有发送，草稿已保留。');
    }
  }
}

/** Called with the checkout locked and origin freshly fetched (or in a disposable clone).
 * Do not stage files, move HEAD or expose draft photos before the remote accepts the update. */
export async function publishSelection(target: Target, repository: Repository, prepare: PreparePublication) {
  const { fs, dir, branch, author, http, url, onAuth } = target;
  const options = { fs, dir };
  const localRef = 'refs/heads/' + branch;
  const head = await resolveRef({ ...options, ref: 'HEAD' });
  const remote = await resolveRef({ ...options, ref: 'refs/remotes/origin/' + branch });
  const sameHead = async () =>
    (await currentBranch(options)) === branch && (await resolveRef({ ...options, ref: 'HEAD' })) === head;
  if (!author.name.trim() || !author.email.trim())
    throw new StudioError(400, '请在连接设置中填写提交者名称和邮箱');
  if (remote !== head || !(await sameHead())) {
    throw new StudioError(409, '站点有其他更新，请先同步。当前内容尚未发送。');
  }

  const plan = await prepare(repository);
  const filepaths = plan.files.map((file) => file.path);
  const rows = await statusMatrix({
    ...options,
    refresh: false,
    filter: (path) => !path.startsWith('.studio-'),
  });
  checkSelection(rows, plan);

  const { tree, original } = await buildSnapshotTree(options, head, plan.files, plan.move);
  if (tree === original) return { ...plan.receipt, commit: head };
  const ref = 'refs/heads/studio-send-' + crypto.randomUUID();
  try {
    const oid = await commit({ ...options, ref, tree, parent: [head], author, message: plan.message });
    const update = { ...options, ref: oid, filepaths, noUpdateHead: true, nonBlocking: true, batchSize: 8 };
    await checkout({ ...update, dryRun: true });
    if (!(await sameHead())) throw new StudioError(409, '工作区已变化，请刷新并重新确认提交范围');
    try {
      const pushed = await push({
        ...options,
        http,
        url,
        onAuth,
        ref,
        remoteRef: localRef,
        remote: 'origin',
        force: false,
        onPrePush: ({ remoteRef }) => remoteRef.oid === head,
      });
      if (!pushed.ok) throw new Error('Push rejected');
    } catch (error) {
      const code = (error as { data?: { statusCode?: number } }).data?.statusCode;
      if (code === 401 || code === 403) throw new StudioError(403, '仓库授权失败，请重新登录或更新访问令牌');
      throw new StudioError(409, '无法确认是否发出，请刷新检查后再重试。');
    }
    const receipt = { ...plan.receipt, commit: oid };
    try {
      if (!(await sameHead())) return { ...receipt, refreshRequired: true };
      await checkout(update);
      if (!(await sameHead())) return { ...receipt, refreshRequired: true };
      await writeRef({ ...options, ref: localRef, value: oid, force: true });
    } catch {
      // A confirmed remote write must never turn into another upload.
      return { ...receipt, refreshRequired: true };
    }
    return receipt;
  } finally {
    await deleteRef({ ...options, ref }).catch(() => {});
  }
}
