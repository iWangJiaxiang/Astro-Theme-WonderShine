import { RefreshHost } from '../navigation-refresh';
import { mediaValue, type MediaItem, type MediaMode } from '../../shared/media';
import Modal from './Modal';
import { useTranslation } from '../i18n';
import { media, useMediaState, useNewArticleTarget } from '../media-store';
import { useId, useState, useEffect } from 'react';
import { Toast } from './Toast';
import { Action } from './design/Controls';
import PhotoManager from './PhotoManager';
import MediaBrowser from './MediaBrowser';
type Props = {
  mode: MediaMode;
  documentPath: string;
  selected: string;
  returnFocus?: HTMLElement;
  svgOnly: boolean;
  existingOnly?: boolean;
  insertIntoBody?: boolean;
  onSelect?(item: MediaItem, value: string, altText?: string): void;
  onClose?(): void;
};
export default function MediaPicker(props: Props) {
  useMediaState();
  const id = useId();
  const t = useTranslation();
  const [pending, setPending] = useState<{ item: MediaItem; value: string; altText?: string }>();
  const [refreshHost, setRefreshHost] = useState<HTMLElement | null>(null);
  const [managing, setManaging] = useState(false);
  const [notice, setNotice] = useState('');
  const [browserKey, setBrowserKey] = useState(0);
  const [visiblePath, setVisiblePath] = useState('');
  const [visibleLabel, setVisibleLabel] = useState('');
  const visibleChoice = pending?.item.path === visiblePath ? pending : undefined;
  const article = useNewArticleTarget(visibleChoice?.item.directory ?? '');
  const canConfirm = !!visibleChoice && !article?.conflict && !media.loading && !media.uploading && !media.error;
  useEffect(() => {
    if (
      pending &&
      !media.listing.items.some((item) => item.path === pending.item.path && !item.unavailable)
    )
      setPending(undefined);
  }, [media.version, pending]);
  function close() {
    if (!media.uploading) props.onClose?.();
  }
  function confirm() {
    if (canConfirm && visibleChoice) {
      props.onSelect?.(visibleChoice.item, visibleChoice.value, visibleChoice.altText);
      close();
    }
  }
  return (
    <Modal
      labelledBy={id}
      className="media-dialog"
      onCancel={close}
      dismissOnBackdrop
      returnFocus={props.returnFocus}
    >
      <div className="media-dialog-panel">
        <div className="card-heading">
          <h2 id={id}>{t(props.mode === 'equipment' ? '设备图片' :
            props.mode === 'public' ? '公共图片' :
            props.mode === 'colocated' ? '当前文稿目录' : '选择图片')}</h2>
          <nav className="picker-navigation" ref={setRefreshHost} aria-label={t('图片导航')} />
          <Action
            type="button"
            disabled={media.uploading}
            tone="quiet"
            className="text-button"
            onClick={() => {
              close();
            }}
          >
            {t('取消')}
          </Action>
        </div>
        <div className="media-dialog-body">
          {props.mode === 'equipment' && (
            <p className="muted small">{t('设备清单使用单独的图片目录。要复用横幅等公共图片，请在这里上传原文件。')}</p>
          )}
          {notice && <Toast inline>{notice}</Toast>}
          <RefreshHost.Provider value={refreshHost}>
            {
              <MediaBrowser
                key={browserKey}
                mode={props.mode}
                existingOnly={props.existingOnly}
                documentPath={props.documentPath}
                selected={pending?.item.path || ''}
                current={props.selected}
                svgOnly={props.svgOnly}
                onVisibleSelection={(path, label) => {
                  setVisiblePath(path);
                  setVisibleLabel(label);
                }}
                onSelect={(item, value) =>
                  setPending({
                    item,
                    value,
                  })
                }
              />
            }
          </RefreshHost.Provider>
        </div>
        {props.insertIntoBody && visibleChoice && !article?.conflict && (
          <label className="field media-alt-text">
            {t('图片说明（可选）')}
            <input
              type="text"
              placeholder={t('描述图片内容，留空使用文件名')}
              value={visibleChoice.altText ?? ''}
              onChange={event => setPending({ ...visibleChoice, altText: event.target.value })}
            />
          </label>
        )}
        <div className="selection-footer">
          {article?.conflict ? (
            <small className="danger media-pending" role="alert">{t(article.conflict)}</small>
          ) : (
            <small className="muted media-pending" title={visibleChoice?.item.path}>
              {visibleChoice
                ? t('已选：{label}', { label: visibleLabel })
                : props.selected
                  ? t('尚未更改；选择图片后确认')
                  : t('选中图片后确认，取消不会修改表单')}
            </small>
          )}
          {visibleChoice && !props.existingOnly && (
            <Action disabled={!canConfirm} onClick={() => setManaging(true)}>{t('管理图片')}</Action>
          )}
          <Action
            type="button"
            disabled={!canConfirm}
            tone="primary"
            className="primary"
            onClick={() => {
              confirm();
            }}
          >
            {t('使用这张图片')}
          </Action>
        </div>
      </div>
      {managing && pending && (
        <PhotoManager
          item={pending.item}
          current={pending.item.path === props.selected}
          mode={props.mode}
          documentPath={props.documentPath}
          onClose={() => setManaging(false)}
          onComplete={item => {
            setManaging(false);
            setNotice(item ? t('已保存到 {path}', { path: item.path }) : t('已删除图片'));
            const value = item && mediaValue(item, props.mode, props.documentPath);
            setPending(item && value ? { ...pending, item, value } : undefined);
            setBrowserKey(previous => previous + 1);
          }}
        />
      )}
    </Modal>
  );
}
