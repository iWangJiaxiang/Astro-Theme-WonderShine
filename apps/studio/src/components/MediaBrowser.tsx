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
import { t } from '../i18n';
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
import {
  classes,
  component,
  preventSearchSubmit,
  domRef,
  type StudioComponent,
} from '../react-component';
import { computed, onBeforeUnmount, onMounted, ref, watch } from '../reactivity';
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
};
type Events = {
  select: [item: MediaItem, value: string, trigger?: HTMLButtonElement];
  visibleSelection: [path: string];
};
const MediaBrowser: StudioComponent<Props, Events> = component<Props, Events>(
  'MediaBrowser',
  (props, emit, expose) => {
    const search = ref(''),
      source = ref('all'),
      folder = ref(''),
      page = ref(1),
      failed = ref(new Set<string>());
    const eligible = computed(() =>
      mediaListing.value.items.filter(
        (item) =>
          (!props.svgOnly || imageExtension(item.path) === 'svg') &&
          (props.mode === 'library' || mediaValue(item, props.mode, props.documentPath) !== null),
      ),
    );
    const tree = computed(() => mediaDirectoryTree(eligible.value));
    const uploadExpanded = ref(!!props.startUploading);
    const uploadFeedback = ref<MediaUploadFeedback>();
    watch(
      () => [session.value, session.value?.identity.id, session.value?.identity.method] as const,
      () => {
        uploadFeedback.value = undefined;
      },
    );
    // This browser is client-only. Reset the default only when crossing the
    // layout breakpoint, so manual disclosure choices survive ordinary renders.
    const narrowLayout = window.matchMedia('(max-width: 760px)');
    const browseExpanded = ref(!narrowLayout.matches);
    const browseDisclosure = ref<HTMLDetailsElement>();
    function layoutChanged(event: MediaQueryListEvent) {
      const disclosure = browseDisclosure.value;
      if (event.matches && disclosure?.contains(document.activeElement))
        disclosure.querySelector('summary')?.focus({
          preventScroll: true,
        });
      if (disclosure) disclosure.open = !event.matches;
      browseExpanded.value = !event.matches;
    }
    narrowLayout.addEventListener('change', layoutChanged);
    onBeforeUnmount(() => {
      narrowLayout.removeEventListener('change', layoutChanged);
    });
    const browseDisclosureProps = () => ({
      ref: domRef(browseDisclosure),
      open: browseExpanded.value,
      onToggle: ($event: React.SyntheticEvent<HTMLDetailsElement>) => {
        if ($event.target !== $event.currentTarget) return;
        browseExpanded.value = ($event.currentTarget as HTMLDetailsElement).open;
      },
    });
    const sourceItems = computed(() =>
      source.value === 'all'
        ? eligible.value
        : eligible.value.filter((item) => item.path.startsWith(source.value + '/')),
    );
    const folders = computed(() => [
      {
        value: '',
        label: t('全部文件夹'),
      },
      ...[...new Set(sourceItems.value.map((item) => item.directory))].sort().map((value) => ({
        value,
        label: mediaFolderLabel(value),
      })),
    ]);
    const filtered = computed(() =>
      sourceItems.value.filter(
        (item) =>
          (props.mode === 'library'
            ? inMediaDirectory(item, folder.value)
            : !folder.value || item.directory === folder.value) &&
          item.path.toLocaleLowerCase().includes(search.value.trim().toLocaleLowerCase()),
      ),
    );
    const pages = computed(() => Math.max(1, Math.ceil(filtered.value.length / pageSize)));
    const items = computed(() => filtered.value.slice((page.value - 1) * pageSize, page.value * pageSize));
    watch(
      () =>
        props.mode !== 'library' &&
        items.value.some((item) => item.path === props.selected && !item.unavailable)
          ? props.selected
          : '',
      (path) => emit('visibleSelection', path),
    );
    watch(folders, (choices) => {
      if (props.mode !== 'library' && !choices.some((choice) => choice.value === folder.value))
        folder.value = '';
    });
    let locateCurrent = props.mode !== 'library' && !!props.current;
    watch([search, source, folder], () => {
      locateCurrent = false;
      page.value = 1;
    });
    function pageContaining(path: string) {
      const index = filtered.value.findIndex((item) => item.path === path && !item.unavailable);
      return index < 0 ? undefined : Math.floor(index / pageSize) + 1;
    }
    function locateStoredImage() {
      if (!locateCurrent) return;
      page.value = pageContaining(props.current || '') ?? page.value;
      // A preview can omit the image or place it on a different page.
      if (!mediaLoading.value && hasLoadedMediaListing()) locateCurrent = false;
    }
    watch([mediaListing, items], ([listing], [previousListing, previousPage]) => {
      if (listing === previousListing) return;
      failed.value = new Set();
      if (folder.value && !eligible.value.some((item) => inMediaDirectory(item, folder.value)))
        folder.value = '';
      if (props.mode === 'library') {
        page.value = 1;
      } else {
        const wasVisible = previousPage.some((item) => item.path === props.selected && !item.unavailable);
        const selectedPage = wasVisible ? pageContaining(props.selected) : undefined;
        page.value = selectedPage ?? Math.min(page.value, pages.value);
      }
    });
    watch([mediaVersion, mediaLoading], locateStoredImage);
    onMounted(() => {
      void loadMedia();
      locateStoredImage();
    });
    onBeforeUnmount(subscribeWorkspaceChanged(() => loadMedia(true)));
    function uploaded(item: MediaItem) {
      locateCurrent = false;
      search.value = '';
      source.value = 'all';
      folder.value = props.mode === 'library' ? item.directory : '';
      page.value = pageContaining(item.path) ?? 1;
      const value = mediaValue(item, props.mode, props.documentPath);
      if (value !== null) emit('select', item, value);
    }
    function uploadStatus() {
      const feedback = uploadFeedback.value;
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
      if (value !== null && !mediaLoading.value && !mediaError.value) emit('select', item, value, trigger);
    }
    return () => (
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
                <span>{folder.value || t('全部图片')}</span>
              </ContentGroupSummary>
              <nav aria-label={t('图片目录')} className="media-directory-tree">
                <button
                  aria-current={folder.value ? undefined : 'location'}
                  className={classes('directory-all', {
                    active: !folder.value,
                  })}
                  onClick={() => {
                    folder.value = '';
                  }}
                >
                  {t('全部图片')}
                  <small>{eligible.value.length}</small>
                </button>
                <ul>
                  {tree.value.map((node) => (
                    <MediaDirectoryNode
                      key={node.path}
                      node={node}
                      selected={folder.value}
                      depth={0}
                      onSelect={($event) => {
                        folder.value = $event;
                      }}
                    />
                  ))}
                </ul>
                {!tree.value.length ? <p className="muted small">{t('上传后显示图片目录')}</p> : null}
              </nav>
            </details>
          ) : null}
          <div className="media-results">
            <details
              open={uploadExpanded.value}
              className="media-upload-disclosure"
              onToggle={($event) => {
                uploadExpanded.value = ($event.target as HTMLDetailsElement).open;
              }}
            >
              <ContentGroupSummary>
                <strong>{t('上传图片')}</strong>
              </ContentGroupSummary>
              <MediaUpload
                mode={props.mode}
                documentPath={props.documentPath}
                svgOnly={props.svgOnly}
                preferredDirectory={props.mode === 'library' ? folder.value : undefined}
                feedbackMode="external"
                onFeedback={($event) => {
                  uploadFeedback.value = $event;
                }}
                onUploaded={uploaded}
              />
            </details>
            {uploadStatus()}
            <div className="media-toolbar">
              <label className="field field-inline media-search">
                <span>{t('搜索图片')}</span>
                <input
                  value={search.value ?? ''}
                  type="search"
                  aria-label={t('搜索仓库图片')}
                  placeholder={t('搜索文件名…')}
                  onInput={($event) => {
                    search.value = ($event.target as HTMLInputElement).value;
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
                      {source.value === 'public'
                        ? t('公共图片')
                        : source.value === 'content'
                          ? t('内容配图')
                          : t('全部')}{' '}
                    </span>
                  ) : null}
                  <span>
                    <strong>
                      {t('文件夹')}
                      {'：'}
                    </strong>
                    {mediaFolderLabel(folder.value) || t('全部文件夹')}
                  </span>
                </ContentGroupSummary>
                <div className="media-filters">
                  {props.mode === 'document' ? (
                    <div className="media-filter-control">
                      <span aria-hidden="true">{t('图片来源')}</span>
                      <SelectionField
                        modelValue={source.value}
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
                        onUpdateModelValue={($event) => {
                          source.value = String($event);
                        }}
                      />
                    </div>
                  ) : null}
                  <div className="media-filter-control">
                    <span aria-hidden="true">{t('文件夹')}</span>
                    <SelectionField
                      modelValue={folder.value}
                      allowCustomValues={false}
                      name="media-folder"
                      label={t('文件夹')}
                      compact
                      options={folders.value}
                      onUpdateModelValue={($event) => {
                        folder.value = String($event);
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
                  {folder.value || t('全部图片')}
                </span>
                <small>
                  {t('共 {count} 张图片', {
                    count: filtered.value.length,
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
            {!mediaLoading.value && !filtered.value.length && !mediaError.value ? (
              <div className="empty-state">
                <Icon name="image" size={34} />
                <h3>{t('没有找到图片')}</h3>
                <p className="muted small">
                  {search.value || folder.value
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
                {items.value.map((item) => {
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
                        {!item.unavailable && !failed.value.has(item.path) ? (
                          <MediaPreviewImage
                            item={item}
                            version={mediaVersion.value}
                            thumbnail
                            onError={() => {
                              failed.value = new Set([...failed.value, item.path]);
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
                  const issue = item.unavailable || (failed.value.has(item.path) && '暂时无法预览');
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
            {!mediaLoading.value && !mediaError.value && (props.mode !== 'library' || pages.value > 1) ? (
              <div className="media-pagination">
                <small className="muted">
                  {t('共 {count} 张图片', {
                    count: filtered.value.length,
                  })}
                </small>
                {pages.value > 1 ? (
                  <div className="row">
                    <button
                      type="button"
                      disabled={page.value <= 1}
                      className="text-button"
                      onClick={($event) => {
                        followPageChange($event.currentTarget as HTMLButtonElement);
                        locateCurrent = false;
                        page.value--;
                      }}
                    >
                      {t('上一页')}
                    </button>
                    <small>
                      {page.value}
                      {' / '}
                      {pages.value}
                    </small>
                    <button
                      type="button"
                      disabled={page.value >= pages.value}
                      className="text-button"
                      onClick={($event) => {
                        followPageChange($event.currentTarget as HTMLButtonElement);
                        locateCurrent = false;
                        page.value++;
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
  },
  {
    mode: 'library',
    documentPath: '',
    selected: '',
    svgOnly: false,
  },
);
export default MediaBrowser;
