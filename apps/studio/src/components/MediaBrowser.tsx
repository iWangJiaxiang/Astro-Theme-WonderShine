import { ContentGroupSummary } from './ContentGroup';
import { NavigationRefresh } from '../navigation-refresh';
import { followPageChange } from '../choice-focus';
import { Toast } from './Toast';
import { ErrorDetails, ErrorNotice } from './ErrorNotice';
import {
  formatBytes,
  imageExtension,
  mediaValue,
  supportsColocatedMedia,
  type MediaItem,
  type MediaMode,
} from '../../shared/media';
import { session } from '../api';
import { useTranslation } from '../i18n';
import { subscribeWorkspaceChanged } from '../workspace-events';
import {
  hasLoadedMediaListing,
  loadMedia,
  mediaError,
  mediaListing,
  mediaLoading,
  mediaUploading,
  mediaVersion,
} from '../media-store';
import { inMediaDirectory, mediaDirectoryTree, mediaFolderLabel } from '../media-tree';
import { classes, preventSearchSubmit } from '../react-component';
import { useSignals } from '../reactivity';
import { useState, useLayoutEffect, useRef, Fragment, useEffect } from 'react';
import Icon from './Icon';
import LoadingState from './LoadingState';
import MediaDirectoryNode from './MediaDirectoryNode';
import MediaPreviewImage from './MediaPreviewImage';
import MediaUpload, { type MediaUploadFeedback } from './MediaUpload';
import SelectionField from './SelectionField';
const pageSize = 24;
type Props = {
  mode: MediaMode;
  startUploading?: boolean;
  documentPath: string;
  selected: string;
  current?: string;
  svgOnly: boolean;
  onSelect?(item: MediaItem, value: string, trigger?: HTMLButtonElement): void;
  onVisibleSelection?(path: string): void;
};
export default function MediaBrowser(props: Props) {
  useSignals();
  const t = useTranslation();
  const [search, setSearch] = useState(''),
    [source, setSource] = useState('all'),
    [folder, setFolder] = useState(''),
    [page, setPage] = useState(1),
    [failed, setFailed] = useState(new Set<string>());
  const eligible = mediaListing.value.items.filter(
    (item) =>
      (!props.svgOnly || imageExtension(item.path) === 'svg') &&
      (props.mode === 'library' || mediaValue(item, props.mode, props.documentPath) !== null),
  );
  const tree = mediaDirectoryTree(eligible);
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
  const filtered = sourceItems.filter(
    (item) =>
      (props.mode === 'library' ? inMediaDirectory(item, folder) : !folder || item.directory === folder) &&
      item.path.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  );
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const items = filtered.slice((page - 1) * pageSize, page * pageSize);
  const visible =
    props.mode !== 'library' && items.some((item) => item.path === props.selected && !item.unavailable)
      ? props.selected
      : '';
  useLayoutEffect(() => {
    props.onVisibleSelection?.(visible);
  }, [visible]);
  const locateCurrent = useRef(props.mode !== 'library' && !!props.current);
  const previous = useRef({
    listing: mediaListing.value,
    visible,
  });
  const uploadedPath = useRef('');
  function pageContaining(path: string) {
    const index = filtered.findIndex((item) => item.path === path && !item.unavailable);
    return index < 0 ? undefined : Math.floor(index / pageSize) + 1;
  }
  useLayoutEffect(() => {
    const last = previous.current;
    const listing = mediaListing.value;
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
    if (uploadedPath.current) {
      setPage(pageContaining(uploadedPath.current) ?? 1);
      uploadedPath.current = '';
    } else if (locateCurrent.current) {
      setPage(pageContaining(props.current || '') ?? Math.min(page, pages));
      if (!mediaLoading.value && hasLoadedMediaListing()) locateCurrent.current = false;
    } else if (changed) {
      const selectedPage = last.visible === props.selected ? pageContaining(props.selected) : undefined;
      setPage(props.mode === 'library' ? 1 : (selectedPage ?? Math.min(page, pages)));
    }
  }, [mediaListing.value, mediaLoading.value, visible, source, folder, search, page, props.selected]);
  useEffect(() => {
    void loadMedia();
    return subscribeWorkspaceChanged(() => loadMedia(true));
  }, []);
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
            {feedback.validation && t('上次上传') + ' '}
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
    const finished = feedback && !feedback.active && (feedback.validation || feedback.total > 0);
    return (
      <div className="media-upload-feedback" role="status" aria-atomic="true">
        {finished ? (
          <Toast
            key={JSON.stringify(feedback)}
            severity={feedback.validation || feedback.failed ? 'error' : 'success'}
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
  function choose(item: MediaItem, trigger: HTMLButtonElement) {
    const value = mediaValue(item, props.mode, props.documentPath);
    if (value !== null && !mediaLoading.value && !mediaError.value) props.onSelect?.(item, value, trigger);
  }
  return (
    <div aria-busy={mediaLoading.value || mediaUploading.value} className="media-browser">
      <div
        className={classes('media-workspace', {
          'has-directory-tree': props.mode === 'library',
        })}
      >
        {props.mode === 'library' ? (
          <details {...browseDisclosureProps()} className="media-directory-disclosure">
            <ContentGroupSummary>
              <strong>{t('图片目录')}</strong>
              <span>{folder || t('全部图片')}</span>
            </ContentGroupSummary>
            <nav aria-label={t('图片目录')} className="media-directory-tree">
              <button
                aria-current={folder ? undefined : 'location'}
                className={classes('directory-all', {
                  active: !folder,
                })}
                onClick={() => {
                  filter();
                  setFolder('');
                }}
              >
                {t('全部图片')}
                <small>{eligible.length}</small>
              </button>
              <ul>
                {tree.map((node) => (
                  <MediaDirectoryNode
                    key={node.path}
                    node={node}
                    selected={folder}
                    depth={0}
                    onSelect={($event) => {
                      filter();
                      setFolder($event);
                    }}
                  />
                ))}
              </ul>
              {!tree.length ? <p className="muted small">{t('上传后显示图片目录')}</p> : null}
            </nav>
          </details>
        ) : null}
        <div className="media-results">
          <details
            open={uploadExpanded}
            className="media-upload-disclosure"
            onToggle={($event) => {
              setUploadExpanded(($event.target as HTMLDetailsElement).open);
            }}
          >
            <ContentGroupSummary>
              <strong>{t('上传图片')}</strong>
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
          </details>
          {uploadStatus()}
          <div className="media-toolbar">
            <label className="field field-inline media-search">
              <span>{t('搜索图片')}</span>
              <input
                value={search ?? ''}
                type="search"
                aria-label={t('搜索仓库图片')}
                placeholder={t('搜索文件名…')}
                onInput={($event) => {
                  filter();
                  setSearch(($event.target as HTMLInputElement).value);
                }}
                onKeyDown={preventSearchSubmit}
              />
            </label>
            <NavigationRefresh
              label="刷新仓库"
              followsWorkspace
              busy={mediaLoading.value}
              blocked={mediaUploading.value}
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
          {props.mode === 'library' ? (
            <div className="media-location">
              <span>
                {t('文件位置')}
                {'：'}
                {folder || t('全部图片')}
              </span>
              <small>
                {t('共 {count} 张图片', {
                  count: filtered.length,
                })}
              </small>
            </div>
          ) : null}
          {props.mode === 'colocated' && !supportsColocatedMedia(props.documentPath) ? (
            <p className="muted small">{t('此文稿不支持同目录封面，请在「公共封面」中选图。')}</p>
          ) : null}
          {mediaError.value ? <ErrorNotice source="MediaBrowser" message={mediaError.value} /> : null}
          {mediaListing.value.truncated ? (
            <p className="notice">{t('图片或目录数量超过本次扫描上限，当前仅显示部分结果。')}</p>
          ) : null}
          {mediaLoading.value ? (
            <LoadingState label="正在读取仓库图片…" compact={!!mediaListing.value.items.length} />
          ) : null}
          {!mediaLoading.value && !filtered.length && !mediaError.value ? (
            <div className="empty-state">
              <Icon name="image" size={34} />
              <h3>{t('没有找到图片')}</h3>
              <p className="muted small">
                {search || folder
                  ? t('试试其他关键词或文件夹。')
                  : props.mode === 'colocated'
                    ? supportsColocatedMedia(props.documentPath)
                      ? t('上传图片后即可在这里选择。')
                      : t('请改用公共封面选择公共图片。')
                    : t('上传第一张图片，或刷新仓库查看已有图片。')}
              </p>
            </div>
          ) : (
            <div className="media-grid">
              {items.map((item) => {
                const card = (
                  <button
                    key={item.path}
                    type="button"
                    data-media-path={item.path}
                    aria-label={t(
                      props.current === item.path && props.selected !== item.path
                        ? '当前图片。选择图片：{p0}'
                        : '选择图片：{p0}',
                      {
                        p0: item.name,
                      },
                    )}
                    aria-pressed={props.selected === item.path}
                    aria-haspopup={props.mode === 'library' ? 'dialog' : undefined}
                    disabled={
                      !!item.unavailable || mediaLoading.value || mediaUploading.value || !!mediaError.value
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
                          version={mediaVersion.value}
                          thumbnail
                          onError={() => {
                            setFailed((previous) => new Set([...previous, item.path]));
                          }}
                        />
                      ) : (
                        <span className="muted small">{t(item.unavailable) || t('暂时无法预览')}</span>
                      )}
                    </span>
                    <span className="media-name">{item.name}</span>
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
          {!mediaLoading.value && !mediaError.value && (props.mode !== 'library' || pages > 1) ? (
            <div className="media-pagination">
              <small className="muted">
                {t('共 {count} 张图片', {
                  count: filtered.length,
                })}
              </small>
              {pages > 1 ? (
                <div className="row">
                  <button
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
                  </button>
                  <small>
                    {page}
                    {' / '}
                    {pages}
                  </small>
                  <button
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
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
