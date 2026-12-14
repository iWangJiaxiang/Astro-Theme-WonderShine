import { ContentGroupSummary } from './ContentGroup';
import { dateParts } from '../../shared/form-fields';
import type { Json } from '../../shared/types';
import { useTranslation } from '../i18n';
import Modal from './Modal';
import { publicationDateDraft, publicationDateValue } from '../publication-date';
import { Action } from './design/Controls';
import { useEffect, useId, useState } from 'react';
import Icon from './Icon';
type Props = {
  value: Json | undefined;
  disabled?: boolean;
  onChange?(value: string): void;
};
export default function PublicationDateField(props: Props) {
  const id = useId();
  const t = useTranslation();
  const [opened, setOpened] = useState(false);
  const [pending, setPending] = useState(() => publicationDateDraft(''));
  const parts = dateParts(String(props.value || ''));
  const pendingValue = publicationDateValue(pending);
  const zone = (value?: string) => (value && /^[zZ]$/.test(value) ? 'UTC' : value || '');
  function open() {
    if (props.disabled) return;
    setPending(publicationDateDraft(String(props.value || '')));
    setOpened(true);
  }
  function close() {
    setOpened(false);
  }
  function apply() {
    if (props.disabled || !pendingValue) return;
    props.onChange?.(pendingValue);
    close();
  }
  useEffect(() => {
    if (props.disabled) close();
  }, [props.disabled]);
  return (
    <div className="thread-date-field">
      <span id={`${id}-label`}>{t('发布时间')}</span>
      <Action
        type="button"
        disabled={props.disabled}
        aria-label={t('修改发布时间')}
        aria-describedby={`${id}-value`}
        aria-haspopup="dialog"
        aria-expanded={opened}
        className={parts ? 'thread-date-trigger' : 'thread-date-trigger date-missing'}
        onClick={() => {
          open();
        }}
      >
        {parts ? (
          <span id={`${id}-value`} className="thread-date-value">
            {parts.date.replaceAll('-', '/')}
            {parts.time ? (
              <small>
                {parts.time.slice(0, 8).padEnd(8, ':00')} <span>{zone(parts.zone)}</span>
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
      </Action>
      {opened && !props.disabled && (
        <Modal
          labelledBy={`${id}-title`}
          className="publication-date-dialog"
          onCancel={close}
          dismissOnBackdrop
        >
          <form
            onSubmit={($event) => {
              $event.preventDefault();
              apply();
            }}
          >
            <div className="card-heading">
              <h2 id={`${id}-title`}>{t('发布时间')}</h2>
              <Action
                type="button"
                tone="quiet"
                className="text-button"
                onClick={() => {
                  close();
                }}
              >
                {t('取消')}
              </Action>
            </div>
            <div className="publication-date-fields">
              <label className="field field-inline">
                <span>{t('日期')}</span>
                <input
                  value={pending.date ?? ''}
                  type="date"
                  required
                  aria-label={t('发布日期')}
                  onChange={(event) => setPending({ ...pending, date: event.currentTarget.value })}
                />
              </label>
              <label className="field field-inline">
                <span>{t('时间')}</span>
                <input
                  type="time"
                  required
                  step="0.001"
                  aria-label={t('发布时间')}
                  value={pending.time.slice(0, 12)}
                  onChange={(event) => setPending({ ...pending, time: event.currentTarget.value })}
                />
              </label>
              <div className="date-shortcuts">
                <Action
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setPending(publicationDateDraft(new Date().toISOString()));
                  }}
                >
                  {t('使用当前时间')}
                </Action>
                {!!String(props.value ?? '').trim() && (
                  <Action
                    type="button"
                    tone="quiet"
                    className="text-button"
                    disabled={props.disabled}
                    onClick={() => {
                      if (!props.disabled) {
                        props.onChange?.('');
                        close();
                      }
                    }}
                  >
                    {t('移除时间')}
                  </Action>
                )}
              </div>
              <details className="publication-date-help">
                <ContentGroupSummary>
                  {t('时间与时区说明')}
                  <span>{zone(pending.zone)}</span>
                </ContentGroupSummary>
                <p>{t('修改日期时保留原时区与时间精度，修改时间时保留原时区。此设置不会自动定时发布。')}</p>
                {parts && !parts.zone ? <p>{t('旧内容未指定时区，应用后使用 UTC。')}</p> : null}
              </details>
            </div>
            <div className="selection-footer">
              <Action
                type="submit"
                disabled={props.disabled || !pendingValue}
                tone="primary"
                className="primary"
              >
                {t('应用时间')}
              </Action>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
