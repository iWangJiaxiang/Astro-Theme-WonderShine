import type { ReactNode } from 'react';
import type { ArticleSummary } from '../../../shared/types';
import { t } from '../../i18n';
import { NavigationRefresh } from '../../navigation-refresh';
import { useSignals } from '../../reactivity';
import { ErrorDetails } from '../ErrorNotice';
import Icon from '../Icon';
import LibraryFilters, { ClearLibraryFilters, type FilterProps } from '../LibraryFilters';
import LoadingState from '../LoadingState';
import { Action } from './Controls';
import { ContentStatus } from './StatusBadge';

interface HeaderProps {
  title: string;
  description?: string;
  loading: boolean;
  failed: boolean;
  createLabel?: string;
  onRefresh(): void;
  onCreate?(): void;
}

export function LibraryHeader(props: HeaderProps) {
  return (
    <div className="page-heading library-heading">
      <div>
        <h1>{props.title}</h1>
        {props.description && <p className="muted">{props.description}</p>}
      </div>
      <div className="row">
        <NavigationRefresh label="刷新内容" busy={props.loading} onRefresh={props.onRefresh} />
        {props.onCreate && (
          <Action
            className="primary"
            tone="primary"
            icon="plus"
            disabled={props.loading || props.failed}
            onClick={props.onCreate}
          >
            {props.createLabel}
          </Action>
        )}
      </div>
    </div>
  );
}

const placeholders = {
  article: '搜索标题、标签或分类…',
  page: '搜索页面标题或路径…',
  collection: '搜索系列、专辑和章节…',
  thread: '搜索动态、标签…',
  topic: '搜索话题标题、介绍…',
};

interface ListProps extends FilterProps {
  searchId: string;
  search: string;
  onSearch(value: string): void;
  onClear(): void;
  loading: boolean;
  failed: boolean;
  children: ReactNode;
  total: number;
  page: number;
  pageSize: number;
  onPage(value: number): void;
  onPageSize(value: number): void;
}

export function LibraryList(props: ListProps) {
  useSignals();
  const { kind, total, loading, failed, searchId, onClear } = props;
  const filtered = !!props.search.trim() || props.status !== 'all';
  const scope = kind === 'collection' ? t(filtered ? '全部层级' : '当前层级') : '';
  const emptyText = kind === 'topic' ? '暂无话题' : kind === 'thread' ? '暂无动态' : '这里还没有内容';
  function clearSearch() {
    props.onSearch('');
    document.getElementById(searchId)?.focus();
  }

  return (
    <div className="card list-card" aria-busy={loading}>
      <div className="library-toolbar">
        <div className="search-box">
          <Icon name="search" size={18} />
          <input
            type="search"
            id={searchId}
            aria-label={t('搜索内容')}
            placeholder={t(placeholders[kind])}
            value={props.search}
            onChange={(event) => props.onSearch(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && props.search && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.stopPropagation();
                clearSearch();
              }
            }}
          />
          {props.search && (
            <Action tone="quiet" icon="close" aria-label={t('清空搜索')} onClick={clearSearch} />
          )}
        </div>
        <LibraryFilters {...props} />
        {!loading && !failed && (
          <div className="result-summary">
            <span role="status">
              {scope && scope + ' · '}
              {t(filtered ? '找到 {count} 项' : '共 {count} 项', { count: total })}
            </span>
            {filtered && total > 0 && <ClearLibraryFilters searchId={searchId} onClear={onClear} />}
          </div>
        )}
      </div>
      {loading && <LoadingState label="正在读取内容…" compact={false} />}
      {!loading && !failed && !total && (
        <div className="empty-state">
          <Icon name={filtered ? 'search' : 'book'} size={32} />
          <h2>{t(filtered ? '没有找到匹配内容' : emptyText)}</h2>
          {filtered ? (
            <>
              <p className="muted">{t('试试其他关键词或筛选条件。')}</p>
              <ClearLibraryFilters searchId={searchId} onClear={onClear} />
            </>
          ) : (
            kind !== 'thread' && <p className="muted">{t('点击上方按钮，新建内容。')}</p>
          )}
        </div>
      )}
      {props.children}
      {!loading && !failed && <LibraryPagination {...props} />}
    </div>
  );
}

interface RowProps {
  item: ArticleSummary;
  title: string;
  metadata: string;
  cover?: ReactNode;
  category?: string;
  tags?: string[];
  onOpen(): void;
  onSettings?(): void;
  onDelete?(): void;
  deleteDisabled?: boolean;
  deleteHint?: string;
}

export function LibraryRow(props: RowProps) {
  useSignals();
  const { item, title, onOpen, onSettings, onDelete, tags = [] } = props;
  const thread = item.kind === 'thread';
  const action = onSettings ? '打开' : thread ? '详情' : '编辑';
  const icon = onSettings ? 'folder' : thread ? 'thread' : item.kind === 'topic' ? 'hash' : 'file';
  const source = thread || item.kind === 'topic' ? 'LocalizedContentLibrary' : 'ContentLibrary';
  const removeLabel = t('删除{title}', { title });
  return (
    <div className="library-row">
      <button type="button" className="content-row" data-path={item.path} onClick={onOpen}>
        {props.cover || (
          <span className="content-icon">
            <Icon name={icon} size={19} />
          </span>
        )}
        <span className="content-info">
          <span className="content-title">
            <strong>{title}</strong>
            {props.category && <span className="content-kind">{props.category}</span>}
          </span>
          {item.description && item.description !== title && (
            <span className="content-description">{item.description}</span>
          )}
          <span className="list-metadata">
            <small>{props.metadata}</small>
            {!!tags.length && (
              <span className="tags">
                {tags.slice(0, 5).map((tag, index) => (
                  <span key={index}>#{tag}</span>
                ))}
                {tags.length > 5 && <span>+{tags.length - 5}</span>}
              </span>
            )}
          </span>
        </span>
        <ContentStatus item={item} />
      </button>
      <div className="library-item-actions">
        {item.error && <ErrorDetails message={item.error} source={source} />}
        <Action
          tone="quiet"
          className="list-open"
          icon={onSettings ? 'folder' : thread ? 'eye' : 'pen'}
          aria-label={t(action) + ' ' + title}
          onClick={onOpen}
        >
          {t(action)}
        </Action>
        {onSettings && (
          <Action
            tone="quiet"
            className="section-edit"
            icon="sliders"
            aria-label={t('编辑{p0}设置', { p0: title })}
            onClick={onSettings}
          >
            {t('设置')}
          </Action>
        )}
        {onDelete && (
          <Action
            tone="quiet"
            icon="trash"
            className="danger content-delete"
            disabled={props.deleteDisabled}
            title={props.deleteHint || removeLabel}
            aria-label={removeLabel}
            onClick={onDelete}
          >
            {t('删除')}
          </Action>
        )}
      </div>
    </div>
  );
}

type PaginationProps = Pick<ListProps, 'page' | 'pageSize' | 'total' | 'onPage' | 'onPageSize'>;

export function LibraryPagination({ page, pageSize, total, onPage, onPageSize }: PaginationProps) {
  useSignals();
  const pageCount = Math.ceil(total / pageSize);
  function changePage(control: HTMLElement, value: number, update = onPage) {
    const card = control.closest('.list-card');
    update(value);
    requestAnimationFrame(() => {
      if (!card?.isConnected) return;
      card.querySelector<HTMLButtonElement>('.content-row')?.focus({ preventScroll: true });
      card.scrollIntoView({ block: 'start' });
    });
  }
  return (
    <div className="list-footer library-footer">
      <span>{t('共 {count} 项', { count: total })}</span>
      {total > 0 && (
        <label className="list-size">
          <span className="sr-only">{t('每页项目数')}</span>
          <select
            name="page-size"
            value={pageSize}
            onChange={(event) =>
              changePage(event.currentTarget, Number(event.currentTarget.value), onPageSize)
            }
          >
            {[10, 20, 50].map((size) => (
              <option key={size} value={size}>
                {t('每页 {count} 项', { count: size })}
              </option>
            ))}
          </select>
        </label>
      )}
      {pageCount > 1 && (
        <nav aria-label={t('分页')}>
          <Action
            icon="chevron-left"
            disabled={page <= 1}
            onClick={(event) => changePage(event.currentTarget, page - 1)}
          >
            {t('上一页')}
          </Action>
          <select
            aria-label={t('跳转到页')}
            name="page"
            value={page}
            onChange={(event) => changePage(event.currentTarget, Number(event.currentTarget.value))}
          >
            {Array.from({ length: pageCount }, (_, index) => (
              <option key={index} value={index + 1}>
                {index + 1} / {pageCount}
              </option>
            ))}
          </select>
          <Action disabled={page >= pageCount} onClick={(event) => changePage(event.currentTarget, page + 1)}>
            {t('下一页')}
            <Icon name="chevron-right" size={17} />
          </Action>
        </nav>
      )}
    </div>
  );
}
