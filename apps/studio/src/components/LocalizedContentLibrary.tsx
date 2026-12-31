import { Action } from './design/Controls';
import { LibraryHeader, LibraryList, LibraryRow } from './design/LibraryControls';
import { duplicateTitles, librarySearchQuery, matchesLibraryItem, orderLibrary } from '../library-query';
import { useLibrary, usePage } from '../library-session';
import { threadReferences } from '../thread-detail';
import { topicNameKey, topicUsage } from '../topic-selection';
import { publicationDateLabel } from '../../shared/form-fields';
import { ErrorNotice } from './ErrorNotice';
import { isLibraryItem } from '../../shared/library';
import type { ArticleSummary, Json } from '../../shared/types';
import {
  newThread,
  newTopic,
  unclassifiedContentErrors,
  type ContentLanguages,
  type LocalizedKind,
} from '../content-model';
import { locale, useTranslation, type Message } from '../i18n';
import '../thread-detail.css';
import { classes, type EditorHandle } from '../ui';
import { useId, useMemo, useState, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import DeleteContentDialog from './DeleteContentDialog';
import ThreadComposer from './ThreadComposer';
type Props = {
  kind: LocalizedKind;
  draftPaths?: ReadonlySet<string>;
  initialLanguages?: ContentLanguages;
  ref?: React.Ref<unknown>;
  onOpen?(path: string): void;
  onCreate?(path: string, initial: Record<string, Json>): void;
  onDirty?(value: boolean): void;
  onDeleted?(paths: string[]): void;
};
export default function LocalizedContentLibrary(props: Props) {
  const t = useTranslation();
  const {
    view,
    controls,
    recentSave,
    edit,
    load,
    changeLanguage,
    language,
    languages,
    items: content,
    setItems,
    tagLabels,
    loading,
    error,
  } = useLibrary(props.kind);
  const { search, status, sort, folder } = view;
  const searchId = useId();
  const composer = useRef<Pick<EditorHandle, 'flush' | 'forget' | 'isBusy' | 'open' | 'hasBrowserBackup'>>(null);
  const items = useMemo(() => content.filter(item => item.kind === props.kind && isLibraryItem(item)),
    [content, props.kind]);
  const [pendingDelete, setPendingDelete] = useState<ArticleSummary>(),
    [deleting, setDeleting] = useState(false),
    [composerDirty, setComposerDirty] = useState(false);
  function openItem(path: string) {
    props.onOpen?.(path);
  }
  function changed(value: boolean) {
    setComposerDirty(value);
    props.onDirty?.(value);
  }
  function deleted(paths: string[]) {
    setItems(items => items.filter(item => !paths.includes(item.path)));
    setPendingDelete(undefined);
    for (const path of paths) composer.current?.forget(path);
    props.onDeleted?.(paths);
    void load();
  }
  useImperativeHandle(
    props.ref,
    () => ({
      flush: () => composer.current?.flush(),
      hasBrowserBackup: props.kind === 'thread' ? () => composer.current?.hasBrowserBackup?.() ?? false : undefined,
      isBusy: () => deleting || composer.current?.isBusy() || false,
    }),
    [deleting, props.kind],
  );
  const unclassified = unclassifiedContentErrors(items, props.kind);
  const visible = useMemo(() => orderLibrary(items.filter(item => item.lang === language), props.kind, sort),
    [items, language, props.kind, sort]);
  const untitled = t('无标题动态');
  const rowTitle = (item: ArticleSummary) => item.title || item.description || untitled;
  const titleKey = (item: ArticleSummary) => item.kind === 'topic' ? topicNameKey(rowTitle(item)) : rowTitle(item);
  const duplicates = useMemo(() => duplicateTitles(visible.map(titleKey)), [visible, untitled]);
  const query = librarySearchQuery(search);
  const tags = (item: ArticleSummary) => item.tags.map(tag => tagLabels.get(tag) || tag);
  const filtered = visible.filter(item => matchesLibraryItem(item, query, status, query ? tags(item) : [], languages?.timezone));
  const rows = usePage(filtered, view, edit, controls.pendingLabels);
  const library = useRef<HTMLElement>(null);
  const [locating, setLocating] = useState<string>();
  const [excluded, setExcluded] = useState<string>();
  useLayoutEffect(() => {
    if (!locating || loading) return;
    const index = filtered.findIndex(item => item.path === locating);
    const page = Math.floor(index / view.pageSize) + 1;
    if (index >= 0 && page !== view.page) {
      edit({ page });
      return;
    }
    if (index < 0 && (search || status !== 'all')) setExcluded(locating);
    const row = library.current?.querySelector<HTMLElement>(`[data-path="${CSS.escape(locating)}"]`);
    const target = row ?? library.current?.querySelector<HTMLElement>('.clear-filters')
      ?? library.current?.querySelector<HTMLElement>('.library-filters button');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'center' });
    setLocating(undefined);
  }, [locating, loading, filtered, view.page, view.pageSize]);
  const excludedByFilter = excluded && items.some(item => item.path === excluded && item.lang === language)
    && !filtered.some(item => item.path === excluded);
  function metadata(item: ArticleSummary) {
    if (item.error) return t('内容格式异常，请打开检查');
    const date = displayDate(item.date);
    const parts = [props.kind === 'topic' ? t('创建于') + ' ' + date : date];
    if (props.kind === 'topic' && item.updated && displayDate(item.updated) !== date)
      parts.push(t('资料更新于') + ' ' + displayDate(item.updated));
    if (item.references?.length) {
      const references = threadReferences(
        item.references, content, language, languages?.defaultLanguage || language,
        languages?.timezone, languages?.languages,
      );
      if (references.some(reference => reference.publicationNote)) parts.push(t('请核对引用的公开状态'));
    }
    return (
      <>
        {props.draftPaths?.has(item.path) && <strong>{t('有浏览器备份')}</strong>}
        {parts.filter(Boolean).join(' ')}
      </>
    );
  }
  function displayDate(value: string) {
    return publicationDateLabel(value, locale.value, languages?.timezone);
  }
  function create() {
    if (!languages) return;
    const draft = (props.kind === 'topic' ? newTopic : newThread)(language, languages.defaultLanguage);
    props.onCreate?.(draft.path, draft.initial);
  }
  return (
    <section ref={library} className={classes('content-library localized-library', `${props.kind}-library`)}>
      <LibraryHeader
        kind={props.kind}
        searchId={searchId}
        search={search}
        onSearch={controls.onSearch}
        title={t(props.kind === 'topic' ? '话题管理' : '动态')}
        loading={loading}
        failed={!!error}
        onRefresh={() => load(true)}
        createLabel={t('新建话题')}
        onCreate={props.kind === 'topic' ? create : undefined}
      />
      {props.kind === 'thread' ? (
        <ThreadComposer
          ref={composer}
          initialLanguages={props.initialLanguages}
          listLanguage={language}
          onShowLanguage={(next, path) => {
            setExcluded(undefined);
            setLocating(path);
            changeLanguage(next);
          }}
          onDirty={changed}
          onSaved={() => {
            load();
          }}
        />
      ) : null}
      {error ? (
        <ErrorNotice source="LocalizedContentLibrary" message={error}>
          {' '}
          <Action tone="quiet"
            className="text-button"
            onClick={() => {
              load(true);
            }}
          >
            {t('重试')}
          </Action>
        </ErrorNotice>
      ) : null}
      {!loading && unclassified.length ? (
        <section aria-label={t('需要检查')} className="card list-card thread-repair-list">
          <div className="card-heading">
            <div>
              <h2>{t('需要检查')}</h2>
              <p className="muted small">{t('以下内容无法识别语言，请检查文件名和内容。')}</p>
            </div>
          </div>
          {unclassified.map((item) => (
            <LibraryRow
              key={item.path}
              item={item}
              title={item.title || item.path}
              metadata={item.path}
              onOpen={() => openItem(item.path)}
            />
          ))}
        </section>
      ) : null}
      {composerDirty && !loading && rows.length > 0 && (
        <p role="status" className="list-guard">
          {t('请先保存当前编辑，再删除列表中的内容。')}
        </p>
      )}
      {excludedByFilter && (
        <p role="status" className="notice small">{t('当前筛选条件隐藏了这条动态。清除筛选后可在列表中查看。')}</p>
      )}
      <LibraryList
        {...controls}
        hiddenSave={recentSave && !rows.includes(recentSave) ? recentSave : undefined}
        onReopen={props.onOpen}
        onClear={() => {
          if (excludedByFilter) setLocating(excluded);
          setExcluded(undefined);
          controls.onClear();
        }}
        kind={props.kind}
        searchId={searchId}
        languages={languages?.languages}
        language={language}
        onLanguage={changeLanguage}
        total={filtered.length}
        loading={loading}
        failed={!!error}
      >
        {rows.map((item) => (
          <LibraryRow
            key={item.path}
            item={item}
            title={rowTitle(item)}
            showPath={duplicates.has(titleKey(item))}
            category={item.kind === 'topic' && item.id && duplicates.has(titleKey(item))
              ? t(topicUsage(item, content)) : undefined}
            metadata={metadata(item)}
            timeZone={languages?.timezone}
            tags={tags(item)}
            onOpen={() => openItem(item.path)}
            onDelete={
              props.kind === 'thread'
                ? () => {
                    setPendingDelete(item);
                  }
                : undefined
            }
            deleteDisabled={deleting || composerDirty || composer.current?.isBusy()}
            deleteHint={composerDirty ? t('请先保存当前编辑，再删除列表中的内容。') : undefined}
          />
        ))}
      </LibraryList>
      {pendingDelete ? (
        <DeleteContentDialog
          path={pendingDelete.path}
          title={pendingDelete.title}
          onClose={() => {
            setPendingDelete(undefined);
          }}
          onWorking={($event) => {
            setDeleting($event);
          }}
          onDeleted={deleted}
        />
      ) : null}
    </section>
  );
}
