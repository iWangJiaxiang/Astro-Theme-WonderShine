import themeCover from '../../../../packages/theme/assets/img/default-cover.svg?url';
import themeLogo from '../../../../packages/theme/assets/img/logo.svg?url';
import themeAvatar from '../../../../packages/theme/assets/img/avatar.svg?url';
import themeWechat from '../../../../packages/theme/assets/img/wechat.svg?url';
import RepositoryImage from './RepositoryImage';
import { Action } from './design/Controls';
import { followChoiceChange } from '../choice-focus';
import { ErrorNotice } from './ErrorNotice';
import { mediaURL, storedMediaPath, type MediaMode } from '../../shared/media';
import { useTranslation } from '../i18n';
import { hasLoadedMediaListing, loadMedia, media, useMediaState } from '../media-store';
import { classes } from '../ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import Icon from './Icon';
import MediaPicker from './MediaPicker';
type Props = {
  value: string;
  name: string;
  label: string;
  hint?: string;
  mode: MediaMode;
  documentPath: string;
  disabled?: boolean;
  preview: boolean;
  allowAddress?: boolean;
  error?: string;
  action?: ReactNode;
  className?: string;
  onChange(value: string): void;
};

const themeImages: Record<string, string> = {
  'public/img/default-cover.svg': themeCover,
  'public/img/logo.svg': themeLogo,
  'public/img/avatar.svg': themeAvatar,
  'public/img/wechat.svg': themeWechat,
};

export default function ImageField(props: Props) {
  useMediaState();
  const t = useTranslation();
  const field = { id: `image-${props.name}`, name: props.name, value: props.value };
  const pickerTrigger = useRef<HTMLButtonElement>(null);
  const [opened, setOpened] = useState(false);
  const [failed, setFailed] = useState(false);
  const path = storedMediaPath(props.value, props.mode, props.documentPath);
  const source = !props.preview
    ? ''
    : path
      ? mediaURL(path, media.version)
      : props.mode !== 'equipment' && /^https?:\/\//i.test(props.value)
        ? props.value
        : '';
  const [fallback, setFallback] = useState('');
  const themeImage = path && themeImages[path];
  const src = themeImage && source === fallback ? themeImage : source;
  // Never request a backup URL for a preview. A local path can be checked
  // against the same listing as the image picker, without fetching the file.
  const localBackup = props.allowAddress && !props.error && !themeImage ? path : null;
  useEffect(() => {
    if (localBackup) void loadMedia();
  }, [localBackup]);
  const missingBackup = localBackup && hasLoadedMediaListing() && !media.loading && !media.error &&
    !media.listing.truncated && !media.listing.items.some(item => item.path === localBackup);
  const descriptionIds = [
    (props.error || missingBackup) && field.id + '-error',
    props.hint && field.id + '-hint',
  ].filter(Boolean).join(' ');
  useEffect(() => {
    setFailed(false);
    setFallback('');
  }, [source]);
  useEffect(() => {
    if (props.disabled) setOpened(false);
  }, [props.disabled]);
  return (
    <div
      data-image-field={props.name}
      className={classes('field image-field', props.className, {
        'has-preview': props.preview && !!props.value && !failed,
      })}
    >
      <label htmlFor={field.id}>{props.label}</label>
      {props.preview && props.value && !failed ? (
        <div className="image-field-preview">
          {src ? (
            <RepositoryImage
              src={src}
              alt={t('{p0}预览', {
                p0: props.label,
              })}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => {
                if (themeImage && src !== themeImage) setFallback(source);
                else setFailed(true);
              }}
            />
          ) : (
            <span
              role="img"
              aria-label={t('已保留原值，可从仓库选择图片')}
              title={t('已保留原值，可从仓库选择图片')}
              className="image-preview-fallback"
            >
              <Icon name="image" size={18} />
            </span>
          )}
        </div>
      ) : null}
      <div className="row">
        {props.allowAddress && (
          <input
            {...field}
            aria-invalid={!!props.error || undefined}
            aria-describedby={descriptionIds || undefined}
            type="text"
            inputMode="url"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="https://…"
            disabled={props.disabled}
            onChange={event => props.onChange(event.currentTarget.value)}
          />
        )}
        <Action
          type="button"
          disabled={props.disabled}
          {...(props.allowAddress ? {} : field)}
          ref={pickerTrigger}
          aria-describedby={descriptionIds || undefined}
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
          {props.action && <Icon name="upload" size={15} />}
          {t('选择或上传')}
        </Action>
        {props.action}
        {!props.preview && !props.allowAddress && props.value ? <span className="muted small">{t('已选择图片')}</span> : null}
        {props.value ? (
          <Action tone="quiet"
            type="button"
            disabled={props.disabled}
            className="text-button"
            onClick={($event) => {
              followChoiceChange(
                $event.currentTarget as HTMLButtonElement,
                () => pickerTrigger.current ?? undefined,
              );
              props.onChange('');
            }}
          >
            {t('清空')}
          </Action>
        ) : null}
      </div>
      {props.error && <small id={field.id + '-error'} className="danger" role="alert">{props.error}</small>}
      {missingBackup && (
        <small id={field.id + '-error'} role="status">
          {t('媒体库中未找到此图片。可以保留地址，请在上线前核对路径或补传文件。')}
        </small>
      )}
      {props.preview && props.value && failed && !props.error && (
        <ErrorNotice source="ImageField" message="暂时无法预览，已保留原地址" className="muted small full-width" />
      )}
      {props.hint ? <small id={field.id + '-hint'} className="muted">{props.hint}</small> : null}
      {opened ? (
        <MediaPicker
          returnFocus={pickerTrigger.current ?? undefined}
          mode={props.mode}
          documentPath={props.documentPath}
          selected={path || ''}
          svgOnly={props.name.endsWith('svg_sprite')}
          onSelect={(_item, value) => props.onChange(value)}
          onClose={() => {
            setOpened(false);
          }}
        />
      ) : null}
    </div>
  );
}
