import { ContentGroupSummary } from './ContentGroup';
import { dateParts } from '../../shared/form-fields';
import type { Json } from '../../shared/types';
import { t } from '../i18n';
import { createBusinessModal } from '../modal-layer';
import { publicationDateDraft, publicationDateValue } from '../publication-date';
import { classes, component, domRef, Fragment, portal, type StudioComponent } from '../react-component';
import { computed, onBeforeUnmount, ref, useId, watch } from '../reactivity';
import Icon from './Icon';
type Props = {
  modelValue: Json | undefined;
  disabled?: boolean;
};
type Events = {
  'update:modelValue': [value: string];
};
const PublicationDateField: StudioComponent<Props, Events> = component<Props, Events>(
  'PublicationDateField',
  (props, emit, expose) => {
    const id = useId(),
      dialog = ref<HTMLDialogElement>(),
      trigger = ref<HTMLButtonElement>();
    const opened = ref(false),
      pending = ref(publicationDateDraft(''));
    const parts = computed(() => dateParts(String(props.modelValue || '')));
    const pendingValue = computed(() => publicationDateValue(pending.value));
    const zone = (value?: string) => (value && /^[zZ]$/.test(value) ? 'UTC' : value || '');
    const modal = createBusinessModal(
      () => dialog.value,
      () => opened.value && !props.disabled,
    );
    function open() {
      if (props.disabled) return;
      pending.value = publicationDateDraft(String(props.modelValue || ''));
      opened.value = true;
      modal.open();
    }
    function close() {
      modal.close();
      opened.value = false;
      trigger.value?.focus();
    }
    function apply() {
      if (props.disabled || !pendingValue.value) return;
      emit('update:modelValue', pendingValue.value);
      close();
    }
    watch(
      () => props.disabled,
      (disabled) => {
        if (disabled && opened.value) close();
      },
    );
    onBeforeUnmount(() => modal.dispose());
    return () => (
      <div className="thread-date-field">
        <span id={`${id}-label`}>{t('发布时间')}</span>
        <button
          ref={domRef(trigger)}
          type="button"
          disabled={props.disabled}
          aria-label={t('修改发布时间')}
          aria-describedby={`${id}-value`}
          aria-haspopup="dialog"
          aria-expanded={opened.value}
          className={classes('thread-date-trigger', {
            'date-missing': !parts.value,
          })}
          onClick={() => {
            open();
          }}
        >
          {parts.value ? (
            <span id={`${id}-value`} className="thread-date-value">
              {parts.value.date.replaceAll('-', '/')}
              {parts.value.time ? (
                <small>
                  {parts.value.time.slice(0, 8).padEnd(8, ':00')} <span>{zone(parts.value.zone)}</span>
                </small>
              ) : null}
            </span>
          ) : (
            <span id={`${id}-value`}>{t('提交时使用当前时间')}</span>
          )}
          <span className="thread-date-edit">
            <Icon name="pen" size={13} />
            {t('修改')}
          </span>
        </button>
        {portal(
          <Fragment>
            {opened.value ? (
              <dialog
                ref={domRef(dialog)}
                aria-labelledby={`${id}-title`}
                className="publication-date-dialog"
                onCancel={($event) => {
                  $event.preventDefault();
                  close();
                }}
                onClick={($event) => {
                  $event.target === dialog.value && close();
                }}
              >
                <form
                  onSubmit={($event) => {
                    $event.preventDefault();
                    apply();
                  }}
                >
                  <div className="card-heading">
                    <h2 id={`${id}-title`}>{t('发布时间')}</h2>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => {
                        close();
                      }}
                    >
                      {t('取消')}
                    </button>
                  </div>
                  <div className="publication-date-fields">
                    <label className="field field-inline">
                      <span>{t('日期')}</span>
                      <input
                        value={pending.value.date ?? ''}
                        type="date"
                        required
                        aria-label={t('发布日期')}
                        onInput={($event) => {
                          pending.value.date = ($event.target as HTMLInputElement).value;
                        }}
                      />
                    </label>
                    <label className="field field-inline">
                      <span>{t('时间')}</span>
                      <input
                        type="time"
                        required
                        step="0.001"
                        aria-label={t('发布时间')}
                        value={pending.value.time.slice(0, 12)}
                        onInput={($event) => {
                          pending.value.time = ($event.target as HTMLInputElement).value;
                        }}
                      />
                    </label>
                    <div className="date-shortcuts">
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => {
                          pending.value = publicationDateDraft(new Date().toISOString());
                        }}
                      >
                        {t('使用当前时间')}
                      </button>
                      {!!String(props.modelValue ?? '').trim() && (
                        <button
                          type="button"
                          className="text-button"
                          disabled={props.disabled}
                          onClick={() => {
                            if (!props.disabled) {
                              emit('update:modelValue', '');
                              close();
                            }
                          }}
                        >
                          {t('移除时间')}
                        </button>
                      )}
                    </div>
                    <details className="publication-date-help">
                      <ContentGroupSummary>
                        {t('时间与时区说明')}
                        <span>{zone(pending.value.zone)}</span>
                      </ContentGroupSummary>
                      <p>
                        {t('修改日期时保留原时区与时间精度，修改时间时保留原时区。此设置不会自动定时发布。')}
                      </p>
                      {parts.value && !parts.value.zone ? (
                        <p>{t('旧内容未指定时区，应用后使用 UTC。')}</p>
                      ) : null}
                    </details>
                  </div>
                  <div className="selection-footer">
                    <button
                      type="submit"
                      disabled={props.disabled || !pendingValue.value}
                      className="primary"
                    >
                      {t('应用时间')}
                    </button>
                  </div>
                </form>
              </dialog>
            ) : null}
          </Fragment>,
        )}
      </div>
    );
  },
  {},
);
export default PublicationDateField;
