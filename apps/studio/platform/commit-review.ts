import { log, readBlob, readCommit, TREE, walk, type FsClient } from 'isomorphic-git';
import type { WorkspaceStatus, DocumentChange, MergeFile } from '../shared/workspace.js';
import type { ReviewState, ReviewSource, WorkspaceReviewAdapter } from '../shared/workspace-confirmation.js';

type GitOptions = { fs: FsClient; dir: string };
const documentLimit = 10;
const byteLimit = 64 * 1024;
const isDocument = (path: string) => path.startsWith('content/') && path.endsWith('.md');

async function readDocument(options: GitOptions, oid: string, path: string) {
  try {
    const { blob } = await readBlob({ ...options, oid, filepath: path });
    if (blob.length > byteLimit || blob.includes(0)) return;
    return new TextDecoder('utf-8', { fatal: true }).decode(blob);
  } catch {
    // An unreadable object must never look like a deleted or newly added file.
    return undefined;
  }
}

// Compare the exact range from the first changed line through the last one.
// Keeping the lines in between gives reviewers context even for several edits.
function changedLines(path: string, before: string, after: string): DocumentChange {
  const previous = before.split('\n');
  const current = after.split('\n');
  let start = 0;
  while (start < previous.length && previous[start] === current[start]) start++;
  let endBefore = previous.length;
  let endAfter = current.length;
  while (endBefore > start && endAfter > start && previous[endBefore - 1] === current[endAfter - 1]) {
    endBefore--;
    endAfter--;
  }
  return {
    path,
    line: start + 1,
    before: previous.slice(start, endBefore).join('\n'),
    after: current.slice(start, endAfter).join('\n'),
  };
}

/** Compare the two committed versions, even when one side deleted the file. */
export async function mergeDocumentChanges(options: GitOptions, local: string, remote: string, files: MergeFile[]) {
  const changes: DocumentChange[] = [];
  const documents = files.filter(file =>
    isDocument(file.path) || /\.(toml|json)$/.test(file.path),
  ).slice(0, documentLimit);
  for (const file of documents) {
    const before = file.local ? await readDocument(options, local, file.path) : '';
    const after = file.remote ? await readDocument(options, remote, file.path) : '';
    if (before !== undefined && after !== undefined && before !== after) {
      changes.push(changedLines(file.path, before, after));
    }
  }
  return changes;
}

async function pendingCommitHistory(options: GitOptions, status: WorkspaceStatus) {
  if (!status.head || !status.ahead) return;
  // Bound explicit review work on large imports. Never show a partial set as complete.
  if (status.ahead > 40) return;
  const git = { ...options, cache: {} };
  const head = await readCommit({ ...git, oid: status.head });
  let commits = [head];
  if (status.ahead > 1) {
    const remote = status.remoteHead ? await log({ ...git, ref: status.remoteHead }) : [];
    const existing = new Set(remote.map(entry => entry.oid));
    commits = (await log({ ...git, ref: status.head })).filter(entry => !existing.has(entry.oid));
  }
  if (commits.length !== status.ahead) return;
  const paths = new Set<string>();
  for (const { oid, commit } of commits) {
    // Compare each commit to its first parent. Comparing only the two tips
    // misses drafts that were committed and subsequently removed.
    const trees = [TREE({ ref: oid })];
    if (commit.parent.length) trees.push(TREE({ ref: commit.parent[0] }));
    await walk({
      ...git,
      trees,
      async map(path, [after, before]) {
        if (paths.size > 1000) return null;
        if (path === '.') return;
        if (before && after && await before.oid() === await after.oid() && await before.mode() === await after.mode()) {
          return null;
        }
        const fileAdded = after && await after.type() !== 'tree';
        const fileRemoved = before && await before.type() !== 'tree';
        if (fileAdded || fileRemoved) paths.add(path);
      },
    });
    if (paths.size > 1000) return;
  }
  return {
    pendingPaths: [...paths].sort(),
    pendingCommits: commits.map(({ oid, commit }) => ({
      oid,
      subject: commit.message.split(/\r?\n/, 1)[0].slice(0, 240),
    })),
  };
}

export async function createCommitReview(
  options: GitOptions,
  state: ReviewState,
  status: WorkspaceStatus,
  adapter: WorkspaceReviewAdapter,
) {
  const review = await reviewDocuments(options, state, adapter);
  return { ...await withPendingCommits(options, status), ...review };
}

export async function reviewDocuments(options: GitOptions, state: ReviewState, adapter: WorkspaceReviewAdapter) {
  // Only the explicit confirmation can include manuscript text. Capture it
  // from the review stream so a concurrent save cannot change the preview.
  const documents = state.rows.filter(([path]) => isDocument(path)).slice(0, documentLimit);
  const captured = new Map<string, string>();
  const source: ReviewSource = async path => {
    const reader = await adapter.source(path);
    if (!reader || !documents.some(([name]) => name === path)) return reader;
    captured.delete(path);
    const decoder = new TextDecoder();
    let size = 0;
    let text = '';
    return {
      async read(buffer) {
        const count = await reader.read(buffer);
        size += count ?? 0;
        if (size <= byteLimit) {
          if (count) text += decoder.decode(buffer.subarray(0, count), { stream: true });
          else captured.set(path, text + decoder.decode());
        }
        return count;
      },
      close: () => reader.close(),
    };
  };
  const result = await adapter.store.createReview(state, source);
  const documentChanges: DocumentChange[] = [];
  for (const [path, tracked, present] of documents) {
    const after = present ? captured.get(path) : '';
    if (after === undefined) continue;
    const before = tracked && state.head ? await readDocument(options, state.head, path) : '';
    if (before !== undefined && before !== after) documentChanges.push(changedLines(path, before, after));
  }
  return {
    documentChanges,
    confirmation: result.confirmation,
    confirmationExpiresAt: result.expiresAt,
  };
}

/** Show the same committed revisions when reviewing a push or undoing it. */
export async function withPendingCommits(options: GitOptions, status: WorkspaceStatus) {
  const history = await pendingCommitHistory(options, status).catch(() => undefined);
  if (history) {
    const latest = history.pendingCommits.find(entry => entry.oid === status.head);
    return { ...status, ...history, latestCommit: latest?.subject };
  }
  let latestCommit: string | undefined;
  if (status.ahead && status.head) {
    try {
      const { commit } = await readCommit({ ...options, oid: status.head });
      latestCommit = commit.message.split(/\r?\n/, 1)[0].slice(0, 240);
    } catch {
      // The revision itself remains visible when a subject cannot be read.
    }
  }
  return { ...status, latestCommit };
}
