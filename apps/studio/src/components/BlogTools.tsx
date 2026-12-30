import { useEffect, useId, useState } from 'react';
import { validateRemote } from '../../platform/hosting';
import type { ArticleSummary } from '../../shared/types';
import { api } from '../api';
import { useTranslation } from '../i18n';
import { isPublishedContent, publicContentUrl } from '../thread-detail';
import { Action } from './design/Controls';
import StudioResources from './StudioResources';

export type BlogToolsProps = {
  blogFolder?: string;
  remote?: string;
  onReconnect?(address?: string): Promise<void>;
  articles?: ArticleSummary[];
  localPreview?: boolean;
  timeZone?: string;
  saveScope?: string;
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

function localPreviewUrl(path: string, root: string) {
  const url = publicContentUrl(path, root);
  if (!url) return;
  const { hostname, port } = new URL(url);
  if (['localhost', '127.0.0.1', '[::1]'].includes(hostname) && port !== '0') return url;
}

export default function BlogTools({ blogFolder, remote, onReconnect, articles, localPreview, timeZone, saveScope }: BlogToolsProps) {
  const t = useTranslation();
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState('');
  const repository = repositoryDetails(remote);
  const previewHint = useId();
  const previewKey = 'studio.preview-root:' + saveScope;
  const [previewRoot, setPreviewRoot] = useState(() => {
    const fallback = 'http://127.0.0.1:4321/';
    try {
      return (saveScope && sessionStorage.getItem(previewKey)) || fallback;
    } catch { return fallback; }
  });
  // A public section such as Timeline has no editable entry in the library.
  const [destinations, setDestinations] = useState<ArticleSummary[] | null>();
  useEffect(() => {
    if (!localPreview) return;
    let active = true;
    setDestinations(undefined);
    api<ArticleSummary[]>('/content?scope=navigation').then(
      items => { if (active) setDestinations(items); },
      () => { if (active) setDestinations(null); },
    );
    return () => { active = false; };
  }, [localPreview, saveScope]);
  const now = Date.now();
  const pages = (destinations ?? articles ?? []).filter(item => {
    if (!item.publicPath || item.publicPath === '/' || item.linkWarning) return false;
    return isPublishedContent(item, now, timeZone) && publicContentUrl(item.publicPath, 'http://localhost/');
  });
  const current = pages.find(item => item.path === selected);
  const preview = localPreviewUrl(current?.publicPath || '/', previewRoot);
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
          <p>{t('请让 AI 或你信任的人检查博客脚本。使用 Node.js 22.23.4 或更高版本，已有锁文件运行 npm ci。首次安装时，Studio 新站用 npm run theme:install，官网建站包用 npm install 保留指定版本。再运行 npm run dev，按终端显示的地址预览。')}</p>
          <label className="field">
            <span>{t('预览已保存的页面')}</span>
            <select value={current?.path || ''} onChange={event => setSelected(event.target.value)}>
              <option value="">{t('首页')}</option>
              {pages.map(item =>
                <option key={item.path} value={item.path}>
                  {item.title ? item.title + ' (' + item.publicPath + ')' : item.publicPath}
                </option>)}
            </select>
          </label>
          {destinations === undefined && <p role="status">{t('正在读取…')}</p>}
          {destinations === null && <p role="alert">{t('未能读取完整页面列表。请重新进入预览与备份重试。')}</p>}
          <p>{t('这里只列出可生成的页面。草稿和定时内容请在编辑器中预览正文。')}</p>
          <label className="field">
            <span>{t('终端显示的本机地址')}</span>
            <small>{t('若打开了其他网站或出现 404，请核对当前博客终端里的端口号。')}</small>
            <input type="url" dir="ltr" autoComplete="off" value={previewRoot} aria-invalid={!preview}
              aria-describedby={previewHint} onChange={event => {
                const root = event.target.value.trim();
                setPreviewRoot(root);
                if (saveScope && localPreviewUrl('/', root)) {
                  try { sessionStorage.setItem(previewKey, root); } catch { /* Optional per-tab preference. */ }
                }
              }} />
          </label>
          <p id={previewHint} dir="auto" role="status">
            {preview || t('请输入本机根地址，例如 http://localhost:4321/，不要附加页面路径。')}
          </p>
          {preview && <StudioResources links={[{ label: t('打开本地预览'), url: preview }]} />}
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
