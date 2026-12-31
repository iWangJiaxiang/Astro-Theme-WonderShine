import type { ReactNode } from 'react';
import type { ArticleSummary } from '../../../shared/types';
import { languageName, useTranslation } from '../../i18n';
import { NavigationRefresh, PageActions } from '../../navigation-refresh';
import { ErrorDetails } from '../ErrorNotice';
import Icon from '../Icon';
import LibraryFilters, { ClearLibraryFilters, type FilterProps } from '../LibraryFilters';
import LoadingState from '../LoadingState';
import { Glass } from '../glass/glass';
import { Action, SearchField } from './Controls';
import { ContentStatus } from './StatusBadge';

interface LibrarySearchProps {
  kind: FilterProps['kind'];
  searchId: string;
  search: string;
  onSearch(value: string): void;
}

interface HeaderProps extends LibrarySearchProps {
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
      <h1>{props.title}</h1>
      <NavigationRefresh label="刷新内容" busy={props.loading} onRefresh={props.onRefresh} />
      <PageActions>
        <LibrarySearch {...props} />
        {props.onCreate && (
          <Action
            className="primary library-create"
            aria-label={props.createLabel}
            tone="primary"
            icon="plus"
            disabled={props.loading || props.failed}
            onClick={props.onCreate}
          >
            <span>{props.createLabel}</span>
          </Action>
        )}
      </PageActions>
      {props.description && <p className="muted">{props.description}</p>}
    </div>
  );
}

const placeholders = {
  article: '搜索标题、标签、分类、日期或网址…',
  page: '搜索标题、模板或路径…',
  collection: '搜索系列、专辑和章节…',
  thread: '搜索动态、标签…',
  topic: '搜索话题标题、介绍…',
};

function LibrarySearch({ kind, searchId, search, onSearch }: LibrarySearchProps) {
  const t = useTranslation();
  return (
    <SearchField
      expandable
      id={searchId}
      className="search-box"
      label={t('搜索内容')}
      placeholder={t(placeholders[kind])}
      value={search}
      onChange={onSearch}
    />
  );
}

interface ListProps extends FilterProps, LibrarySearchProps {
  allFolders?: boolean;
  checking?: boolean;
  pendingLabels?: boolean;
  hiddenSave?: ArticleSummary;
  onReopen?(path: string): void;
  otherSearchLanguages?(): string[];
  onSearchLanguage?(language: string): void;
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
  const t = useTranslation();
  const { kind, total, loading, failed, searchId, onClear, hiddenSave, onReopen } = props;
  const filtered = !!props.search.trim() || props.status !== 'all';
  const matchingLanguages = !total && filtered && !loading && !failed ? props.otherSearchLanguages?.() ?? [] : [];
  function selectLanguage(language: string) {
    if (matchingLanguages.includes(language) && props.onSearchLanguage) {
      props.onSearchLanguage(language);
    } else {
      props.onLanguage(language);
    }
  }
  const scope = kind === 'collection' ? t(props.allFolders ? '全部层级' : '当前层级') : '';
  const emptyText = kind === 'topic' ? '暂无话题' : kind === 'thread' ? '暂无动态' : '这里还没有内容';
  return (
    <Glass intensity="strong" className="card list-card" aria-busy={loading || props.checking}>
      <div className="library-toolbar">
        <LibraryFilters {...props} onLanguage={selectLanguage} />
        {!loading && !failed && hiddenSave && onReopen && (
          <div className="result-summary">
            <span role="status">{t('刚保存的「{title}」不在当前列表页。', { title: hiddenSave.title || hiddenSave.path })}</span>
            <Action tone="quiet" onClick={() => onReopen(hiddenSave.path)}>{t('打开')}</Action>
          </div>
        )}
        {!loading && !failed && (filtered || scope) && (
          <div className="result-summary">
            <span role="status">
              {scope && scope + ' '}
              {t(filtered ? '找到 {count} 项' : '共 {count} 项', { count: total })}
            </span>
            {filtered && total > 0 && <ClearLibraryFilters searchId={searchId} onClear={onClear} />}
          </div>
        )}
      </div>
      {props.checking && !loading && (
        <span className="loading-panel sr-only" role="status">{t('正在读取内容…')}</span>
      )}
      {loading && (!total || props.pendingLabels) && <LoadingState label="正在读取内容…" layout="list" />}
      {!loading && !failed && !total && (
        <div className="empty-state">
          <Icon name={filtered ? 'search' : 'book'} size={32} />
          <h2>{t(filtered ? '没有找到匹配内容' : emptyText)}</h2>
          {filtered ? (
            <>
              <p className="muted">
                {t(kind === 'article' && props.search.trim()
                  ? '不搜索正文。试试标题、摘要、标签、分类、日期或曾经分享的网址。'
                  : '试试其他关键词或筛选条件。')}
              </p>
              {matchingLanguages.map(code => (
                <Action key={code} onClick={() => {
                  selectLanguage(code);
                  requestAnimationFrame(() => document.getElementById(searchId)?.focus());
                }}>
                  {t('查看{language}中的匹配结果', { language: languageName(code) })}
                </Action>
              ))}
              <ClearLibraryFilters searchId={searchId} onClear={onClear} />
            </>
          ) : (
            kind !== 'thread' && <p className="muted">{t('点击上方按钮，新建内容。')}</p>
          )}
        </div>
      )}
      {!props.pendingLabels && props.children}
      {!loading && !failed && <LibraryPagination {...props} />}
    </Glass>
  );
}

interface RowProps {
  timeZone?: string;
  item: ArticleSummary;
  showPath?: boolean;
  title: string;
  metadata: ReactNode;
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
  const t = useTranslation();
  const { item, title, onOpen, onSettings, onDelete, tags = [] } = props;
  const thread = item.kind === 'thread';
  const statusWithActions = item.kind === 'article' || thread;
  const action = onSettings ? '打开' : thread ? '详情' : '编辑';
  const icon = onSettings ? 'folder' : thread ? 'thread' : item.kind === 'topic' ? 'hash' : 'file';
  const source = thread || item.kind === 'topic' ? 'LocalizedContentLibrary' : 'ContentLibrary';
  const location = props.showPath ? item.path.replace(/^content\//, '') : '';
  const topicLocation = item.kind === 'topic' && props.category ? location : '';
  const description = thread && props.showPath && item.threadExcerpt ? item.threadExcerpt : item.description;
  const actionTitle = location ? title + ' (' + location + ')' : title;
  const removeLabel = t('删除{title}', { title: actionTitle });
  return (
    <div className="library-row">
      <button type="button" className="content-row" data-path={item.path} onClick={onOpen}>
        {props.cover}
        <span className="content-icon">
          <Icon name={icon} size={19} />
        </span>
        <span className="content-info">
          <span className="content-title">
            <strong>{title}</strong>
            {props.category && <span className="content-kind" title={topicLocation || undefined}>{props.category}</span>}
          </span>
          {description && description !== title && (
            <span className="content-description">{description}</span>
          )}
          <span className="list-metadata">
            {location && !topicLocation && <small>{location}</small>}
            <small>{props.metadata}</small>
            {!!tags.length && (
              <span className="tags" title={tags.join('、')}>
                {tags.slice(0, 5).map((tag, index) => (
                  <span key={index}>#{tag}</span>
                ))}
                {tags.length > 5 && <span>+{tags.length - 5}</span>}
              </span>
            )}
          </span>
        </span>
        {!statusWithActions && <ContentStatus timeZone={props.timeZone} item={item} />}
      </button>
      <div className="library-item-actions">
        {statusWithActions && <ContentStatus timeZone={props.timeZone} item={item} />}
        {item.error && <ErrorDetails message={item.error} source={source} />}
        <Action
          tone="quiet"
          className="list-open"
          icon={onSettings ? 'folder' : thread ? 'eye' : 'pen'}
          aria-label={t(action) + ' ' + actionTitle}
          onClick={onOpen}
        >
          <span>{t(action)}</span>
        </Action>
        {onSettings && (
          <Action
            tone="quiet"
            className="section-edit"
            icon="sliders"
            aria-label={t('编辑{p0}设置', { p0: actionTitle })}
            onClick={onSettings}
          >
            <span>{t('设置')}</span>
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
            <span>{t('删除')}</span>
          </Action>
        )}
      </div>
    </div>
  );
}

type PaginationProps = Pick<ListProps, 'page' | 'pageSize' | 'total' | 'onPage' | 'onPageSize'>;

export function LibraryPagination({ page, pageSize, total, onPage, onPageSize }: PaginationProps) {
  const t = useTranslation();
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
