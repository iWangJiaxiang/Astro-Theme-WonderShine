import { Action } from './design/Controls';
import { ContentGroupSummary } from './ContentGroup';
import { ErrorNotice } from './ErrorNotice';
import {
  documentDirectory,
  equipmentImageDirectory,
  equipmentImageExtensions,
  imageExtension,
  imageMime,
  isSafeMediaPath,
  MAX_UPLOAD_SIZE,
  mediaTypes,
  supportsColocatedMedia,
  type MediaItem,
  type MediaMode,
} from '../../shared/media';
import { useApiState, ApiError, apiTransportGeneration, errorMessage, identityEpoch, session } from '../api';
import { useTranslation, type Message } from '../i18n';
import { uploadMedia, media, useMediaState, setUploading } from '../media-store';
import { classes } from '../ui';
import { useState, useLayoutEffect, useRef, Fragment } from 'react';
import { mediaFolderLabel } from '../media-tree';
import SelectionField from './SelectionField';
export type MediaUploadFeedback = Readonly<{
  active: boolean;
  total: number;
  completed: number;
  uploaded: number;
  failed: number;
  skipped: number;
  paused: boolean;
  validation?: Message;
}>;
type Props = {
  feedbackMode?: 'internal' | 'external';
  mode: MediaMode;
  documentPath: string;
  svgOnly: boolean;
  preferredDirectory?: string;
  onUploaded?(item: MediaItem): void;
  onFeedback?(feedback: MediaUploadFeedback): void;
};
export default function MediaUpload(props: Props) {
  useMediaState();
  useApiState();
  const t = useTranslation();
  const input = useRef<HTMLInputElement>(null),
    [directory, setDirectory] = useState('public/uploads'),
    [dragging, setDragging] = useState(false),
    [error, setError] = useState<Message>('');
  const [imageURL, setImageURL] = useState('');
  const [filename, setFilename] = useState('');
  const [results, setResults] = useState<
      {
        name: string;
        item?: MediaItem;
        error?: Message;
        skipped?: boolean;
      }[]
    >([]),
    [total, setTotal] = useState(0),
    [completed, setCompleted] = useState(0);
  const emptyFeedback = (): MediaUploadFeedback => ({
    active: false,
    total: 0,
    completed: 0,
    uploaded: 0,
    failed: 0,
    skipped: 0,
    paused: false,
  });
  const [feedback, setFeedback] = useState<MediaUploadFeedback>(emptyFeedback());
  const disposed = useRef(false);
  const feedbackGeneration = useRef(0);
  useLayoutEffect(() => {
    disposed.current = false;
    return () => {
      disposed.current = true;
    };
  }, []);
  useLayoutEffect(() => {
    feedbackGeneration.current++;
    setImageURL('');
    setFilename('');
    setFeedback(emptyFeedback());
  }, [identityEpoch.value, session.value]);
  function publishFeedback(snapshot: MediaUploadFeedback) {
    setFeedback(snapshot);
    props.onFeedback?.({
      ...snapshot,
    });
  }
  const bundle = supportsColocatedMedia(props.documentPath)
    ? documentDirectory(props.documentPath).replace(/\/$/, '')
    : '';
  const destinations = (() => {
    if (props.mode === 'equipment')
      return [
        {
          value: equipmentImageDirectory,
          label: t('设备图片'),
        },
      ];
    const choices =
      props.mode === 'colocated'
        ? []
        : [
            {
              value: 'public/uploads',
              label: t('公共图片（默认）'),
            },
            ...[
              ...new Set(
                media.listing.items
                  .filter(
                    (item) =>
                      item.path.startsWith('public/') &&
                      !item.directory
                        .split('/')
                        .some((part) => ['node_modules', 'processed_images', 'dist'].includes(part)),
                  )
                  .map((item) => item.directory),
              ),
            ]
              .filter((path) => path !== 'public/uploads')
              .sort()
              .map((value) => ({
                value,
                label: props.mode === 'library' ? value : mediaFolderLabel(value),
              })),
          ];
    if (bundle && ['document', 'colocated'].includes(props.mode))
      choices.unshift({
        value: bundle,
        label: t('当前文稿目录'),
      });
    return choices;
  })();
  useLayoutEffect(() => {
    setDirectory(destinations[0]?.value || '');
  }, [props.mode, props.documentPath]);
  useLayoutEffect(() => {
    const preferred = props.preferredDirectory;
    if (preferred && destinations.some((choice) => choice.value === preferred) && !media.uploading)
      setDirectory(preferred);
  }, [props.preferredDirectory]);
  const publicAllowed = props.mode !== 'equipment' && props.mode !== 'colocated';
  if (publicAllowed && directory.startsWith('public/') && !destinations.some(choice => choice.value === directory)) {
    destinations.push({ value: directory, label: mediaFolderLabel(directory) });
  }
  async function publicFolder(path: string) {
    const value = path.trim().replace(/\/+$/, '');
    if (!value.startsWith('public/') || !isSafeMediaPath(value) ||
        value.split('/').some(part => ['node_modules', 'processed_images', 'dist'].includes(part))) {
      throw new Error('请输入 public/ 下的有效目录');
    }
    return { value, label: mediaFolderLabel(value) };
  }
  const destination = destinations.find((choice) => choice.value === directory);
  const uploadTone = props.mode === 'library' ? 'primary' : 'secondary';
  const maxFileSize = media.listing.maxFileSize || MAX_UPLOAD_SIZE;
  const disabled = media.uploading || media.loading || !destination;
  const accept = props.svgOnly
    ? '.svg'
    : (directory === equipmentImageDirectory ? equipmentImageExtensions : Object.keys(mediaTypes))
        .map((type) => '.' + type)
        .join(',');
  async function upload(files: (File | { url: string; name: string })[]) {
    if (media.uploading || disabled || !files.length) return;
    setError('');
    if (files.length > 20) {
      setError('每次最多选择 20 张图片');
      if (!disposed.current)
        publishFeedback({
          ...feedback,
          validation: '每次最多选择 20 张图片',
        });
      return;
    }
    const target = directory,
      identity = identityEpoch.value,
      transport = apiTransportGeneration.value,
      generation = ++feedbackGeneration.current;
    let uploaded = 0,
      failed = 0,
      skippedCount = 0,
      paused = false;
    const ownsBatch = () => identity === identityEpoch.value && transport === apiTransportGeneration.value;
    const feedbackIsLive = () =>
      !disposed.current && generation === feedbackGeneration.current && ownsBatch();
    const reportBatch = (active: boolean) => {
      if (!feedbackIsLive()) return;
      // Legacy completed can advance after an identity break; it is not feedback.
      publishFeedback({
        active,
        total: files.length,
        completed: uploaded + failed,
        uploaded,
        failed,
        skipped: skippedCount,
        paused,
      });
    };
    setResults([]);
    setTotal(files.length);
    setCompleted(0);
    setUploading(true);
    reportBatch(true);
    try {
      for (const file of files) {
        if (disposed.current || !ownsBatch()) break;
        let outcome: 'uploaded' | 'failed' | undefined;
        try {
          let item: MediaItem;
          if ('url' in file) {
            item = await uploadMedia(target, file.name, { url: file.url, svgOnly: props.svgOnly });
            if (feedbackIsLive()) {
              setImageURL('');
              setFilename('');
            }
          } else {
            if (!imageMime(file.name) || (props.svgOnly && imageExtension(file.name) !== 'svg'))
              throw new Error(props.svgOnly ? '请选择 SVG 图片' : '请选择支持的图片格式');
            if (!file.size) throw new Error('不能上传空文件');
            if (file.size > maxFileSize)
              throw new ApiError('每张图片不能超过 {limit} MB', 413, {
                limit: maxFileSize / 1024 / 1024,
              });
            item = await uploadMedia(target, file.name, file);
          }
          if (!ownsBatch()) break;
          setResults((previous) => [
            ...previous,
            {
              name: file.name,
              item,
            },
          ]);
          outcome = 'uploaded';
          if (!disposed.current) props.onUploaded?.(item);
        } catch (reason) {
          if (!ownsBatch()) break;
          outcome = 'failed';
          setResults((previous) => [
            ...previous,
            {
              name: file.name || t('图片链接'),
              error: errorMessage(reason),
            },
          ]);
          if (reason instanceof ApiError && [401, 403, 409].includes(reason.status)) {
            paused = true;
            for (const skipped of files.slice(uploaded + failed + 1)) {
              setResults((previous) => [
                ...previous,
                {
                  name: skipped.name,
                  error: '上传已暂停，请检查提示后重新选择未上传的图片',
                  skipped: true,
                },
              ]);
              if (feedbackIsLive()) skippedCount++;
            }
            break;
          }
        } finally {
          setCompleted((count) => count + 1);
          if (feedbackIsLive()) {
            if (outcome === 'uploaded') uploaded++;
            if (outcome === 'failed') failed++;
          }
          reportBatch(true);
        }
      }
    } finally {
      setUploading(false);
      reportBatch(false);
    }
  }
  function select(event: Event) {
    const element = event.target as HTMLInputElement;
    const files = Array.from(element.files || []);
    element.value = '';
    void upload(files);
  }
  function drop(event: DragEvent) {
    setDragging(false);
    void upload(Array.from(event.dataTransfer?.files || []));
  }
  return (
    <section
      aria-label={t('上传图片')}
      className={classes('media-upload', {
        dragging: dragging,
      })}
      onDragOver={($event) => {
        $event.preventDefault();
        setDragging(!disabled);
      }}
      onDragLeave={($event) => {
        if ($event.target !== $event.currentTarget) return;
        setDragging(false);
      }}
      onDrop={($event) => {
        $event.preventDefault();
        $event.stopPropagation();
        drop($event as never);
      }}
    >
      {destinations.length > 0 ? (
        <Fragment>
          <div className="upload-actions">
            <p className="muted small">
              {t('拖拽上传，每张最多 {limit} MB', {
                limit: maxFileSize / 1024 / 1024,
              })}
            </p>
            <Action
              type="button"
              disabled={disabled}
              tone={uploadTone}
              className={uploadTone}
              onClick={() => {
                input.current?.click();
              }}
            >
              {media.uploading ? t('上传中…') : t('选择文件')}
            </Action>
            <input
              ref={input}
              type="file"
              accept={accept}
              multiple
              disabled={disabled}
              aria-label={t('选择上传图片')}
              className="upload-file-input"
              onChange={($event) => {
                select($event as never);
              }}
            />
          </div>
          <div className="upload-directory-control">
            <span aria-hidden="true">{t('保存位置')}</span>
            <SelectionField
              value={destination ? directory : ''}
              allowCustomValues={false}
              name="upload-directory"
              createOption={publicAllowed ? publicFolder : undefined}
              searchPlaceholder={publicAllowed ? t('搜索或输入 public/ 下的新目录') : undefined}
              createLabel="使用目录「{title}」"
              createHint={t('保存图片时会自动创建目录。')}
              label={t('保存位置')}
              compact
              options={destinations}
              disabled={media.uploading || media.loading}
              onChange={($event) => {
                setDirectory(String($event));
              }}
            />
          </div>
          <small
            className="muted upload-destination"
            hidden={props.mode === 'library' && destination?.label === directory}
          >
            {destination
              ? props.mode === 'library'
                ? t('文件位置') + '：' + directory
                : destination.label
              : t('请选择保存位置')}
          </small>
          <details className="media-url-import">
            <ContentGroupSummary>{t('从链接导入')}</ContentGroupSummary>
            <label className="field">
              {t('图片链接')}
              <input
                type="text"
                inputMode="url"
                placeholder="https://…"
                spellCheck={false}
                autoCapitalize="none"
                value={imageURL}
                disabled={media.uploading}
                onChange={event => setImageURL(event.currentTarget.value)}
              />
            </label>
            <label className="field">
              {t('文件名（可选）')}
              <input
                type="text"
                placeholder={t('留空时使用链接中的文件名')}
                value={filename}
                disabled={media.uploading}
                onChange={event => setFilename(event.currentTarget.value)}
              />
            </label>
            <Action
              disabled={disabled || !imageURL.trim()}
              tone={uploadTone}
              onClick={() => void upload([{ url: imageURL.trim(), name: filename.trim() }])}
            >
              {t('导入图片')}
            </Action>
          </details>
          {media.uploading ? (
            <div role={props.feedbackMode === 'external' ? undefined : 'status'} className="upload-progress">
              <progress aria-label={t('图片上传进度')} max={total} value={completed} />
              {t('正在上传 {current}/{total}', {
                current: Math.min(completed + 1, total),
                total: total,
              })}
            </div>
          ) : null}
          {error && props.feedbackMode !== 'external' ? (
            <ErrorNotice source="MediaUpload" message={error} />
          ) : null}
          {results.length ? (
            <ul
              aria-live={props.feedbackMode === 'external' ? undefined : 'polite'}
              className="upload-results"
            >
              {results.map((result, index) => (
                <li key={index}>
                  {result.item ? (
                    <Action tone="quiet"
                      type="button"
                      disabled={media.uploading}
                      className="text-button"
                      onClick={() => {
                        result.item && props.onUploaded?.(result.item);
                      }}
                    >
                      {t('已上传：{name}', {
                        name: result.item.name,
                      })}
                    </Action>
                  ) : (
                    <ErrorNotice
                      source="MediaUpload"
                      message={result.error || '操作失败'}
                      prefix={result.name + ' — '}
                      className="upload-error"
                      announce={props.feedbackMode !== 'external'}
                    />
                  )}
                </li>
              ))}
            </ul>
          ) : null}
          <p className="muted small upload-note">
            {t(props.mode === 'library' ? '上传即保存到仓库。' : '上传即保存到仓库，选用后请保存表单。')}
          </p>
        </Fragment>
      ) : (
        <p className="muted small">{t('此文稿不支持同目录图片，请使用公共图片。')}</p>
      )}
    </section>
  );
}
