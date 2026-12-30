import { useEffect, useState } from 'react';
import type { LaunchReview } from '../../core/launch-review';
import type { WorkspaceStatus } from '../../shared/workspace';
import { api } from '../api';
import { useTranslation } from '../i18n';
import { Action, SwitchField } from './design/Controls';
import { StatusBadge } from './design/StatusBadge';
import StudioResources from './StudioResources';

type Props = {
  owner: string;
  workspace?: boolean;
  onNavigate?(view: string, field?: string): void;
};

function LaunchConfirmation({ owner, address }: { owner: string; address: string }) {
  const t = useTranslation();
  const key = 'studio-first-launch:' + JSON.stringify([owner, address]);
  const [verified, setVerified] = useState(() => {
    try {
      return localStorage.getItem(key) === 'yes';
    } catch {
      return false;
    }
  });
  const [temporary, setTemporary] = useState(false);
  return (
    <>
      <div className="row">
        <StudioResources links={[{ label: t('访问主站'), url: address }]} />
        {verified ? <StatusBadge status="已上线" /> : <span>{t('上线未确认')}</span>}
      </div>
      <SwitchField
        label={t('我已用未登录的浏览器核对首页和第一篇文章')}
        hint={t('仅记录本设备的首次上线确认。后续更新请查看部署记录。')}
        checked={verified}
        onChange={checked => {
          setVerified(checked);
          try {
            if (checked) localStorage.setItem(key, 'yes');
            else localStorage.removeItem(key);
          } catch {
            setTemporary(true);
          }
        }}
      />
      {temporary && <p role="status">{t('无法使用本地存储，确认仅在本次查看时有效。')}</p>}
    </>
  );
}

export default function LaunchChecklist({ owner, workspace, onNavigate }: Props) {
  const t = useTranslation();
  const [revision, setRevision] = useState(0);
  const [review, setReview] = useState<LaunchReview>();
  const [status, setStatus] = useState<WorkspaceStatus>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    setReview(undefined);
    setStatus(undefined);
    setFailed(false);
    void api<LaunchReview>('/launch-review').then(result => {
      if (current) setReview(result);
    }).catch(() => {
      if (current) setFailed(true);
    });
    if (workspace) {
      void api<WorkspaceStatus>('/workspace').then(result => {
        if (current) setStatus(result);
      }).catch(() => {
        // A missing or changed remote must not suppress the file checklist.
      });
    }
    return () => { current = false; };
  }, [owner, workspace, revision]);
  const checking = !review && !failed;
  const checks = review ? [
    { done: review.siteInfo, label: t('站点名称和作者'), view: 'site', field: 'title' },
    { done: !!review.address, label: t('正式网址使用公开域名根路径'), view: 'site', field: 'base_url' },
    {
      done: review.links > 0 && !review.unchecked, view: 'navigation',
      label: t('导航共 {total} 个手动链接，需核对 {count} 个外部或未知目标', { total: review.links, count: review.unchecked }),
    },
    { done: review.publicArticles > 0, label: t('已到发布时间的文章 {count} 篇', { count: review.publicArticles }), view: 'article' },
    { done: !review.sampleEmail, label: t('检查联系邮箱是否仍为示例地址'), view: 'site', field: 'extra.site.email' },
    { done: !(review.sampleSocial ?? review.sampleContact), label: t('检查社交链接是否仍为示例地址'), view: 'social' },
    { done: review.dependencies === 'locked', label: review.dependencies === 'no-package'
      ? t('缺少 package.json，请核对源码目录或构建仓库')
      : t('依赖锁文件 package-lock.json'), view: '' },
  ] : [];
  return (
    <section className="launch-review" aria-labelledby="launch-review-title">
      <div className="row">
        <h2 id="launch-review-title">{t('首次上线检查')}</h2>
        <Action tone="quiet" aria-disabled={checking} aria-busy={checking} onClick={() => {
          if (checking) return;
          // Clear the previous result before announcing a new check.
          setReview(undefined);
          setFailed(false);
          setRevision(revision + 1);
        }}>
          {t('重新检查')}
        </Action>
      </div>
      {failed && <p role="alert">{t('无法读取检查结果。请检查连接和站点配置后重试。')}</p>}
      {!failed && (
        <p role="status" className="muted small">
          {checking ? t('正在检查工作区…') : t('上线检查已完成，待处理 {count} 项', {
            count: checks.filter(check => !check.done).length,
          })}
        </p>
      )}
      {review && (
        <>
          <ul>
            {checks.map(check => (
              <li key={check.label}>
                <StatusBadge status={check.done ? '已检查' : '待处理'} />
                <span>{check.label}</span>
                {!check.done && check.view &&
                  !(check.view === 'navigation' && review.uncheckedLinks?.length) &&
                  !(check.view === 'social' && review.sampleSocialLinks?.length) && (
                  <Action tone="quiet" aria-label={check.label} onClick={() => onNavigate?.(check.view, check.field)}>
                    {t('前往')}
                  </Action>
                )}
              </li>
            ))}
          </ul>
          {review.sampleSocialLinks?.map(({ id, name, url }) => (
            <div className="row" key={id}>
              <Action tone="quiet" onClick={() => onNavigate?.('social', 'extra.social.links.' + id)}>
                {t('前往')} {name}
              </Action>
              <span dir="auto" className="muted small">{url}</span>
            </div>
          ))}
          {review.uncheckedLinks?.map(({ field, names, address }) => {
            const group = field.startsWith('menu.nav_left_menu.') ? '左侧折叠菜单' :
              field.startsWith('menu.footer_menu.') ? '页脚菜单' : '顶部导航';
            const target = [t(group), ...names].join(' › ');
            return (
              <div className="row" key={field}>
                <Action tone="quiet" onClick={() => onNavigate?.('navigation', field)}>{t('前往')} {target}</Action>
                <span dir="auto" className="muted small">{address}</span>
              </div>
            );
          })}
          <p className="muted">{t('只检查已保存的主语言配置和内容索引。请在预览中逐个打开菜单，检查自动添加的页面。')}</p>
          <p className="muted">{t('新站的静态首页横幅跟随站点名称和简介。自定义横幅请检查 config.toml 中的 extra.top.banner_left。')}</p>
          {review.dependencies === 'no-lock' && <p>{t('可以先写文章，再安装依赖并提交锁文件。Studio 新站用 npm run theme:install，官网建站包用 npm install 保留指定版本。')}</p>}
          {!!review.errors && <p role="alert">{t('有 {count} 个条目无法读取，请到内容列表修复。', { count: review.errors })}</p>}
          <p>{t('仓库中有 {count} 份草稿。公开源码会暴露历史记录，public 下未引用的图片也可能上线。', { count: review.drafts })}</p>
          {review.address && (review.publicArticles > 0 ? (
            <LaunchConfirmation key={review.address} owner={owner} address={review.address} />
          ) : (
            <div className="row">
              <StudioResources links={[{ label: t('访问主站'), url: review.address }]} />
              <span>{t('发表首篇文章后，再核对上线结果。')}</span>
            </div>
          ))}
        </>
      )}
      {workspace && (
        <div>
          {status && (
            <>
              <p>{t('分支 {branch}，本地修改 {changes} 项，待推送 {ahead} 个提交', {
                branch: status.branch, changes: status.changes, ahead: status.ahead,
              })}</p>
              {status.head && <p>{t('本地提交')} <code>{status.head.slice(0, 8)}</code></p>}
              {status.remoteHead && <p>{t('上次获取的远端提交')} <code>{status.remoteHead.slice(0, 8)}</code></p>}
              {status.lastSync && <p>{t('最近同步')} {new Date(status.lastSync).toLocaleString()}</p>}
            </>
          )}
          <Action onClick={() => onNavigate?.('workspace')}>{t('工作区同步')}</Action>
        </div>
      )}
    </section>
  );
}
