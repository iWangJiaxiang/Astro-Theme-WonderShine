import { followChoiceChange } from '../choice-focus';
import { ErrorNotice } from './ErrorNotice';
import { mediaURL, storedMediaPath, type MediaMode } from '../../shared/media';
import { useTranslation } from '../i18n';
import { mediaVersion } from '../media-store';
import { classes } from '../react-component';
import { useEffect, useRef, useState } from 'react';
import { useSignals } from '../reactivity';
import Icon from './Icon';
import MediaPicker from './MediaPicker';
type Props = {
  modelValue: string;
  name: string;
  label: string;
  hint?: string;
  mode: MediaMode;
  documentPath: string;
  disabled?: boolean;
  preview: boolean;
  className?: string;
  onUpdateModelValue(value: string): void;
};

export default function ImageField(props: Props) {
  useSignals();
  const t = useTranslation();
  const pickerTrigger = useRef<HTMLButtonElement>(null);
  const [opened, setOpened] = useState(false);
  const [failed, setFailed] = useState(false);
  const path = storedMediaPath(props.modelValue, props.mode, props.documentPath);
  const src = !props.preview
    ? ''
    : path
      ? mediaURL(path, mediaVersion.value)
      : props.mode !== 'equipment' && /^https?:\/\//i.test(props.modelValue)
        ? props.modelValue
        : '';
  useEffect(() => {
    setFailed(false);
  }, [src]);
  useEffect(() => {
    if (props.disabled) setOpened(false);
  }, [props.disabled]);
  return (
    <div
      data-image-field={props.name}
      className={classes('field image-field', props.className, {
        'has-preview': props.preview && !!props.modelValue,
      })}
    >
      <label htmlFor={`image-${props.name}`}>{props.label}</label>
      {props.preview && props.modelValue ? (
        <div className="image-field-preview">
          {src && !failed ? (
            <img
              src={src}
              alt={t('{p0}预览', {
                p0: props.label,
              })}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => {
                setFailed(true);
              }}
            />
          ) : failed ? (
            <ErrorNotice source="ImageField" message="暂时无法预览，已保留原地址" className="muted small" />
          ) : (
            <span
              role="img"
              aria-label={src ? t('暂时无法预览，已保留原地址') : t('已保留原值，可从仓库选择图片')}
              title={src ? t('暂时无法预览，已保留原地址') : t('已保留原值，可从仓库选择图片')}
              className="image-preview-fallback"
            >
              <Icon name="image" size={18} />
            </span>
          )}
        </div>
      ) : null}
      <div className="row">
        <button
          type="button"
          disabled={props.disabled}
          id={`image-${props.name}`}
          name={props.name}
          value={props.modelValue}
          ref={pickerTrigger}
          aria-haspopup="dialog"
          aria-expanded={opened}
          aria-label={t('选择或上传{p0}', {
            p0: props.label,
          })}
          className="secondary"
          onClick={() => {
            setOpened(true);
          }}
        >
          {t('选择或上传')}
        </button>
        {!props.preview && props.modelValue ? <span className="muted small">{t('已选择图片')}</span> : null}
        {props.modelValue ? (
          <button
            type="button"
            disabled={props.disabled}
            className="text-button"
            onClick={($event) => {
              followChoiceChange(
                $event.currentTarget as HTMLButtonElement,
                () => pickerTrigger.current ?? undefined,
              );
              props.onUpdateModelValue('');
            }}
          >
            {t('清空')}
          </button>
        ) : null}
      </div>
      {props.hint ? <small className="muted">{props.hint}</small> : null}
      {opened ? (
        <MediaPicker
          returnFocus={pickerTrigger.current ?? undefined}
          mode={props.mode}
          documentPath={props.documentPath}
          selected={path || ''}
          svgOnly={props.name.endsWith('svg_sprite')}
          onSelect={(_item, value) => props.onUpdateModelValue(value)}
          onClose={() => {
            setOpened(false);
          }}
        />
      ) : null}
    </div>
  );
}
