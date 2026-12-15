import { Toast } from './Toast';
import { ErrorNotice } from './ErrorNotice';
import { formatBytes, type MediaItem } from '../../shared/media';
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
  const [copied, setCopied] = useState('');
  const [copyFailed, setCopyFailed] = useState(false);
  const title = useId();
  const browser = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const copiedField = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  useEffect(() => {
    if (startUploading) props.onStarted?.();
  }, [startUploading]);
  function close() {
    request.current++;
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

  async function copy(value: string) {
    const owner = ++request.current;
    setCopied('');
    let failure = false;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      failure = true;
    }
    if (request.current !== owner) return;
    setCopyFailed(failure);
    setCopied(value);
  }
  const item = selected;
  const publicPath = item?.path.startsWith('public/') ? '/' + item.path.slice(7) : '';
  return (
    <section className="media-library">
      <div className="page-heading">
        <h1>{t('媒体库')}</h1>
      </div>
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
            setCopied('');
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
              <div className="row">
                {publicPath && (
                  <Action tone="primary" className="primary" onClick={() => void copy(publicPath)}>
                    {t('复制站点路径')}
                  </Action>
                )}
                <Action className="secondary" onClick={() => void copy(item.path)}>
                  {t('复制仓库路径')}
                </Action>
                {!publicPath && (
                  <Action className="secondary" onClick={() => void copy(item.name)}>
                    {t('复制文件名')}
                  </Action>
                )}
              </div>
              {copied && (
                <>
                  <Toast severity={copyFailed ? 'error' : 'success'}>
                    {t(copyFailed ? '可选中下方路径手动复制' : '路径已复制')}
                  </Toast>
                  <div className="field">
                    <input
                      ref={copiedField}
                      aria-label={t('已复制的图片路径')}
                      value={copied}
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
