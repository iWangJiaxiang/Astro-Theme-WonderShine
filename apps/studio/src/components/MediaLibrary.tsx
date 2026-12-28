import { api, errorMessage, identityEpoch } from '../api';
import type { MediaReview } from '../../shared/publication';
import type { Message } from '../i18n';
import { invalidateMediaImages, invalidateMediaListing, loadMedia } from '../media-store';
import { Toast } from './Toast';
import { ErrorNotice } from './ErrorNotice';
import { formatBytes, mediaChanged, type MediaItem } from '../../shared/media';
import { useTranslation } from '../i18n';
import { media, useMediaState } from '../media-store';
import { useState, useId, useEffect, useRef } from 'react';
import Modal from './Modal';
import { Action } from './design/Controls';
import Icon from './Icon';
import MediaBrowser from './MediaBrowser';
import MediaPreviewImage from './MediaPreviewImage';

type Props = { startUploading?: boolean; onStarted?(): void };
export default function MediaLibrary(props: Props) {
  useMediaState();
  const t = useTranslation();
  const [startUploading] = useState(!!props.startUploading);
  const [selectedPath, setPath] = useState('');
  const [selected, setSelected] = useState<MediaItem>();
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState<{ value: string; label: string }>();
  const [copyFailed, setCopyFailed] = useState(false);
  const title = useId();
  const browser = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const copiedField = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  const copyRequest = useRef(0);
  useEffect(() => {
    if (startUploading) props.onStarted?.();
  }, [startUploading]);
  const [review, setReview] = useState<MediaReview>();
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
      setNotice(target.localOnly ? '图片已从工作区删除，已保留备份' :
        result.refreshRequired ? '已发送，本机内容待刷新' : '已发送删除请求，网站更新后生效');
      close();
      setPath('');
      invalidateMediaListing();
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
      {notice && <Toast inline>{t(notice)}</Toast>}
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
              <MediaPreviewImage
                item={item}
                version={media.version}
                onError={() => {
                  setFailed(true);
                }}
              />
            )}
            <div className="media-details-meta">
              <dl>
                <dt>{t('类型与大小')}</dt>
                <dd>
                  {item.mime} ({formatBytes(item.size)})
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
                {!review && <Action className="danger" disabled={checking}
                  onClick={() => void inspectPhoto(item)}>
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
                    <strong>{t('这张照片仍在使用，请先移除引用')}</strong>
                    <ul>{review.references.map(path => <li key={path}>{path}</li>)}</ul>
                  </>
                ) : (
                  <>
                    <strong>{t('删除这张照片？')}</strong>
                    <p>{t('未发现站内引用。外部链接及其他设备的草稿可能仍在使用这张照片。')}</p>
                    <p>{t(review.localOnly ? '只删除工作区中的文件，保留备份。' :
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
    </section>
  );
}
