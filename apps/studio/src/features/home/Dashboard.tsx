import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Dialog, Skeleton } from '@radix-ui/themes';
import * as Collapsible from '@radix-ui/react-collapsible';
import { publicationDateLabel } from '../../../shared/form-fields';
import { isScheduledContent, scheduledDateLabel } from '../../thread-detail';
import { Action, Glass, Icon, ContentStatus, ErrorDetails, LoadingState } from '../../components';
import type { ArticleSummary } from '../../../shared/types';
import { displayTitle } from '../../../shared/library';
import { languageName, locale, useTranslation } from '../../i18n';
import { contentLanguageSuffix } from '../../../shared/translation';
import { useTaxonomyLabels } from '../../library-session';
import styles from './Dashboard.module.css';

const sections = [
  ['article', '文章', 'pen'],
  ['thread', '动态', 'thread'],
  ['collection', '合集管理', 'book'],
  ['page', '页面', 'file'],
] as const;
const management = [
  ['site', '站点信息', 'globe'],
  ['navigation', '导航菜单', 'menu'],
  ['friends', '友链管理', 'link'],
  ['theme', '主题维护', 'palette'],
] as const;

type Props = {
  identity: string;
  deferComposer?: boolean;
  recent: ArticleSummary[];
  otherDrafts?: ArticleSummary[];
  newArticleBackups?: ReactNode;
  draftPaths?: ReadonlySet<string>;
  timeZone?: string;
  counts: Record<string, number>;
  multilingual?: boolean;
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
    return (
      Boolean(active?.path && localStorage.getItem('studio-draft:' + identity + ':' + active.path)) ||
      JSON.parse(localStorage.getItem(key + ':unsaved') || '[]')?.length > 0
    );
  } catch {
    return false;
  }
}

export function Dashboard({
  identity,
  deferComposer,
  recent,
  otherDrafts = [],
  newArticleBackups,
  draftPaths,
  timeZone,
  counts,
  multilingual,
  loading,
  ready,
  cached,
  mobile,
  blocked,
  onNavigate,
  onCreate,
  onOpen,
  guide,
  children,
}: Props) {
  const t = useTranslation();
  // Recent articles belong to one content language, independent of the Studio interface.
  const hasTags = !cached && recent.some((item) => item.tags.length > 0);
  const { tagLabels, pending } = useTaxonomyLabels(hasTags ? recent[0]?.lang ?? '' : undefined, loading);
  function metadata(item: ArticleSummary, otherLanguage: boolean) {
    const language = item.lang || contentLanguageSuffix(item.path);
    const date = item.date && (isScheduledContent(item, timeZone)
      ? scheduledDateLabel(item.date, timeZone)
      : publicationDateLabel(item.date, locale.value, timeZone, 'compact'));
    return (
      <>
        {draftPaths?.has(item.path) && <strong>{t('有浏览器备份')}</strong>}
        {multilingual && language && <span>{languageName(language)}</span>}
        {date && <time>{date}</time>}
        {!otherLanguage && !!item.tags.length && !cached && (
          pending
            ? <Skeleton width="4em" height="0.8em" />
            : <span>{item.tags.map(tag => tagLabels.get(tag) || tag).join(t('、'))}</span>
        )}
      </>
    );
  }

  function articleRow(item: ArticleSummary, otherLanguage: boolean) {
    return (
      <div key={item.path} className={styles.entry}>
        <button className="content-row" type="button" onClick={() => onOpen(item.path)}>
          <span className={styles.document}>
            <Icon name="file" size={19} />
          </span>
          <span className="content-info">
            <strong>{displayTitle(item)}</strong>
            {(multilingual || item.date || item.tags.length > 0 || draftPaths?.has(item.path)) && (
              <small>{metadata(item, otherLanguage)}</small>
            )}
          </span>
          <ContentStatus item={item} timeZone={timeZone} cached={cached} />
        </button>
        {item.error && !cached && <ErrorDetails message={item.error} source="App" />}
      </div>
    );
  }

  const [expanded, setExpanded] = useState(() => Boolean(identity) && hasDraft(identity));
  // Mount once on first expansion, then retain the editor and any unsaved draft.
  const [composerMounted, setComposerMounted] = useState(!deferComposer || expanded);
  const [focusRequested, setFocusRequested] = useState(false);
  function toggleComposer(open: boolean) {
    if (open) setComposerMounted(true);
    else setFocusRequested(false);
    setExpanded(open);
  }
  const [actions, setActions] = useState(false);
  const compose = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = compose.current;
    if (!focusRequested || !container) return;

    // The first expansion may still be fetching the draft and language settings.
    const cancel = () => setFocusRequested(false);
    function focusEditor() {
      const editor = container?.querySelector('textarea');
      if (!editor) return;
      editor.scrollIntoView({ block: 'center' });
      editor.focus({ preventScroll: true });
      cancel();
    }
    const observer = new MutationObserver(focusEditor);
    observer.observe(container, { childList: true, subtree: true });
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('keydown', cancel, true);
    focusEditor();
    return () => {
      observer.disconnect();
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('keydown', cancel, true);
    };
  }, [focusRequested]);
  const sheet = useRef<HTMLDivElement>(null);
  const dragStart = useRef(0);
  const action = useRef<null | 'article' | 'media' | 'thread'>(null);
  function select(destination: NonNullable<typeof action.current>) {
    action.current = destination;
    setActions(false);
  }
  function resetSheet() {
    sheet.current?.removeAttribute('data-dragging');
    sheet.current?.style.removeProperty('--sheet-drag');
  }

  return (
    <div className={styles.dashboard}>
      <Dialog.Root open={actions} onOpenChange={setActions}>
        <Collapsible.Root open={expanded} onOpenChange={toggleComposer} className={styles.composer}>
          <header className={styles.creation}>
            <h1>{t('今天，写点什么？')}</h1>
            <div className={styles.createActions}>
              <Action
                tone="primary"
                icon="plus"
                data-new-article=""
                disabled={blocked}
                onClick={() => onCreate('article')}
              >
                {t('新建文章')}
              </Action>
              {mobile && !blocked && (
                <Dialog.Trigger>
                  <Action
                    tone="primary"
                    icon="chevron-down"
                    data-open-creation=""
                    aria-label={t('新建内容')}
                  />
                </Dialog.Trigger>
              )}
            </div>
            <Collapsible.Trigger asChild>
              <Action icon={expanded ? 'close' : 'pen'} data-quick-thread="" disabled={!identity}>
                {t(expanded ? '收起' : '写动态')}
              </Action>
            </Collapsible.Trigger>
          </header>
          <Collapsible.Content ref={compose} forceMount hidden={!expanded}>
            {composerMounted && children}
          </Collapsible.Content>
        </Collapsible.Root>
        {mobile && !blocked && (
          <Dialog.Content
            ref={sheet}
            data-slot="dialog-content"
            className={`${styles.sheet} glass glass-liquid`}
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => {
              const target = action.current;
              action.current = null;
              if (!target || blocked) return;
              event.preventDefault();
              if (target === 'thread') {
                toggleComposer(true);
                setFocusRequested(true);
              } else onCreate(target);
            }}
          >
            <Dialog.Title
              size="4"
              className={styles.grabber}
              onPointerDown={(event) => {
                if (!event.isPrimary || event.button !== 0) return;
                dragStart.current = event.clientY;
                event.currentTarget.setPointerCapture(event.pointerId);
                sheet.current?.setAttribute('data-dragging', '');
              }}
              onPointerMove={(event) => {
                if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
                const distance = Math.max(0, event.clientY - dragStart.current);
                sheet.current?.style.setProperty('--sheet-drag', distance + 'px');
              }}
              onPointerUp={(event) => {
                if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
                if (event.clientY - dragStart.current >= 72) setActions(false);
                else resetSheet();
              }}
              onPointerCancel={resetSheet}
            >
              {t('新建内容')}
            </Dialog.Title>
            <Action data-create="article" tone="quiet" icon="pen" onClick={() => select('article')}>
              {t('新建文章')}
            </Action>
            <Action tone="quiet" icon="thread" onClick={() => select('thread')}>
              {t('写动态')}
            </Action>
            <Action tone="quiet" icon="image" onClick={() => select('media')}>
              {t('上传图片')}
            </Action>
            <Dialog.Close>
              <Action>{t('取消')}</Action>
            </Dialog.Close>
          </Dialog.Content>
        )}
      </Dialog.Root>

      <Glass asChild>
        <nav className={styles.counts} aria-label={t('内容概览')}>
          {multilingual && <small className={styles.countScope}>{t('包含所有语言版本，进入列表后按当前语言显示。')}</small>}
          {sections.map(([kind, label, icon]) => (
            <button key={kind} className="stat-card" type="button" data-kind={kind} onClick={() => onNavigate(kind)}>
              <span className={styles.symbol}>
                <Icon name={icon} size={22} />
              </span>
              <span>{t(label)}</span>
              <strong>{ready || cached ? counts[kind] : '—'}</strong>
              <Icon name="chevron-right" size={16} />
            </button>
          ))}
        </nav>
      </Glass>

      <Glass asChild>
        <section className="home-grid" aria-busy={loading} aria-label={t('最近文章')}>
          <div className={styles.heading}>
            <h2>{t('最近文章')}</h2>
            <Action data-open-library tone="quiet" onClick={() => onNavigate('article')}>
              {t('全部文章')}
            </Action>
          </div>
          {newArticleBackups}
          {cached && (
            <p role="status" className="notice" data-dashboard-preview>
              {t(
                loading
                  ? '正在检查远程内容是否有更新'
                  : '显示上次缓存的摘要，可能已过期；最新内容读取失败，请重试。',
              )}
            </p>
          )}
          {loading && !ready && !cached && <LoadingState label="正在读取内容…" layout="recent" />}
          {ready && !recent.length && <p className="empty-state muted">{t('创建第一篇文章，开始记录。')}</p>}
          {recent.map(item => articleRow(item, false))}
          {otherDrafts.length > 0 && (
            <>
              <h3>{t('其他语言的草稿和浏览器备份')}</h3>
              {otherDrafts.map(item => articleRow(item, true))}
            </>
          )}
        </section>
      </Glass>
      <Glass asChild>
        <section className={styles.management}>
          <h2>{t('打理你的站点')}</h2>
          {management.map(([id, label, icon]) => (
            <Action key={id} tone="quiet" icon={icon} onClick={() => onNavigate(id)}>
              {t(label)}
              <Icon name="chevron-right" size={16} />
            </Action>
          ))}
        </section>
      </Glass>
      {guide}
    </div>
  );
}
