import { fetch, findMergeBase, listServerRefs, resolveRef } from 'isomorphic-git';
import { StudioError } from '../core/errors.js';
import { missingFile, type WorkspaceFiles } from './filesystem.js';

type WorkspaceFetch = Pick<Parameters<typeof fetch>[0], 'dir' | 'http' | 'url' | 'onAuth'> & {
  dir: string;
  url: string;
  branch: string;
};
type FetchFiles = Omit<WorkspaceFiles, 'mkdir'> & {
  mkdir(path: string): Promise<unknown>;
};

export async function fetchWorkspace(files: FetchFiles, { dir: directory, url, branch, ...network }: WorkspaceFetch) {
  const dir = directory.replaceAll('\\', '/');
  const options = { fs: { promises: files }, dir, url, remote: 'origin', ...network };
  const branchRef = `refs/heads/${branch}`;
  const tracking = `${dir}/.git/refs/remotes/origin/`;
  const shallow = dir + '/.git/shallow';
  let boundary = '';
  try { boundary = String(await files.readFile(shallow, 'utf8')).trim(); }
  catch (error) { if (!missingFile(error)) throw error; }

  if (!boundary) {
    await fetch({ ...options, ref: branch, remoteRef: branchRef, singleBranch: true });
    return;
  }

  const trackingRef = 'refs/remotes/origin/' + branch;
  let previous: string | undefined;
  try { previous = await resolveRef({ ...options, ref: trackingRef }); }
  catch (error) { if ((error as { code?: string }).code !== 'NotFoundError') throw error; }
  const refs = await listServerRefs({ ...network, url, protocolVersion: 1, prefix: branchRef });
  const advertised = refs.find(entry => entry.ref === branchRef);
  if (!advertised) throw new StudioError(409, '远端分支不存在，本地文件和提交已保留');
  if (advertised.oid === previous) return;

  // isomorphic-git saves refs and shallow markers before it finishes saving the pack.
  const pending = new Map<string, string | Uint8Array | null>();
  const metadata = (path: string) => path === shallow || path.startsWith(tracking);
  const staged: FetchFiles = Object.create(files);
  staged.writeFile = async (path, data, opts) => {
    if (metadata(path)) pending.set(path, data);
    else await files.writeFile(path, data, opts);
  };
  staged.unlink = async path => {
    if (metadata(path)) pending.set(path, null);
    else await files.unlink(path);
  };
  // Negotiate from the last remote tip, even when HEAD contains unpublished commits.
  // Omitting depth sends our existing shallow boundary without asking Git to move it.
  const { fetchHead } = await fetch({
    ...options,
    fs: { promises: staged },
    ref: previous ? trackingRef : branch,
    remoteRef: branchRef,
    singleBranch: true,
    tags: false,
  });
  const head = await resolveRef({ ...options, ref: 'HEAD' });
  const commonAncestors = fetchHead ? await findMergeBase({ ...options, oids: [head, fetchHead] }) : [];
  if (!commonAncestors.length) {
    throw new StudioError(409, '远端未提供所需的 Git 历史，本地文件和提交已保留');
  }
  // The existing boundary is part of the validated graph. Never replace it
  // with a boundary that would hide local commits or expose missing parents.
  pending.delete(shallow);
  for (const [path, data] of pending) {
    if (data === null) {
      try { await files.unlink(path); } catch (error) { if (!missingFile(error)) throw error; }
    } else {
      const temp = path + '.studio-' + crypto.randomUUID() + '.lock';
      await files.writeFile(temp, data);
      try { await files.rename(temp, path); }
      finally { await files.unlink(temp).catch(() => {}); }
    }
  }
}
