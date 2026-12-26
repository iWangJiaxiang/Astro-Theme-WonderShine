import { useState } from 'react';
import { validateRemote } from '../../platform/hosting';
import type { ArticleSummary } from '../../shared/types';
import { useTranslation } from '../i18n';
import { publicContentUrl } from '../thread-detail';
import { Action } from './design/Controls';
import StudioResources from './StudioResources';

export type BlogToolsProps = {
  blogFolder?: string;
  remote?: string;
  onReconnect?(address?: string): Promise<void>;
  articles?: ArticleSummary[];
  localPreview?: boolean;
};

function repositoryDetails(remote?: string) {
  if (!remote) return;
  try {
    const url = validateRemote(remote);
    const repository = url.href.replace(/\/$/, '').replace(/\.git$/, '');
    let builds: string | undefined;
    if (url.hostname === 'github.com') builds = repository + '/actions';
    if (url.hostname === 'gitlab.com') builds = repository + '/-/pipelines';
    return { address: url.href, builds };
  } catch {
    // Never put SSH remotes or URLs containing credentials on the clipboard.
    return;
  }
}

export default function BlogTools({ blogFolder, remote, onReconnect, articles, localPreview }: BlogToolsProps) {
  const t = useTranslation();
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState('/');
  const repository = repositoryDetails(remote);
  const previewRoot = 'http://127.0.0.1:4321/';
  const preview = publicContentUrl(selected, previewRoot);
  async function reconnect(newRemote?: string) {
    if (!onReconnect || busy) return;
    setError('');
    setBusy(true);
    try {
      await onReconnect(newRemote);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '无法打开工作区');
    } finally {
      setBusy(false);
    }
  }
  async function openFolder() {
    setError('');
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('open_blog_folder', { path: blogFolder });
    } catch {
      setError('无法打开文件夹，请复制上面的目录到文件管理器。');
    }
  }
  if (!repository && !localPreview && !blogFolder) return null;
  return (
    <section className="guide-deploy blog-tools">
      {blogFolder && (
        <>
          <label className="field">
            <span>{t('本地博客目录')}</span>
            <input dir="auto" readOnly value={blogFolder} onFocus={event => event.currentTarget.select()} />
          </label>
          <Action icon="folder" onClick={openFolder}>{t('打开博客文件夹')}</Action>
        </>
      )}
      {localPreview && (
        <>
          <strong>{t('本地预览')}</strong>
          <p>{t('先检查博客的 package.json 和脚本。确认可信后，安装 Node.js 22.23.4+，在博客目录运行 npm run dev。请以终端显示的端口为准。')}</p>
          <label className="field">
            <span>{t('预览已保存的页面')}</span>
            <select value={selected} onChange={event => setSelected(event.target.value)}>
              <option value="/">{t('首页')}</option>
              {articles?.filter(item => item.kind === 'article' && item.publicPath && !item.error).map(item =>
                <option key={item.path} value={item.publicPath}>{item.title}</option>)}
            </select>
          </label>
          <p>{t('草稿和未来文章可能没有页面，可在编辑器中预览正文。')}</p>
          {preview && <StudioResources links={[{ label: t('打开 4321 端口预览'), url: preview }]} />}
        </>
      )}
      {repository && (
        <>
          <label className="field">
            <span>{t('手机拉取时只复制仓库地址，另行登录')}</span>
            <input dir="ltr" readOnly value={repository.address} onFocus={event => event.currentTarget.select()} />
          </label>
          {repository.builds && <StudioResources links={[{ label: t('查看构建和部署记录'), url: repository.builds }]} />}
        </>
      )}
      {onReconnect && (
        <>
          <strong>{t('连接远程仓库')}</strong>
          {!remote && (
            <label className="field">
              <span>{t('已有 HTTPS 仓库地址时可添加 origin')}</span>
              <input type="url" autoComplete="off" value={address} disabled={busy}
                onChange={event => setAddress(event.target.value)} placeholder="https://github.com/owner/blog.git" />
            </label>
          )}
          <p>{t('请先让 AI 完成首次推送，再重新读取。手动添加只修改 Git 配置并重新打开工作区，不会推送。请勿粘贴令牌。')}</p>
          <div className="row">
            {!remote && <Action disabled={!address.trim() || busy} onClick={() => reconnect(address.trim())}>{t('添加 origin 并重开')}</Action>}
            <Action disabled={busy} onClick={() => reconnect()}>{t('重新读取 origin')}</Action>
          </div>
        </>
      )}
      {error && <p role="alert">{t(error)}</p>}
    </section>
  );
}
