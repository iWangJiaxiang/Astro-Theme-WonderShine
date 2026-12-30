import './buffer.js';
import { checkout, commit, currentBranch, findMergeBase, readTree, resolveRef, writeRef, writeTree, type FsClient, type TreeEntry } from 'isomorphic-git';
import { StudioError } from '../core/errors.js';
import type { MergeChoices, MergeFile, WorkspaceStatus } from '../shared/workspace.js';
import { workspaceChanged, type ReviewState, type WorkspaceReviewAdapter } from '../shared/workspace-confirmation.js';
import { mergeDocumentChanges } from './commit-review.js';
import { discardRows } from './discard-files.js';
import { managed } from './git-status.js';

type GitOptions = { fs: FsClient; dir: string };
type MergeOptions = GitOptions & { author: { name: string; email: string } };
export type MergeResolution = { confirmation: string; choices: MergeChoices };
type MergeTree = Array<TreeEntry | { path: string; children: MergeTree }>;

const unsupported = () => new StudioError(409, '无法自动合并，请在 Git 工具中处理；双方提交均已保留');
const changed = () => new StudioError(409, workspaceChanged);
const same = (left?: TreeEntry, right?: TreeEntry) => left?.oid === right?.oid && left?.mode === right?.mode;

/** Plan from immutable objects. Only a fully resolved plan can write a tree or commit. */
async function planMerge(options: MergeOptions, local: string, remote: string, choices?: MergeChoices) {
  const cache = {};
  const bases = await findMergeBase({ ...options, cache, oids: [local, remote] });
  if (bases.length !== 1) throw unsupported();
  const files: MergeFile[] = [];

  async function entries(oid?: string) {
    const tree = oid ? (await readTree({ ...options, cache, oid })).tree : [];
    return new Map(tree.map(entry => [entry.path, entry]));
  }

  async function mergeTrees(prefix: string, base?: string, ours?: string, theirs?: string): Promise<MergeTree> {
    const [before, left, right] = await Promise.all([entries(base), entries(ours), entries(theirs)]);
    const tree: MergeTree = [];
    for (const name of new Set([...left.keys(), ...right.keys()])) {
      const original = before.get(name);
      const localEntry = left.get(name);
      const remoteEntry = right.get(name);
      const path = prefix + name;
      if (!prefix && ['.studio-history', '.studio-write-lock'].includes(name)) throw unsupported();
      let next: TreeEntry | undefined;
      if (same(localEntry, remoteEntry) || same(original, remoteEntry)) {
        next = localEntry;
      } else if (same(original, localEntry)) {
        next = remoteEntry;
      } else if ([original, localEntry, remoteEntry].every(entry => !entry || entry.type === 'tree')) {
        // Removing the last document also removes its directory from a Git tree.
        // Never silently merge a directory deletion against an added subtree.
        const previousConflicts = files.length;
        const children = await mergeTrees(path + '/', original?.oid, localEntry?.oid, remoteEntry?.oid);
        if ((!localEntry || !remoteEntry) && files.length === previousConflicts) throw unsupported();
        if (children.length) tree.push({ path: name, children });
      } else {
        // A choice can only select a regular managed file or its deletion.
        // Directory replacements, symlinks and submodules need an external Git tool.
        if (!managed(path) || path.includes(':')) throw unsupported();
        for (const entry of [original, localEntry, remoteEntry]) {
          if (entry && (entry.type !== 'blob' || !['100644', '100755'].includes(entry.mode))) throw unsupported();
        }
        files.push({ path, local: !!localEntry, remote: !!remoteEntry });
        if (choices?.[path] === 'local') next = localEntry;
        if (choices?.[path] === 'remote') next = remoteEntry;
      }
      if (next) tree.push(next);
    }
    return tree;
  }

  const merged = await mergeTrees('', bases[0], local, remote);

  async function saveTree(entries: MergeTree): Promise<string> {
    const tree: TreeEntry[] = [];
    for (const entry of entries) {
      if ('children' in entry) {
        tree.push({ path: entry.path, type: 'tree', mode: '040000', oid: await saveTree(entry.children) });
      } else {
        tree.push(entry);
      }
    }
    return writeTree({ fs: options.fs, dir: options.dir, tree });
  }

  async function save() {
    if (files.length && !choices) throw new StudioError(409, '文件存在合并冲突，请在工作区同步中处理；双方提交均已保留');
    if (choices) {
      if (!files.length || typeof choices !== 'object' || Array.isArray(choices)) throw changed();
      if (Object.keys(choices).length !== files.length) throw changed();
      for (const { path } of files) {
        if (!Object.hasOwn(choices, path) || !['local', 'remote'].includes(choices[path])) throw changed();
      }
    }
    if (!options.author.name.trim() || !options.author.email.trim()) throw new StudioError(400, '请在连接设置中填写提交者名称和邮箱');
    const tree = await saveTree(merged);
    return commit({
      ...options, cache, tree, parent: [local, remote], noUpdateBranch: true,
      message: choices ? 'Resolve workspace merge conflicts' : 'Merge remote workspace changes',
    });
  }
  return { files, save };
}

/** Build a two-parent commit without touching HEAD, the index or working files. */
export async function mergeTarget(options: MergeOptions, local: string, remote: string) {
  const plan = await planMerge(options, local, remote);
  return plan.save();
}

/** The caller holds the workspace lock. A manual merge uses only the last fetched tip. */
export async function mergeWorkspace(
  options: MergeOptions,
  status: WorkspaceStatus,
  reviews: WorkspaceReviewAdapter,
  resolution: MergeResolution | undefined,
  apply: (target: string) => Promise<WorkspaceStatus>,
): Promise<WorkspaceStatus> {
  const { branch, head, remoteHead } = status;
  if (!status.canResolveMerge || status.dirty || !status.diverged || !head || !remoteHead) throw changed();
  if (resolution && !resolution.choices) throw changed();
  const plan = await planMerge(options, head, remoteHead, resolution?.choices);
  const snapshot: ReviewState = {
    scope: 'merge:' + options.dir + ':' + remoteHead,
    branch, head,
    rows: plan.files.map(file => {
      const present = Number(file.local);
      return [file.path, present, present, present];
    }),
  };
  // statusMatrix can miss a same-size edit within a second. Recheck actual
  // worktree bytes against HEAD and the index, including non-conflicting files.
  if ((await discardRows(options)).length) throw changed();
  if (!resolution) {
    const documentChanges = await mergeDocumentChanges(options, head, remoteHead, plan.files);
    const review = await reviews.store.createReview(snapshot, reviews.source);
    return {
      ...status, mergeFiles: plan.files, documentChanges,
      confirmation: review.confirmation, confirmationExpiresAt: review.expiresAt,
    };
  }
  await reviews.store.validateReview(resolution.confirmation, snapshot, reviews.source);
  return apply(await plan.save());
}

/** Use the same safe checkout and recovery journal for sync and local conflict resolution. */
export async function checkoutTarget(
  options: GitOptions & { nonBlocking?: boolean; batchSize?: number },
  branch: string,
  current: Pick<WorkspaceStatus, 'head' | 'remoteHead'>,
  target: string,
  journal: { begin(record: string): Promise<void>; clear(): Promise<void> },
) {
  const ref = 'refs/heads/' + branch;
  async function checkRefs() {
    if (await currentBranch(options) !== branch) throw changed();
    if (current.head && await resolveRef({ ...options, ref }) !== current.head) throw changed();
    if (await resolveRef({ ...options, ref: 'refs/remotes/origin/' + branch }) !== current.remoteHead) throw changed();
  }
  const update = { ...options, ref: target, noUpdateHead: true };
  await checkout({ ...update, dryRun: true });
  await checkRefs();
  await journal.begin(JSON.stringify({ before: current.head, target }));
  await checkout(update);
  await checkRefs();
  await writeRef({ ...options, ref, value: target, force: true });
  await journal.clear();
}
