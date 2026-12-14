import { useRef, useState, type ReactNode } from 'react';
import { Button, Dialog, IconButton } from '@radix-ui/themes';
import * as Collapsible from '@radix-ui/react-collapsible';
import { ContentStatus, ErrorDetails, Icon, LoadingState } from '../../components';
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
    <header className={styles.heading}>
      <h1>{t('今天，写点什么？')}</h1>
      <Button type="button" data-new-article="" disabled={blocked} onClick={() => onCreate('article')}>
        <Icon name="plus" size={16} />{t('新建文章')}
      </Button>
    </header>

    <section className="home-grid" aria-busy={loading} aria-label={t('继续创作')}>
      <div className={styles.heading}>
        <h2>{t('继续创作')}</h2>
        <Button data-open-library type="button" color="gray" variant="ghost" onClick={() => onNavigate('article')}>
          {t('全部文章 →')}
        </Button>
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

    <Collapsible.Root ref={compose} open={expanded} onOpenChange={setExpanded} className={styles.composer}>
      <Collapsible.Trigger asChild>
        <Button type="button" color="gray" variant="ghost" data-quick-thread="">
          <Icon name={expanded ? 'close' : 'pen'} size={16} />{t(expanded ? '收起' : '写动态')}
        </Button>
      </Collapsible.Trigger>
      <Collapsible.Content forceMount hidden={!expanded}>{children}</Collapsible.Content>
    </Collapsible.Root>

    <nav className={styles.counts} aria-label={t('内容概览')}>
      {sections.map(([kind, label]) => <button className="stat-card" key={kind} type="button" onClick={() => onNavigate(kind)}>
        <span>{t(label)}</span>
        <strong>{ready || cached ? counts[kind] : '—'}</strong>
      </button>)}
    </nav>

    {guide}
    <section className={styles.management}>
      <h2>{t('打理你的站点')}</h2>
      {management.map(([id, label, icon]) => <Button key={id} type="button" color="gray" variant="ghost" onClick={() => onNavigate(id)}>
        <Icon name={icon} size={16} />{t(label)}
      </Button>)}
    </section>

    {mobile && !blocked && <Dialog.Root open={actions} onOpenChange={setActions}>
      <Dialog.Trigger>
        <IconButton data-open-creation="" type="button" radius="full" className={styles.fab} aria-label={t('新建内容')}>
          <Icon name="plus" size={24} />
        </IconButton>
      </Dialog.Trigger>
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
        <Button data-create="article" type="button" variant="soft" onClick={() => select('article')}><Icon name="pen" />{t('新建文章')}</Button>
        <Button type="button" variant="ghost" color="gray" onClick={() => select('thread')}><Icon name="thread" />{t('写动态')}</Button>
        <Button type="button" variant="ghost" color="gray" onClick={() => select('media')}><Icon name="image" />{t('上传图片')}</Button>
        <Dialog.Close><Button type="button" variant="surface" color="gray">{t('取消')}</Button></Dialog.Close>
      </Dialog.Content>
    </Dialog.Root>}
  </div>;
}
