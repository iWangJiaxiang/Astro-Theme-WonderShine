import { Action, SwitchField } from './design/Controls';
import { privateJpeg } from '../photo-privacy';
import Icon from './Icon';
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
import { useState, useLayoutEffect, useRef, useId } from 'react';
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
  selectedFile?: File;
  onCancel?(): void;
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
  const [customFolder, setCustomFolder] = useState('');
  const selectedFile = props.selectedFile;
  const [preview, setPreview] = useState('');
  useLayoutEffect(() => {
    if (!selectedFile) return;
    const url = URL.createObjectURL(selectedFile);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);
  const methodName = useId();
  const [method, setMethod] = useState('file');
  const [stripMetadata, setStripMetadata] = useState(true);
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
    setCustomFolder('');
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
  const destinations = uploadDestinations(props.mode, props.documentPath, t);
  useLayoutEffect(() => {
    setDirectory(destinations[0]?.value || '');
  }, [props.mode, props.documentPath]);
  useLayoutEffect(() => {
    const preferred = props.preferredDirectory;
    if (preferred && destinations.some((choice) => choice.value === preferred) && !media.uploading)
      setDirectory(preferred);
  }, [props.preferredDirectory]);
  const publicAllowed = props.mode !== 'equipment' && props.mode !== 'colocated';
  if (publicAllowed) {
    destinations.push({ value: 'custom', label: t('指定公共目录…') });
  }
  const custom = publicAllowed && directory === 'custom';
  const target = custom ? customFolder.trim().replace(/\/+$/, '') : directory;
  const invalidFolder = custom && (
    !target.startsWith('public/') || !isSafeMediaPath(target) ||
    target.split('/').some(part => ['node_modules', 'processed_images', 'dist'].includes(part))
  );
  const destination = destinations.find((choice) => choice.value === directory);
  const fixedDirectory = destinations.length === 1 && !publicAllowed;
  const showSaveNote = props.feedbackMode !== 'external' || !feedback.uploaded ||
    (feedback.total === 1 && !feedback.validation);
  const maxFileSize = media.listing.maxFileSize || MAX_UPLOAD_SIZE;
  const disabled = media.uploading || media.loading || !destination || invalidFolder;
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
    const identity = identityEpoch.value,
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
            const uploadFile = stripMetadata ? await privateJpeg(file) : file;
            if (disposed.current || !ownsBatch()) break;
            item = await uploadMedia(target, file.name, uploadFile);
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
        setDragging(!disabled && !selectedFile);
      }}
      onDragLeave={($event) => {
        if ($event.target !== $event.currentTarget) return;
        setDragging(false);
      }}
      onDrop={($event) => {
        $event.preventDefault();
        $event.stopPropagation();
        if (!selectedFile) drop($event as never);
      }}
    >
      {destinations.length > 0 ? (
        <>
          <div className="upload-settings">
            {selectedFile ? (
              <figure className="image-insert-preview">
                {preview && <img src={preview} alt="" />}
                <figcaption className="muted small">{selectedFile.name}</figcaption>
              </figure>
            ) : (
              <SelectionField
                name={methodName}
                label={t('上传方式')}
                value={method}
                disabled={media.uploading}
                options={[
                  { value: 'file', label: t('本地文件') },
                  { value: 'url', label: t('链接导入') },
                ]}
                onChange={value => setMethod(String(value))}
              />
            )}
            <div className="upload-directory-control">
              <span aria-hidden={!fixedDirectory}>{t('保存位置')}</span>
              {fixedDirectory ? (
                <span className="upload-destination">
                  <Icon name="folder" size={16} />
                  {destination?.label}
                </span>
              ) : (
                <SelectionField
                  value={destination ? directory : ''}
                  allowCustomValues={false}
                  name="upload-directory"
                  label={t('保存位置')}
                  compact
                  options={destinations}
                  disabled={media.uploading || media.loading}
                  onChange={value => setDirectory(String(value))}
                />
              )}
            </div>
          </div>
          {custom && (
            <label className="field upload-custom-folder">
              {t('公共目录路径')}
              <input
                type="text"
                value={customFolder}
                placeholder="public/img/friends"
                autoCapitalize="none"
                spellCheck={false}
                disabled={media.uploading}
                onChange={event => setCustomFolder(event.currentTarget.value)}
              />
              <small className="muted">
                {t(invalidFolder ? '请输入 public/ 下的有效目录' : '保存图片时会自动创建目录。')}
              </small>
            </label>
          )}
          {!fixedDirectory && (
            <small className="muted upload-destination" hidden={!!destination}>
              {destination
                ? props.mode === 'library' ? directory : destination.label
                : t('请选择保存位置')}
            </small>
          )}
          <small className="muted">{t(props.mode === 'document' && target.startsWith('content/')
            ? '上传会立即写入文稿目录。其他文稿可复制此图；如需共用同一文件，请选择公共图片。'
            : '上传会立即写入仓库。public 中的图片即使未被引用也可能公开。')}</small>
          {!props.svgOnly && method === 'file' && (
            <SwitchField label={t('移除本地 JPEG 的定位和相机信息')}
              hint={t('保留方向。其他格式和链接导入请自行检查。')}
              checked={stripMetadata} disabled={media.uploading} onChange={setStripMetadata} />
          )}
          {selectedFile && (
            <div className="row prompt-actions">
              <Action onClick={props.onCancel} disabled={media.uploading}>{t('取消')}</Action>
              <Action
                tone="primary"
                icon="upload"
                disabled={disabled}
                onClick={() => void upload([selectedFile])}
              >
                {media.uploading ? t('上传中…') : t('上传并插入')}
              </Action>
            </div>
          )}
          <div className="upload-actions" hidden={!!selectedFile || method !== 'file'}>
            <p className="muted small">
              {t('拖拽上传，每张最多 {limit} MB', {
                limit: maxFileSize / 1024 / 1024,
              })}
            </p>
            <Action
              type="button"
              disabled={disabled}
              tone="primary"
              icon="upload"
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
          <div className="media-url-import" hidden={method !== 'url'}>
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
              tone="primary"
              icon="link"
              onClick={() => void upload([{ url: imageURL.trim(), name: filename.trim() }])}
            >
              {t('导入图片')}
            </Action>
          </div>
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
                    <Action
                      tone="quiet"
                      icon="check"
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
          {showSaveNote && (
            <p className="muted small upload-note">
              {t(selectedFile || props.mode === 'library' ? '上传即保存到仓库。' : '上传即保存到仓库，选用后请保存表单。')}
            </p>
          )}
        </>
      ) : (
        <p className="muted small">{t('此文稿不支持同目录图片，请使用公共图片。')}</p>
      )}
    </section>
  );
}

export function uploadDestinations(mode: MediaMode, documentPath: string, t: ReturnType<typeof useTranslation>) {
  const bundle = supportsColocatedMedia(documentPath)
    ? documentDirectory(documentPath).replace(/\/$/, '')
    : '';
  if (mode === 'equipment')
    return [
      {
        value: equipmentImageDirectory,
        label: t('设备图片'),
      },
    ];
  const choices: { value: string; label: string }[] = [];
  if (mode !== 'colocated') {
    choices.push({ value: 'public/uploads', label: t(bundle && mode === 'document' ? '公共图片' : '公共图片（默认）') });
    const directories = new Set<string>();
    for (const item of media.listing.items) {
      if (!item.path.startsWith('public/') || item.directory === 'public/uploads') continue;
      if (item.directory.split('/').some(part => ['node_modules', 'processed_images', 'dist'].includes(part))) continue;
      directories.add(item.directory);
    }
    for (const value of [...directories].sort()) {
      choices.push({ value, label: mode === 'library' ? value : mediaFolderLabel(value) });
    }
  }
  if (bundle && ['document', 'colocated'].includes(mode))
    choices.unshift({
      value: bundle,
      label: t('当前文稿目录'),
    });
  return choices;
}
