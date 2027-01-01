import { api, errorMessage, identityEpoch } from '../api';
import type { MediaReview } from '../../shared/publication';
import type { Message } from '../i18n';
import { invalidateMediaImages, invalidateMediaListing, loadMedia } from '../media-store';
import { Toast } from './Toast';
import { ErrorNotice } from './ErrorNotice';
import { formatBytes, isEquipmentImage, mediaChanged, type MediaItem } from '../../shared/media';
import { locale, useTranslation } from '../i18n';
import { media, useMediaState } from '../media-store';
import { useState, useId, useEffect, useRef } from 'react';
import Modal from './Modal';
import { Action } from './design/Controls';
import Icon from './Icon';
import MediaBrowser from './MediaBrowser';
import MediaPreviewImage from './MediaPreviewImage';
import PhotoManager from './PhotoManager';

export type MediaChange = {
  paths: string[];
  time: Date;
  localOnly: boolean;
  quality?: number;
  results?: Map<string, Message>;
};

export function MediaChangeHistory({ changes, optimize = false, summaryRef }: {
  changes: MediaChange[];
  optimize?: boolean;
  summaryRef?: React.Ref<HTMLElement>;
}) {
  const t = useTranslation();
  const [copyResult, setCopyResult] = useState<{ source: Date | MediaChange[]; success: boolean }>();
  const copyAttempt = useRef(0);
  if (!changes.length) return null;
  function operation(quality?: number) {
    if (!optimize) return t('删除');
    return quality ? t('有损压缩，画质 {quality}/100', { quality }) : t('无损压缩');
  }
  function copyAll() {
    const records = changes.map(change => {
      const lines = [change.time.toISOString() + ' ' + operation(change.quality)];
      if (change.results) {
        for (const [path, status] of change.results) lines.push(path + ' — ' + t(status));
      } else {
        lines.push(...change.paths);
      }
      return lines.join('\n');
    });
    void copyRecord(changes, records.join('\n\n'));
  }
  async function copyRecord(source: Date | MediaChange[], text: string) {
    const attempt = ++copyAttempt.current;
    setCopyResult(undefined);
    try {
      await navigator.clipboard.writeText(text);
      if (attempt === copyAttempt.current) setCopyResult({ source, success: true });
    } catch {
      if (attempt === copyAttempt.current) setCopyResult({ source, success: false });
    }
  }
  return (
    <details className="media-removals" open>
      <summary ref={summaryRef}>{t(optimize ? '本页压缩记录（离开后清空）' : '本页删除记录（离开后清空）')}</summary>
      <div className="row">
        <Action tone="quiet" onClick={copyAll}>{t('复制本页全部处理结果')}</Action>
        {copyResult?.source === changes &&
          <small role="status">{t(copyResult.success ? '已复制' : '请手动复制时间和路径。')}</small>}
      </div>
      {changes.map(({ paths, time, localOnly, results, quality }) => (
        <section key={time.toISOString()}>
          <div className="row">
            <strong>{operation(quality)}</strong>
            <time dateTime={time.toISOString()}>
              {time.toLocaleString(locale.value)}{' '}
              {new Intl.DateTimeFormat(locale.value, { timeZoneName: 'shortOffset' }).formatToParts(time)
                .find(part => part.type === 'timeZoneName')?.value}
            </time>
            {paths.length > 0 && <Action tone="quiet" onClick={() => void copyRecord(time, [time.toISOString(), ...paths].join('\n'))}>
              {t(optimize ? '复制压缩时间和路径' : '复制删除时间和路径')}
            </Action>}
            {copyResult?.source === time &&
              <small role="status">{t(copyResult.success ? '已复制' : '请手动复制时间和路径。')}</small>}
          </div>
          {paths.length > 0 && <p>{t(localOnly ? '找回原图时，请将时间和文件位置交给管理员。' : '请通过远端提交历史找回文件。')}</p>}
          <ul>{results
            ? [...results].map(([path, status]) => <li key={path}>{path} — {t(status)}</li>)
            : paths.map(path => <li key={path}>{path}</li>)}</ul>
        </section>
      ))}
    </details>
  );
}

type Props = { startUploading?: boolean; onStarted?(): void };
export default function MediaLibrary(props: Props) {
  useMediaState();
  const t = useTranslation();
  const [startUploading] = useState(!!props.startUploading);
  const [selectedPath, setPath] = useState('');
  const [selected, setSelected] = useState<MediaItem>();
  const [organizing, setOrganizing] = useState<MediaItem>();
  const [failed, setFailed] = useState(false);
  const [dimensions, setDimensions] = useState('');
  const [originalSize, setOriginalSize] = useState(false);
  const [changes, setChanges] = useState<MediaChange[]>([]);
  const [copied, setCopied] = useState<{ value: string; label: string }>();
  const [copyFailed, setCopyFailed] = useState(false);
  const title = useId();
  const browser = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const copiedField = useRef<HTMLInputElement>(null);
  const imageViewport = useRef<HTMLDivElement>(null);
  const request = useRef(0);
  const copyRequest = useRef(0);
  useEffect(() => {
    const viewport = imageViewport.current;
    if (!viewport || !originalSize) return;
    viewport.scrollLeft = (viewport.scrollWidth - viewport.clientWidth) / 2;
    viewport.scrollTop = (viewport.scrollHeight - viewport.clientHeight) / 2;
  }, [originalSize, dimensions]);
  useEffect(() => {
    if (startUploading) props.onStarted?.();
  }, [startUploading]);
  const [review, setReview] = useState<MediaReview>();
  const reviewHeading = useRef<HTMLElement>(null);
  const checkButton = useRef<HTMLButtonElement>(null);
  const previousReview = useRef<MediaReview | undefined>(undefined);
  useEffect(() => {
    const wasReviewing = previousReview.current;
    previousReview.current = review;
    // The status replaces the trigger. Leave focus alone if the user has
    // already moved to another control while the reference check was running.
    if (document.activeElement !== document.body && document.activeElement !== checkButton.current) return;
    if (review) reviewHeading.current?.focus();
    else if (wasReviewing) checkButton.current?.focus();
  }, [review]);
  const [checking, setChecking] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [notice, setNotice] = useState<Message>('');
  const [problem, setProblem] = useState<Message>('');

  async function inspectPhoto(item: MediaItem) {
    const { path } = item;
    const version = ++request.current;
    const owner = identityEpoch.value;
    setProblem('');
    setChecking(true);
    try {
      const { privateReferences } = await import('../media-references');
      const result = await api<MediaReview>('/media/references', 'POST', { path });
      if (version !== request.current || owner !== identityEpoch.value) return;
      if (mediaChanged(item, result)) {
        setProblem('照片已变化，请刷新媒体库后重试。');
        return;
      }
      const references = [...new Set([...result.references, ...privateReferences(path)])];
      setReview({ ...result, references });
    } catch (error) {
      if (version === request.current) setProblem(errorMessage(error));
    } finally {
      if (version === request.current) setChecking(false);
    }
  }

  async function removePhoto(target: MediaReview) {
    if (target.path !== selected?.path || removing || target.references.length) return;
    const owner = identityEpoch.value;
    setRemoving(true);
    try {
      const { privateReferences } = await import('../media-references');
      if (owner !== identityEpoch.value) return;
      const references = privateReferences(target.path);
      if (references.length) {
        setReview({ ...target, references });
        return;
      }
      const result = await api<{ refreshRequired?: boolean }>('/media/delete', 'POST', target);
      if (owner !== identityEpoch.value) return;
      setChanges(previous => [
        { paths: [target.path], time: new Date(), localOnly: target.localOnly },
        ...previous,
      ]);
      setNotice(target.localOnly ? '图片已删除。找回原图请查看「使用指南」的备份页。' :
        result.refreshRequired ? '已发送，本机内容待刷新' : '已发送删除请求，网站更新后生效');
      close();
      setPath('');
      invalidateMediaListing(new Set([target.path]));
      invalidateMediaImages();
      void loadMedia(true);
    } catch (error) {
      setReview(undefined);
      setProblem(errorMessage(error));
    } finally {
      setRemoving(false);
    }
  }
  function close() {
    setReview(undefined);
    setProblem('');
    setChecking(false);
    request.current++;
    copyRequest.current++;
    setSelected(undefined);
    if (!trigger.current?.isConnected || trigger.current.disabled) {
      queueMicrotask(() => browser.current?.focus({ preventScroll: true }));
    }
  }
  useEffect(() => {
    if (!selectedPath) return;
    const current = media.listing.items.find((item) => item.path === selectedPath);
    if (!current || current.unavailable) {
      setPath('');
      if (selected) close();
    } else if (selected) {
      setSelected(current);
      setFailed(false);
    }
  }, [media.version]);

  useEffect(() => {
    copiedField.current?.scrollIntoView({ block: 'nearest' });
  }, [copied]);

  async function copy(value: string, label: string) {
    const owner = ++copyRequest.current;
    setCopied(undefined);
    let failure = false;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      failure = true;
    }
    if (copyRequest.current !== owner) return;
    setCopyFailed(failure);
    setCopied({ value, label });
  }
  const item = selected;
  const publicPath = item?.path.startsWith('public/') ? '/' + item.path.slice(7) : '';
  return (
    <section className="media-library">
      <div className="page-heading">
        <h1>{t('媒体库')}</h1>
      </div>
      {notice && <Toast key={t(notice)} inline persistent>{t(notice)}</Toast>}
      <MediaChangeHistory changes={changes} />
      <section className="media-library-browser" ref={browser} tabIndex={-1}>
        <MediaBrowser
          startUploading={startUploading}
          mode="library"
          documentPath=""
          svgOnly={false}
          selected={selectedPath}
          onSelect={(image, _value, button) => {
            setPath(image.path);
            if (!button) return;
            trigger.current = button;
            setSelected(image);
            setDimensions('');
            setOriginalSize(false);
            setCopied(undefined);
            setCopyFailed(false);
            setFailed(false);
          }}
        />
      </section>
      {item && (
        <Modal
          className="media-details"
          labelledBy={title}
          initialFocus=".media-details-close"
          returnFocus={trigger.current}
          preventCancel={removing}
          onCancel={close}
          dismissOnBackdrop
        >
          <div className="media-details-panel">
            <header className="card-heading">
              <h2 id={title} title={item.name}>
                {item.name}
              </h2>
              <button
                type="button"
                className="icon-button media-details-close"
                disabled={removing}
                aria-label={t('关闭')}
                onClick={close}
              >
                <Icon name="close" size={20} />
              </button>
            </header>
            {failed ? (
              <ErrorNotice source="MediaLibrary" message="暂时无法预览" />
            ) : (
              <div
                ref={imageViewport}
                className={originalSize ? 'media-original-size' : undefined}
                tabIndex={originalSize ? 0 : undefined}
              >
                <MediaPreviewImage
                  item={item}
                  version={media.version}
                  onLoad={image => setDimensions(image.naturalWidth + ' × ' + image.naturalHeight)}
                  onError={() => setFailed(true)}
                />
              </div>
            )}
            <div className="media-details-meta">
              <dl>
                <dt>{t('类型与大小')}</dt>
                <dd>
                  {item.mime} ({formatBytes(item.size)})
                  {!failed && dimensions && item.mime !== 'image/svg+xml' && (
                    <div className="row">
                      <span>{dimensions} px</span>
                      <Action tone="quiet" onClick={() => setOriginalSize(!originalSize)}>
                        {t(originalSize ? '适应窗口' : '查看原尺寸')}
                      </Action>
                    </div>
                  )}
                </dd>
                <dt>{t('文件位置')}</dt>
                <dd>{item.path}</dd>
                {publicPath && (
                  <>
                    <dt>{t('站点路径')}</dt>
                    <dd>{publicPath}</dd>
                  </>
                )}
              </dl>
              <div className="row" hidden={!!review}>
                {!review && (
                  <Action disabled={checking} onClick={() => setOrganizing(item)}>
                    {t('移动或复制图片')}
                  </Action>
                )}
                {!review && <Action className="danger" ref={checkButton} aria-disabled={checking}
                  onClick={() => {
                    if (!checking) void inspectPhoto(item);
                  }}>
                  {t(checking ? '正在检查引用…' : '检查引用与删除')}
                </Action>}
                {publicPath && (
                  <Action tone="primary" className="primary" onClick={() => void copy(publicPath, '站点路径')}>
                    {t('复制站点路径')}
                  </Action>
                )}
                <Action className="secondary" onClick={() => void copy(item.path, '仓库路径')}>
                  {t('复制仓库路径')}
                </Action>
                {!publicPath && (
                  <Action className="secondary" onClick={() => void copy(item.name, '文件名')}>
                    {t('复制文件名')}
                  </Action>
                )}
              </div>
              {problem && <ErrorNotice source="MediaLibrary" message={problem} />}
              {review && review.path === item.path && <div aria-live="polite">
                {review.references.length > 0 ? (
                  <>
                    <strong ref={reviewHeading} tabIndex={-1}>{t('这张照片仍在使用，请先移除引用')}</strong>
                    <ul>{review.references.map(path => <li key={path}>{path}</li>)}</ul>
                  </>
                ) : (
                  <>
                    <strong ref={reviewHeading} tabIndex={-1}>{t('删除这张照片？')}</strong>
                    <p>{t('未发现站内引用。外部链接、其他标签页或设备的草稿可能仍在使用这张照片。')}</p>
                    <p>{t(review.localOnly ? '只删除工作区中的文件。原图会单独备份，找回方法见「使用指南」的备份页。' :
                      '将单独发送删除操作，历史版本及缓存仍可能保留副本。')}</p>
                  </>
                )}
                <div className="row">
                  <Action disabled={removing} onClick={() => setReview(undefined)}>{t('取消')}</Action>
                  {!review.references.length && <Action className="danger" disabled={removing}
                    onClick={() => void removePhoto(review)}>{t('删除照片')}</Action>}
                </div>
              </div>}
              {copied && (
                <>
                  <Toast severity={copyFailed ? 'error' : 'success'}>
                    {t(copyFailed ? '请手动复制下方的{label}' : '{label}已复制', { label: t(copied.label) })}
                  </Toast>
                  <div className="field">
                    <input
                      ref={copiedField}
                      aria-label={t(copied.label)}
                      value={copied.value}
                      readOnly
                      onFocus={(event) => event.currentTarget.select()}
                    />
                  </div>
                </>
              )}
            </div>
          </div>
        </Modal>
      )}
      {organizing && (
        <PhotoManager
          item={organizing}
          mode={isEquipmentImage(organizing.path) ? 'equipment' : 'library'}
          documentPath=""
          current={false}
          organizeOnly
          onClose={() => setOrganizing(undefined)}
          onComplete={result => {
            setOrganizing(undefined);
            if (!result) return;
            close();
            setPath(result.path);
            setNotice({ key: '已保存到 {path}', params: { path: result.path } });
          }}
        />
      )}
    </section>
  );
}
