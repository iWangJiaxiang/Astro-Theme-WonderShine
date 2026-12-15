import { useRef, useState, type ReactNode } from 'react';
import { Dialog } from '@radix-ui/themes';
import * as Collapsible from '@radix-ui/react-collapsible';
import { Action, ContentStatus, ErrorDetails, LoadingState } from '../../components';
import type { ArticleSummary } from '../../../shared/types';
import { displayTitle } from '../../../shared/library';
import { useTranslation } from '../../i18n';
import styles from './Dashboard.module.css';

const sections = [
  ['article', '文章'], ['thread', '动态'], ['collection', '合集管理'], ['page', '页面'],
] as const;
const management = [
  ['site', '站点信息', 'globe'], ['navigation', '导航菜单', 'menu'],
  ['friends', '友链管理', 'link'], ['theme', '主题维护', 'palette'],
] as const;

type Props = {
  identity: string;
  recent: ArticleSummary[];
  counts: Record<string, number>;
  loading: boolean;
  ready: boolean;
  cached: boolean;
  mobile: boolean;
  blocked: boolean;
  onNavigate(view: string): void;
  onCreate(view: 'article' | 'media'): void;
  onOpen(path: string): void;
  guide: ReactNode;
  children: ReactNode;
};

function hasDraft(identity: string) {
  try {
    const key = 'studio-thread-session:' + identity;
    const active = JSON.parse(localStorage.getItem(key) || 'null');
    return Boolean(active?.path && localStorage.getItem('studio-draft:' + identity + ':' + active.path))
      || JSON.parse(localStorage.getItem(key + ':unsaved') || '[]')?.length > 0;
  } catch { return false; }
}

export function Dashboard({ identity, recent, counts, loading, ready, cached, mobile, blocked,
  onNavigate, onCreate, onOpen, guide, children }: Props) {
  const t = useTranslation();
  const [expanded, setExpanded] = useState(() => hasDraft(identity));
  const [actions, setActions] = useState(false);
  const compose = useRef<HTMLDivElement>(null);
  const action = useRef<null | 'article' | 'media' | 'thread'>(null);
  function select(destination: NonNullable<typeof action.current>) {
    action.current = destination;
    setActions(false);
  }
  return <div className={styles.dashboard}>
    <Dialog.Root open={actions} onOpenChange={setActions}>
      <Collapsible.Root open={expanded} onOpenChange={setExpanded} className={styles.composer}>
        <header className={styles.creation}>
          <h1>{t('今天，写点什么？')}</h1>
          <Collapsible.Trigger asChild>
            <Action icon={expanded ? 'close' : 'pen'} data-quick-thread="">
              {t(expanded ? '收起' : '写动态')}
            </Action>
          </Collapsible.Trigger>
          <div className={styles.createActions}>
            <Action tone="primary" icon="plus" data-new-article="" disabled={blocked} onClick={() => onCreate('article')}>
              {t('新建文章')}
            </Action>
            {mobile && !blocked && (
              <Dialog.Trigger>
                <Action tone="primary" icon="chevron-down" data-open-creation="" aria-label={t('新建内容')} />
              </Dialog.Trigger>
            )}
          </div>
        </header>
        <Collapsible.Content ref={compose} forceMount hidden={!expanded}>{children}</Collapsible.Content>
      </Collapsible.Root>
      {mobile && !blocked && (
        <Dialog.Content className={styles.sheet} aria-describedby={undefined} onCloseAutoFocus={event => {
          const target = action.current;
          action.current = null;
          if (!target || blocked) return;
          event.preventDefault();
          if (target === 'thread') {
            setExpanded(true);
            requestAnimationFrame(() => {
              compose.current?.scrollIntoView({ block: 'center' });
              compose.current?.querySelector('textarea')?.focus({ preventScroll: true });
            });
          } else onCreate(target);
        }}>
          <Dialog.Title size="4">{t('新建内容')}</Dialog.Title>
          <Action data-create="article" tone="quiet" icon="pen" onClick={() => select('article')}>{t('新建文章')}</Action>
          <Action tone="quiet" icon="thread" onClick={() => select('thread')}>{t('写动态')}</Action>
          <Action tone="quiet" icon="image" onClick={() => select('media')}>{t('上传图片')}</Action>
          <Dialog.Close><Action>{t('取消')}</Action></Dialog.Close>
        </Dialog.Content>
      )}
    </Dialog.Root>

    <section className="home-grid" aria-busy={loading} aria-label={t('继续创作')}>
      <div className={styles.heading}>
        <h2>{t('继续创作')}</h2>
        <Action data-open-library tone="quiet" onClick={() => onNavigate('article')}>
          {t('全部文章 →')}
        </Action>
      </div>
      {cached && <p role="status" className="notice" data-dashboard-preview>
        {t(loading ? '正在检查远程内容是否有更新' : '显示上次缓存的摘要，可能已过期；最新内容读取失败，请重试。')}
      </p>}
      {loading && !ready && !cached && <LoadingState label="正在读取内容…" />}
      {ready && !recent.length && <p className="empty-state muted">{t('创建第一篇文章，开始记录。')}</p>}
      {recent.map(item => <div key={item.path} className={styles.entry}>
        <button className="content-row" type="button" onClick={() => onOpen(item.path)}>
          <span className="content-info">
            <strong>{displayTitle(item)}</strong>
            {!!item.tags.length && <small>{item.tags.join(t('、'))}</small>}
          </span>
          <ContentStatus item={item} cached={cached} />
        </button>
        {item.error && !cached && <ErrorDetails message={item.error} source="App" />}
      </div>)}
    </section>

    <nav className={styles.counts} aria-label={t('内容概览')}>
      {sections.map(([kind, label]) => <button className="stat-card" key={kind} type="button" onClick={() => onNavigate(kind)}>
        <span>{t(label)}</span>
        <strong>{ready || cached ? counts[kind] : '—'}</strong>
      </button>)}
    </nav>

    {guide}
    <section className={styles.management}>
      <h2>{t('打理你的站点')}</h2>
      {management.map(([id, label, icon]) => (
        <Action key={id} tone="quiet" icon={icon} onClick={() => onNavigate(id)}>{t(label)}</Action>
      ))}
    </section>
  </div>;
}
