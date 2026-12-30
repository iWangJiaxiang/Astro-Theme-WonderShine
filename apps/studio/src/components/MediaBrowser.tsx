import { Action, SearchField } from './design/Controls';
import { ContentGroupSummary } from './ContentGroup';
import { NavigationRefresh, PageActionHost, PageActions } from '../navigation-refresh';
import { followChoiceChange, followPageChange } from '../choice-focus';
import { Toast } from './Toast';
import { ErrorDetails, ErrorNotice } from './ErrorNotice';
import {
  formatBytes,
  documentDirectory,
  imageExtension,
  mediaSearchTerms,
  mediaValue,
  supportsColocatedMedia,
  type MediaItem,
  type MediaMode,
} from '../../shared/media';
import { session, useApiState } from '../api';
import { useTranslation } from '../i18n';
import { subscribeWorkspaceChanged } from '../workspace-events';
import { hasLoadedMediaListing, loadMedia, media, useMediaState } from '../media-store';
import { inMediaDirectory, mediaDirectoryTree, mediaFolderLabel } from '../media-tree';
import { classes, preventSearchSubmit } from '../ui';
import { useContext, useState, useLayoutEffect, useRef, useEffect } from 'react';
import Icon from './Icon';
import LoadingState from './LoadingState';
import MediaDirectoryNode from './MediaDirectoryNode';
import MediaPreviewImage from './MediaPreviewImage';
import PhotoManager from './PhotoManager';
import MediaUpload, { type MediaUploadFeedback } from './MediaUpload';
import SelectionField from './SelectionField';
const pageSize = 24;
type Props = {
  mode: MediaMode;
  startUploading?: boolean;
  existingOnly?: boolean;
  documentPath: string;
  selected: string;
  current?: string;
  svgOnly: boolean;
  onSelect?(item: MediaItem, value: string, trigger?: HTMLButtonElement): void;
  onVisibleSelection?(path: string, label: string): void;
};
export default function MediaBrowser(props: Props) {
  useMediaState();
  useApiState();
  const t = useTranslation();
  const pageActionHost = useContext(PageActionHost);
  const [search, setSearch] = useState(''),
    [source, setSource] = useState('all'),
    [folder, setFolder] = useState(''),
    [page, setPage] = useState(1),
    [failed, setFailed] = useState(new Set<string>());
  const [copySource, setCopySource] = useState<MediaItem>();
  const canCopy = props.mode === 'document' && !props.existingOnly && supportsColocatedMedia(props.documentPath);
  function needsCopy(item: MediaItem) {
    return canCopy && !item.unavailable && item.path.startsWith('content/') &&
      mediaValue(item, props.mode, props.documentPath) === null;
  }
  const eligible = media.listing.items.filter(
    (item) =>
      (!props.svgOnly || imageExtension(item.path) === 'svg') &&
      (props.mode === 'library' || mediaValue(item, props.mode, props.documentPath) !== null || needsCopy(item)),
  );
  const tree = mediaDirectoryTree(eligible);
  const names = new Set<string>();
  const duplicateNames = new Set<string>();
  for (const item of eligible) {
    if (names.has(item.name)) duplicateNames.add(item.name);
    names.add(item.name);
  }
  const directoryLabel = folder === 'public' ? t('公共图片') : folder === 'content' ? t('内容配图') : folder;
  const scanning = !media.listing.items.length && !media.error && (media.loading || !hasLoadedMediaListing());
  const unsupportedLocalCover =
    props.mode === 'colocated' && !supportsColocatedMedia(props.documentPath);
  const [uploadExpanded, setUploadExpanded] = useState(!!props.startUploading);
  const [uploadFeedback, setUploadFeedback] = useState<MediaUploadFeedback>();
  useLayoutEffect(() => {
    setUploadFeedback(undefined);
  }, [session.value, session.value?.identity.id, session.value?.identity.method]);
  // This browser is client-only. Reset the default only when crossing the
  // layout breakpoint, so manual disclosure choices survive ordinary renders.
  const [narrowLayout] = useState(() => window.matchMedia('(max-width: 760px)'));
  const [browseExpanded, setBrowseExpanded] = useState(!narrowLayout.matches);
  const browseDisclosure = useRef<HTMLDetailsElement>(null);
  function layoutChanged(event: MediaQueryListEvent) {
    const disclosure = browseDisclosure.current;
    if (event.matches && disclosure?.contains(document.activeElement))
      disclosure.querySelector('summary')?.focus({
        preventScroll: true,
      });
    if (disclosure) disclosure.open = !event.matches;
    setBrowseExpanded(!event.matches);
  }
  useEffect(() => {
    narrowLayout.addEventListener('change', layoutChanged);
    return () => {
      narrowLayout.removeEventListener('change', layoutChanged);
    };
  }, [narrowLayout]);
  function closeDirectory(restoreFocus: boolean) {
    const disclosure = browseDisclosure.current;
    if (!disclosure?.open) return;
    disclosure.open = false;
    setBrowseExpanded(false);
    if (restoreFocus) disclosure.querySelector('summary')?.focus({ preventScroll: true });
  }

  useEffect(() => {
    // The browser changes details.open before delivering toggle. Back can arrive in between.
    if (props.mode !== 'library') return;
    function dismissOutside(event: Event) {
      if (!narrowLayout.matches || !(event.target instanceof Node)) return;
      if (!browseDisclosure.current?.contains(event.target)) closeDirectory(false);
    }
    function dismissPointer(event: PointerEvent) {
      // Let the swipe handler see the open directory before dismissing it on touch.
      if (event.pointerType !== 'touch') dismissOutside(event);
    }
    function dismissEscape(event: KeyboardEvent) {
      if (!narrowLayout.matches || event.key !== 'Escape' || !browseDisclosure.current?.open) return;
      event.preventDefault();
      event.stopPropagation();
      closeDirectory(true);
    }
    document.addEventListener('pointerdown', dismissPointer);
    window.addEventListener('touchstart', dismissOutside, { passive: true });
    document.addEventListener('focusin', dismissOutside);
    document.addEventListener('keydown', dismissEscape, true);
    return () => {
      document.removeEventListener('pointerdown', dismissPointer);
      window.removeEventListener('touchstart', dismissOutside);
      document.removeEventListener('focusin', dismissOutside);
      document.removeEventListener('keydown', dismissEscape, true);
    };
  }, [props.mode, narrowLayout]);

  function chooseDirectory(path: string) {
    filter();
    setFolder(path);
    if (narrowLayout.matches) closeDirectory(true);
  }

  const browseDisclosureProps = () => ({
    ref: browseDisclosure,
    open: browseExpanded,
    onToggle: ($event: React.SyntheticEvent<HTMLDetailsElement>) => {
      if ($event.target !== $event.currentTarget) return;
      setBrowseExpanded(($event.currentTarget as HTMLDetailsElement).open);
    },
  });
  const sourceItems =
    source === 'all' ? eligible : eligible.filter((item) => item.path.startsWith(source + '/'));
  const folders = [
    {
      value: '',
      label: t('全部文件夹'),
    },
    ...[...new Set(sourceItems.map((item) => item.directory))].sort().map((value) => ({
      value,
      label: mediaFolderLabel(value),
    })),
  ];
  const terms = mediaSearchTerms(search);
  const matches = terms.length ? sourceItems.filter(item => {
    const path = item.path.toLocaleLowerCase();
    return terms.some(term => path.includes(term));
  }) : sourceItems;
  const filtered = matches.filter(item =>
    props.mode === 'library' ? inMediaDirectory(item, folder) : !folder || item.directory === folder,
  );
  const canWidenSearch = props.mode === 'library' && folder && terms.length > 0 && matches.length > filtered.length;
  const searchLabel = folder ? t('搜索当前文件夹') : t('搜索仓库图片');
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const items = filtered.slice((page - 1) * pageSize, page * pageSize);
  const choice = props.mode === 'library' ? undefined :
    items.find(item => item.path === props.selected && !item.unavailable);
  const visible = choice?.path ?? '';
  const choiceLabel = choice && !duplicateNames.has(choice.name) ? choice.name : visible;
  useLayoutEffect(() => {
    props.onVisibleSelection?.(visible, choiceLabel);
  }, [visible, choiceLabel]);
  const locateCurrent = useRef(props.mode !== 'library' && !!props.current);
  const previous = useRef({
    listing: media.listing,
    visible,
  });
  const uploadedPath = useRef(props.mode === 'library' ? '' : props.selected);
  function pageContaining(path: string) {
    const index = filtered.findIndex((item) => item.path === path && !item.unavailable);
    return index < 0 ? undefined : Math.floor(index / pageSize) + 1;
  }
  useLayoutEffect(() => {
    const last = previous.current;
    const listing = media.listing;
    previous.current = {
      listing,
      visible,
    };
    const changed = last.listing !== listing;
    if (changed) setFailed(new Set());
    if (
      folder &&
      (props.mode === 'library'
        ? !eligible.some((item) => inMediaDirectory(item, folder))
        : !folders.some((choice) => choice.value === folder))
    ) {
      setFolder('');
      setPage(1);
      return;
    }
    if (uploadedPath.current && !media.loading) {
      locateCurrent.current = false;
      setPage(pageContaining(uploadedPath.current) ?? 1);
      uploadedPath.current = '';
    } else if (locateCurrent.current) {
      setPage(pageContaining(props.current || '') ?? Math.min(page, pages));
      if (!media.loading && hasLoadedMediaListing()) locateCurrent.current = false;
    } else if (changed) {
      const selectedPage = last.visible === props.selected ? pageContaining(props.selected) : undefined;
      setPage(props.mode === 'library' ? 1 : (selectedPage ?? Math.min(page, pages)));
    }
  }, [media.listing, media.loading, visible, source, folder, search, page, props.selected]);
  useEffect(() => {
    void loadMedia();
    return subscribeWorkspaceChanged(() => loadMedia(true));
  }, []);
  function searchFiles(value: string) {
    filter();
    setSearch(value);
  }
  function filter() {
    locateCurrent.current = false;
    setPage(1);
  }
  function uploaded(item: MediaItem) {
    locateCurrent.current = false;
    uploadedPath.current = item.path;
    setSearch('');
    setSource('all');
    setFolder(props.mode === 'library' ? item.directory : '');
    const value = mediaValue(item, props.mode, props.documentPath);
    if (value !== null) props.onSelect?.(item, value);
  }
  function uploadStatus() {
    const feedback = uploadFeedback;
    let stateLabel = '上传处理结束';
    if (feedback?.active) stateLabel = '正在处理上传';
    else if (feedback?.paused) stateLabel = '上传已暂停';
    const summary = (
      <>
        {feedback?.validation && <p>{t(feedback.validation)}</p>}
        {feedback && feedback.total > 0 && (
          <p>
            {(feedback.validation || (!feedback.active && !feedback.paused)) && t('上次上传') + ' '}
            <strong>{t(stateLabel)}</strong>{' '}
            {t('已处理 {completed}/{total}，已上传 {uploaded}，失败 {failed}，未尝试 {skipped}', {
              completed: feedback.completed,
              total: feedback.total,
              uploaded: feedback.uploaded,
              failed: feedback.failed,
              skipped: feedback.skipped,
            })}
          </p>
        )}
        {feedback && feedback.uploaded > 0 && (
          <p className="muted">
            {t(
              props.mode === 'library'
                ? '已上传的图片已保存到仓库。'
                : '已上传的图片已保存到仓库，选用后仍需保存表单。',
            )}
          </p>
        )}
      </>
    );
    // The expanded panel already shows the uploaded filename and save reminder.
    const showFileResult = uploadExpanded && feedback?.total === 1 &&
      feedback.uploaded === 1 && !feedback.active && !feedback.validation;
    const finished = feedback && !feedback.active && (feedback.validation || feedback.total > 0);
    return (
      <div className="media-upload-feedback" role="status" aria-atomic="true">
        {showFileResult ? (
          <div className="sr-only">{summary}</div>
        ) : finished ? (
          <Toast
            key={JSON.stringify(feedback)}
            severity={feedback.validation || feedback.failed ? 'error' : 'success'}
            inline
            persistent
            announce={false}
          >
            {summary}
          </Toast>
        ) : (
          summary
        )}
      </div>
    );
  }
  function emptyMessage() {
    if (props.mode === 'document' && !props.documentPath && !props.existingOnly) {
      return t('先填文稿标题即可复制其他文稿的配图，也可以上传公共图片。');
    }
    if (props.mode === 'colocated' && !eligible.length) {
      return t('此处只显示文稿目录中的图片。要复用已上传的公共图片，请返回并选择「公共封面」。');
    }
    if (props.mode !== 'library' && !eligible.length && media.listing.items.length) {
      return t('此处只显示可用于当前字段的图片。其他文稿的配图不能直接引用。');
    }
    if (search || folder || source !== 'all') return t('试试其他关键词或文件夹。');
    return t('上传第一张图片，或刷新仓库查看已有图片。');
  }
  function choose(item: MediaItem, trigger: HTMLButtonElement) {
    if (media.loading || media.uploading || media.error) return;
    if (needsCopy(item)) {
      setCopySource(item);
      return;
    }
    const value = mediaValue(item, props.mode, props.documentPath);
    if (value !== null) props.onSelect?.(item, value, trigger);
  }
  return (
    <div aria-busy={media.loading || media.uploading} className="media-browser">
      <div
        className={classes('media-workspace', {
          'has-directory-tree': props.mode === 'library',
        })}
      >
        {props.mode === 'library' ? (
          <details {...browseDisclosureProps()} className="media-directory-disclosure">
            <ContentGroupSummary>
              <Icon name="folder" size={18} />
              <span>
                <strong title={folder || undefined}>{directoryLabel || t('图片目录')}</strong>
                <small>{t(search.trim() ? '找到 {count} 项' : '共 {count} 张图片', { count: scanning ? '—' : filtered.length })}</small>
              </span>
              <Icon name="chevron-right" size={16} />
            </ContentGroupSummary>
            <nav aria-label={t('图片目录')} className="media-directory-tree">
              <button
                aria-current={folder ? undefined : 'location'}
                className={classes('directory-all', {
                  active: !folder,
                })}
                onClick={() => chooseDirectory('')}
              >
                {t('全部图片')}
                <small>{scanning ? '—' : eligible.length}</small>
              </button>
              <ul>
                {tree.map((node) => (
                  <MediaDirectoryNode
                    key={node.path}
                    node={node}
                    selected={folder}
                    depth={0}
                    onSelect={chooseDirectory}
                  />
                ))}
              </ul>
              {scanning ? (
                <LoadingState label="正在读取仓库图片…" layout="menu" />
              ) : !tree.length && !media.error ? (
                <p className="muted small">{t('上传后显示图片目录')}</p>
              ) : null}
            </nav>
          </details>
        ) : null}
        <div className="media-results">
          {!props.existingOnly && <details
            open={uploadExpanded}
            className="media-upload-disclosure"
            onToggle={($event) => {
              setUploadExpanded(($event.target as HTMLDetailsElement).open);
            }}
          >
            <ContentGroupSummary>
              <Icon name="upload" size={18} />
              <strong>{t(props.mode === 'library' ? '上传图片' : '上传或导入')}</strong>
              <Icon name="chevron-right" size={16} />
            </ContentGroupSummary>
            <MediaUpload
              mode={props.mode}
              documentPath={props.documentPath}
              svgOnly={props.svgOnly}
              preferredDirectory={props.mode === 'library' ? folder : undefined}
              feedbackMode="external"
              onFeedback={($event) => {
                setUploadFeedback($event);
              }}
              onUploaded={uploaded}
            />
          </details>}
          {uploadStatus()}
          <div className="media-toolbar">
            {props.mode === 'library' && pageActionHost !== undefined ? (
              <PageActions>
                <SearchField
                  expandable
                  className="search-box"
                  label={searchLabel}
                  placeholder={t('搜索文件名或路径…')}
                  value={search}
                  onChange={searchFiles}
                />
              </PageActions>
            ) : (
              <label className="field media-search">
                <Icon name="search" size={17} />
                <input
                  value={search}
                  type="search"
                  aria-label={searchLabel}
                  placeholder={t('搜索文件名或路径…')}
                  onInput={event => searchFiles(event.currentTarget.value)}
                  onKeyDown={preventSearchSubmit}
                />
              </label>
            )}
            <NavigationRefresh
              label="刷新仓库"
              followsWorkspace
              busy={media.loading}
              blocked={media.uploading}
              onRefresh={() => loadMedia(true)}
            />
          </div>
          {props.mode !== 'library' ? (
            <details {...browseDisclosureProps()} className="media-filter-disclosure">
              <ContentGroupSummary>
                {props.mode === 'document' ? (
                  <span>
                    <strong>
                      {t('图片来源')}
                      {'：'}
                    </strong>
                    {source === 'public'
                      ? t('公共图片')
                      : source === 'content'
                        ? t('内容配图')
                        : t('全部')}{' '}
                  </span>
                ) : null}
                <span>
                  <strong>
                    {t('文件夹')}
                    {'：'}
                  </strong>
                  {mediaFolderLabel(folder) || t('全部文件夹')}
                </span>
              </ContentGroupSummary>
              <div className="media-filters">
                {props.mode === 'document' ? (
                  <div className="media-filter-control">
                    <span aria-hidden="true">{t('图片来源')}</span>
                    <SelectionField
                      value={source}
                      name="media-source"
                      label={t('图片来源')}
                      compact
                      options={[
                        {
                          value: 'all',
                          label: t('全部'),
                        },
                        {
                          value: 'public',
                          label: t('公共图片'),
                        },
                        {
                          value: 'content',
                          label: t('内容配图'),
                        },
                      ]}
                      onChange={($event) => {
                        filter();
                        setSource(String($event));
                      }}
                    />
                  </div>
                ) : null}
                <div className="media-filter-control">
                  <span aria-hidden="true">{t('文件夹')}</span>
                  <SelectionField
                    value={folder}
                    allowCustomValues={false}
                    name="media-folder"
                    label={t('文件夹')}
                    compact
                    options={folders}
                    onChange={($event) => {
                      filter();
                      setFolder(String($event));
                    }}
                  />
                </div>
              </div>
            </details>
          ) : null}
          {unsupportedLocalCover && !uploadExpanded ? (
            <p className="muted small">{t('此文稿不支持同目录封面，请在「公共封面」中选图。')}</p>
          ) : null}
          {media.error ? <ErrorNotice source="MediaBrowser" message={media.error} /> : null}
          {media.listing.truncated ? (
            <p className="notice">{t('图片或目录数量超过本次扫描上限，当前仅显示部分结果。')}</p>
          ) : null}
          {scanning || (media.loading && !items.length) ? (
            <LoadingState label="正在读取仓库图片…" layout="media" />
          ) : !media.loading && !filtered.length && !media.error && !unsupportedLocalCover ? (
            <div className="empty-state">
              <Icon name="image" size={34} />
              <h3>{t('没有找到图片')}</h3>
              <p className="muted small">
                {canWidenSearch ? t('当前文件夹中没有匹配的图片。') : emptyMessage()}
              </p>
              {canWidenSearch && (
                <Action className="secondary" onClick={event => {
                  const workspace = event.currentTarget.closest('.media-workspace');
                  followChoiceChange(event.currentTarget, () =>
                    workspace?.querySelector<HTMLButtonElement>('.media-card:enabled') ??
                    browseDisclosure.current?.querySelector('summary'),
                  );
                  chooseDirectory('');
                }}>
                  {t('查看全部文件夹中的 {count} 项结果', { count: matches.length })}
                </Action>
              )}
            </div>
          ) : (
            <div className="media-grid">
              {items.map((item) => {
                const copy = needsCopy(item);
                const showDirectory = duplicateNames.has(item.name);
                const card = (
                  <button
                    key={item.path}
                    type="button"
                    data-media-path={item.path}
                    title={showDirectory ? item.path : item.name}
                    aria-label={copy ? t('复制其他文稿的图片：{path}', { path: item.path }) : t(
                      props.current === item.path && props.selected !== item.path
                        ? '当前图片。选择图片：{p0}'
                        : '选择图片：{p0}',
                      {
                        p0: showDirectory ? item.path : item.name,
                      },
                    )}
                    aria-pressed={props.selected === item.path}
                    aria-haspopup={props.mode === 'library' || copy ? 'dialog' : undefined}
                    disabled={
                      !!item.unavailable || media.loading || media.uploading || !!media.error
                    }
                    className={classes('media-card', {
                      selected: props.selected === item.path,
                    })}
                    onClick={($event) => {
                      choose(item, $event.currentTarget as HTMLButtonElement);
                    }}
                  >
                    <span className="media-thumbnail">
                      {!item.unavailable && !failed.has(item.path) ? (
                        <MediaPreviewImage
                          item={item}
                          version={media.version}
                          thumbnail
                          onError={() => {
                            setFailed((previous) => new Set([...previous, item.path]));
                          }}
                        />
                      ) : (
                        <span className="muted small">{t(item.unavailable) || t('暂时无法预览')}</span>
                      )}
                      {props.selected === item.path && <Icon name="check" size={20} />}
                    </span>
                    <span className="media-name">{item.name}</span>
                    {showDirectory && <span className="media-path">{item.directory}</span>}
                    {copy && <span className="media-path">{t('复制到当前文稿')}</span>}
                    {props.current === item.path && props.selected !== item.path ? (
                      <span className="media-path">{t('当前图片')}</span>
                    ) : null}
                    <span className="media-size">
                      {imageExtension(item.path).toUpperCase()} {formatBytes(item.size)}
                    </span>
                  </button>
                );
                const issue = item.unavailable || (failed.has(item.path) && '暂时无法预览');
                return issue ? (
                  <div className="media-error-item" key={item.path}>
                    {card}
                    <ErrorDetails message={issue} source="MediaBrowser" />
                  </div>
                ) : (
                  card
                );
              })}
            </div>
          )}
          {!media.loading && !media.error && (props.mode !== 'library' || pages > 1) ? (
            <div className="media-pagination">
              <small className="muted">
                {t(search.trim() ? '找到 {count} 项' : '共 {count} 张图片', {
                  count: filtered.length,
                })}
              </small>
              {pages > 1 ? (
                <div className="row">
                  <Action tone="quiet"
                    type="button"
                    disabled={page <= 1}
                    className="text-button"
                    onClick={($event) => {
                      followPageChange($event.currentTarget as HTMLButtonElement);
                      locateCurrent.current = false;
                      setPage(page - 1);
                    }}
                  >
                    {t('上一页')}
                  </Action>
                  <small>
                    {page}
                    {' / '}
                    {pages}
                  </small>
                  <Action tone="quiet"
                    type="button"
                    disabled={page >= pages}
                    className="text-button"
                    onClick={($event) => {
                      followPageChange($event.currentTarget as HTMLButtonElement);
                      locateCurrent.current = false;
                      setPage(page + 1);
                    }}
                  >
                    {t('下一页')}
                  </Action>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
      {copySource && canCopy && (
        <PhotoManager
          mode="document"
          item={copySource}
          current={false}
          documentPath={props.documentPath}
          copyDirectory={documentDirectory(props.documentPath).slice(0, -1)}
          onClose={() => setCopySource(undefined)}
          onComplete={item => {
            setCopySource(undefined);
            if (item) uploaded(item);
          }}
        />
      )}
    </div>
  );
}
