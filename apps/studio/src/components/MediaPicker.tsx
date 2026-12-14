import { RefreshHost } from '../navigation-refresh';
import type { MediaItem, MediaMode } from '../../shared/media';
import Modal from './Modal';
import { useTranslation } from '../i18n';
import { mediaError, mediaListing, mediaLoading, mediaUploading, mediaVersion } from '../media-store';
import { useId, useState, useEffect } from 'react';
import { useSignals } from '../reactivity';
import { Action } from './design/Controls';
import MediaBrowser from './MediaBrowser';
type Props = {
  mode: MediaMode;
  documentPath: string;
  selected: string;
  returnFocus?: HTMLElement;
  svgOnly: boolean;
  onSelect?(item: MediaItem, value: string): void;
  onClose?(): void;
};
export default function MediaPicker(props: Props) {
  useSignals();
  const id = useId();
  const t = useTranslation();
  const [pending, setPending] = useState<{ item: MediaItem; value: string }>();
  const [refreshHost, setRefreshHost] = useState<HTMLElement | null>(null);
  const [visiblePath, setVisiblePath] = useState('');
  const visibleChoice = pending?.item.path === visiblePath ? pending : undefined;
  const canConfirm = !!visibleChoice && !mediaLoading.value && !mediaUploading.value && !mediaError.value;
  useEffect(() => {
    if (
      pending &&
      !mediaListing.value.items.some((item) => item.path === pending.item.path && !item.unavailable)
    )
      setPending(undefined);
  }, [mediaVersion.value, pending]);
  function close() {
    if (!mediaUploading.value) props.onClose?.();
  }
  function confirm() {
    if (canConfirm && visibleChoice) {
      props.onSelect?.(visibleChoice.item, visibleChoice.value);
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
          <h2 id={id}>{t('选择图片')}</h2>
          <nav className="picker-navigation" ref={setRefreshHost} aria-label={t('图片导航')} />
          <Action
            type="button"
            disabled={mediaUploading.value}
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
          <RefreshHost.Provider value={refreshHost}>
            {
              <MediaBrowser
                mode={props.mode}
                documentPath={props.documentPath}
                selected={pending?.item.path || ''}
                current={props.selected}
                svgOnly={props.svgOnly}
                onVisibleSelection={(path: string) => {
                  setVisiblePath(path);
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
        <div className="selection-footer">
          <small className="muted media-pending">
            {visibleChoice
              ? t('已选：{label}', {
                  label: visibleChoice.item.name,
                })
              : props.selected
                ? t('尚未更改；选择图片后确认')
                : t('选中图片后确认，取消不会修改表单')}
          </small>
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
    </Modal>
  );
}
