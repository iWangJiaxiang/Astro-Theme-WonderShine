import { RefreshHost } from '../navigation-refresh';
import type { MediaItem, MediaMode } from '../../shared/media';
import { createBusinessModal } from '../modal-layer';
import { t } from '../i18n';
import { mediaError, mediaListing, mediaLoading, mediaUploading, mediaVersion } from '../media-store';
import {
  component,
  domRef,
  Fragment,
  portal,
  type StudioComponent,
} from '../react-component';
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from '../reactivity';
import MediaBrowser from './MediaBrowser';
type Props = {
  mode: MediaMode;
  documentPath: string;
  selected: string;
  returnFocus?: HTMLElement;
  svgOnly: boolean;
};
type Events = {
  select: [item: MediaItem, value: string];
  close: [];
};
const MediaPicker: StudioComponent<Props, Events> = component<Props, Events>(
  'MediaPicker',
  (props, emit, expose) => {
    const dialog = ref<HTMLDialogElement>(),
      pending = ref<{
        item: MediaItem;
        value: string;
      }>();
    const refreshHost = ref<HTMLElement | null>(null);
    const visiblePath = ref('');
    const visibleChoice = computed(() =>
      pending.value?.item.path === visiblePath.value ? pending.value : undefined,
    );
    const canConfirm = computed(
      () => !!visibleChoice.value && !mediaLoading.value && !mediaUploading.value && !mediaError.value,
    );
    const id = useId();
    let previousFocus: HTMLElement | null = null;
    let wantsOpen = true;
    const modal = createBusinessModal(
      () => dialog.value,
      () => wantsOpen,
    );
    onMounted(() => {
      previousFocus = props.returnFocus ?? (document.activeElement as HTMLElement);
      modal.open();
    });
    function close() {
      if (mediaUploading.value) return;
      wantsOpen = false;
      modal.close();
      emit('close');
    }
    function confirm() {
      const choice = visibleChoice.value;
      if (canConfirm.value && choice) {
        emit('select', choice.item, choice.value);
        close();
      }
    }
    watch(mediaVersion, () => {
      if (
        pending.value &&
        !mediaListing.value.items.some((item) => item.path === pending.value?.item.path && !item.unavailable)
      )
        pending.value = undefined;
    });
    onBeforeUnmount(() => {
      wantsOpen = false;
      modal.dispose();
      if (previousFocus?.isConnected) previousFocus.focus();
    });
    return () =>
      portal(
        <Fragment>
          <dialog
            ref={domRef(dialog)}
            aria-labelledby={id}
            className="media-dialog"
            onCancel={($event) => {
              if ($event.target !== dialog.value) return;
              $event.preventDefault();
              close();
            }}
            onClick={($event) => {
              $event.target === dialog.value && close();
            }}
          >
            <div className="media-dialog-panel">
              <div className="card-heading">
                <h2 id={id}>{t('选择图片')}</h2>
                <nav className="picker-navigation" ref={domRef(refreshHost)} aria-label={t('图片导航')} />
                <button
                  type="button"
                  disabled={mediaUploading.value}
                  className="text-button"
                  onClick={() => {
                    close();
                  }}
                >
                  {t('取消')}
                </button>
              </div>
              <div className="media-dialog-body">
                <RefreshHost.Provider value={refreshHost.value}>
                  {
                    <MediaBrowser
                      mode={props.mode}
                      documentPath={props.documentPath}
                      selected={pending.value?.item.path || ''}
                      current={props.selected}
                      svgOnly={props.svgOnly}
                      onVisibleSelection={(path: string) => {
                        visiblePath.value = path;
                      }}
                      onSelect={(item, value) =>
                        (pending.value = {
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
                  {visibleChoice.value
                    ? t('已选：{label}', {
                        label: visibleChoice.value.item.name,
                      })
                    : props.selected
                      ? t('尚未更改；选择图片后确认')
                      : t('选中图片后确认，取消不会修改表单')}
                </small>
                <button
                  type="button"
                  disabled={!canConfirm.value}
                  className="primary"
                  onClick={() => {
                    confirm();
                  }}
                >
                  {t('使用这张图片')}
                </button>
              </div>
            </div>
          </dialog>
        </Fragment>,
      );
  },
  {
    selected: '',
    documentPath: '',
    svgOnly: false,
  },
);
export default MediaPicker;
