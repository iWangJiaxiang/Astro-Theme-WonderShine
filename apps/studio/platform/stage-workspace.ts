import { add, hashBlob, readTree, remove, resolveRef, updateIndex, type FsClient, type StatusRow } from 'isomorphic-git';
import { isMediaPath } from '../shared/media.js';
import { StudioError } from '../core/errors.js';

type GitOptions = { fs: FsClient; dir: string };

export async function trackedPhoto(options: GitOptions, head: string, path: string) {
  const separator = path.lastIndexOf('/');
  const { tree } = await readTree({ ...options, oid: head, filepath: path.slice(0, separator) });
  const entry = tree.find(candidate => candidate.path === path.slice(separator + 1));
  if (!entry || entry.type !== 'blob' || entry.mode === '120000') {
    throw new StudioError(409, '工作区已变化，请刷新并重新确认提交范围');
  }
  return entry;
}

// Defer index changes until the user confirms the workspace commit. Recheck the
// destination bytes, since the image may have been edited since it was moved.
export async function stageWorkspace(
  options: GitOptions,
  rows: StatusRow[],
  read: (path: string) => Promise<Uint8Array>,
) {
  const removed = rows.filter(([path, head, worktree]) => head && !worktree && isMediaPath(path));
  const modes = new Map<string, string>();
  if (removed.length && rows.some(([path, head, worktree]) => !head && worktree && isMediaPath(path))) {
    const head = await resolveRef({ ...options, ref: 'HEAD' });
    for (const [path] of removed) {
      const entry = await trackedPhoto(options, head, path);
      modes.set(entry.oid, entry.mode);
    }
  }
  for (const [filepath, head, worktree] of rows) {
    if (!worktree) {
      await remove({ ...options, filepath });
      continue;
    }
    if (!head && modes.size && isMediaPath(filepath)) {
      const { oid } = await hashBlob({ object: await read(filepath) });
      const mode = modes.get(oid);
      if (mode) {
        await updateIndex({ ...options, filepath, oid, mode: parseInt(mode, 8), add: true });
        continue;
      }
    }
    await add({ ...options, filepath });
  }
}
