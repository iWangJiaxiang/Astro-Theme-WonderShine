import './buffer';
import { addRemote, currentBranch, getConfig } from 'isomorphic-git';
import { parse } from 'smol-toml';
import { hasPendingSetup } from './initialize-site';
import type { WorkspaceFiles } from './filesystem';
import { validateLocalPath, validateProfile, validateRemote, type WorkspaceProfile } from './hosting';

export async function connectOrigin(files: WorkspaceFiles, directory: string, address?: string) {
  const profile = await inspectLocalRepository(files, directory);
  if (!address) {
    if (!profile.url) throw new Error('尚未找到 origin。请填写 HTTPS 仓库地址或先让 AI 完成连接。');
    validateRemote(profile.url);
    return;
  }
  if (profile.url) throw new Error('仓库已有 origin。请重新读取，Studio 不会替换已有远端。');
  const url = validateRemote(address).href;
  // addRemote rejects existing remotes by default. Never store a credential,
  // change the branch or initiate a push when attaching the first origin.
  await addRemote({ fs: { promises: files }, dir: directory, remote: 'origin', url });
}

/** Read only: selecting a folder must never clone, checkout or replace its files. */
export async function inspectLocalRepository(files: WorkspaceFiles, directory: string): Promise<WorkspaceProfile> {
  const root = validateLocalPath(directory);
  const ordinary = async (path: string) => { const info = await files.lstat(path); return info.isDirectory() && !info.isSymbolicLink(); };
  try {
    if (!await ordinary(root) || !await ordinary(root + '/.git')) throw new Error();
  } catch { throw new Error('请选择包含 .git 目录的 Git 仓库；暂不支持 Git worktree 或符号链接'); }
  const options = { fs: { promises: files }, dir: root };
  if (await hasPendingSetup(files, root)) {
    throw new Error('上次建站未完成。请保留原目录并换空文件夹重试。');
  }
  const branch = await currentBranch(options);
  if (!branch) throw new Error('仓库处于 detached HEAD，请先切换到一个分支');
  try {
    if (!await ordinary(root + '/content')) throw new Error();
    parse(String(await files.readFile(root + '/config.toml', 'utf8')));
    parse(String(await files.readFile(root + '/data.toml', 'utf8')));
  } catch { throw new Error('请选择博客根目录，需要 content、config.toml 和 data.toml'); }
  const config = async (path: string) => String(await getConfig({ ...options, path }) || '');
  // Recovery state must remain discoverable even if the recent-list storage is cleared.
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(root))), byte => byte.toString(16).padStart(2, '0')).join('');
  const id = `${digest.slice(0,8)}-${digest.slice(8,12)}-${digest.slice(12,16)}-${digest.slice(16,20)}-${digest.slice(20,32)}`;
  return validateProfile({ id, source: 'local', localPath: root, label: root.split('/').at(-1)!, provider: 'generic',
    branch, url: await config('remote.origin.url'), username: '', authorName: await config('user.name'), authorEmail: await config('user.email') });
}
