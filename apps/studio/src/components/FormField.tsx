import { SwitchField } from './design/Controls';
import { isAccentColor } from '../../../../packages/theme/src/lib/accent';
import { ContentGroupSummary } from './ContentGroup';
import { ErrorNotice } from './ErrorNotice';
import {
  editorDateParts,
  editorTimeZone,
  fieldChoices,
  fieldControl,
  isFriendLink,
  isLinkField,
  isPostReference,
  updateDate,
} from '../../shared/form-fields';
import { isSection } from '../../shared/library';
import { isBackupImageField, isImageField } from '../../shared/media';
import type { Json } from '../../shared/types';
import { fieldValidation, formContext } from '../form-context';
import { languageName, useTranslation } from '../i18n';
import { emojiChoices, glyphs, iconChoices, symbolChoices } from '../icons';
import { classes } from '../ui';
import { useContext, useId, useState, type ReactNode } from 'react';
import DateTimeInput from './DateTimeInput';
import { librarySearchQuery } from '../library-query';
import ImageField from './ImageField';
import SelectionField from './SelectionField';
type Props = {
  className?: string;
  value: Json | undefined;
  name: string;
  label: string;
  hint?: string;
  placeholder?: string;
  kind?: string;
  disabled?: boolean;
  required?: boolean;
  documentPath?: string;
  imageAction?: ReactNode;
  sprite?: string;

  onChange?(value: Json): void;
  onDateValidityChange?(): void;
};
export default function FormField(props: Props) {
  const t = useTranslation();
  const context = useContext(formContext);
  const backupImage = isBackupImageField(props.name);
  const label = t(backupImage ? '备用图标' : props.label);
  const hint = backupImage ? t('可填写图片链接或站内路径。启用「优先使用本地图标」时，仅在本地图标为空时使用此地址。') : t(props.hint);
  const control = fieldControl(props.name);
  const imageMode = (() => {
    if (/^equipment\.groups\.\d+\.items\.\d+\.img$/.test(props.name)) return 'equipment';
    if (props.name === 'extra.cover' && props.documentPath && !isSection({ path: props.documentPath }))
      return 'colocated';
    return 'public';
  })();
  const text = String(props.value ?? '');
  const validation = useContext(fieldValidation);
  const [edited, setEdited] = useState(false);
  const issue = validation?.errors[props.name];
  // Inserting a message on blur can move a touch target between pointer down and click.
  const error = issue && (text || edited || validation?.reveal) ? t(issue) : '';
  const errorId = error ? 'error-' + props.name : undefined;
  const choiceOptions = (() => {
    if (props.name === 'default_language') {
      const codes = new Set([text, 'zh-CN', 'zh-TW', 'en', 'ja', 'ko', 'fr', 'de', 'es']);
      return [...codes].filter(Boolean).map((value) => ({
        value,
        label: languageName(value),
      }));
    }
    return isPostReference(props.name)
      ? [
          {
            value: '',
            label: t('不指定文章'),
          },
          ...(context?.posts || []),
        ]
      : fieldChoices(props.name)?.map((option) => ({
          ...option,
          label: t(option.label),
        }));
  })();
  const parts = control === 'date' ? editorDateParts(text) : null;
  const colorValid = !text || CSS.supports('color', text);
  const colorId = useId();
  const colorErrorId = colorId + '-error';
  const colorError = !colorValid || (props.name.endsWith('_skin') && !isAccentColor(text));
  const hexColor = /^#[\da-f]{6}$/i.test(text)
    ? text
    : /^#[\da-f]{3}$/i.test(text)
      ? '#' + [...text.slice(1)].map((c) => c + c).join('')
      : '#425aef';
  const customSprite = !!props.sprite && props.sprite !== '/img/icons/sprite.svg';
  const emoji =
    [
      ...new Intl.Segmenter(undefined, {
        granularity: 'grapheme',
      }).segment(text),
    ].find((item) => /\p{Extended_Pictographic}/u.test(item.segment))?.segment || '';
  function set(value: Json) {
    if (props.disabled) return;
    if (validation) setEdited(true);
    props.onChange?.(value);
  }
  function chooseEmoji(value: string | string[]) {
    const next = String(value);
    set(emoji ? text.replace(emoji, next) : `${next}${text ? ' ' + text : ''}`);
  }
  const linkWarning = !error && isLinkField(props.name) && context?.linkWarning?.(text);
  const warningId = linkWarning ? 'warning-' + props.name : undefined;
  const optionalPagePicker = props.name.endsWith('.url') &&
    (isFriendLink(props.name.slice(0, props.name.lastIndexOf('.'))) || props.name.startsWith('extra.subscribe.channels.'));
  const sitePicker = isLinkField(props.name) && context ? (
    <SelectionField
      value={text}
      options={context.links}
      searchQuery={librarySearchQuery}
      searchPlaceholder={t('搜索标题、网址或旧址…')}
      name={`${props.name}-site-link`}
      label={t('选择站内页面')}
      disabled={props.disabled || context.loading}
      hint={t('可选择站内页面，也可直接填写外部链接。')}
      onChange={set}
    />
  ) : null;
  return props.kind === 'boolean' || typeof props.value === 'boolean' ? (
    <SwitchField
      name={props.name}
      label={label}
      hint={hint}
      checked={Boolean(props.value)}
      disabled={props.disabled}
      onChange={set}
    />
  ) : choiceOptions ? (
    <SelectionField
      value={props.value}
      name={props.name}
      label={label}
      options={choiceOptions}
      allowCustomValues={props.name !== 'post.today_recommend.post_path'}
      error={issue && t(issue)}
      createOption={
        props.name === 'default_language'
          ? async (value: string) => {
              try {
                Intl.getCanonicalLocales(value);
              } catch {
                throw new Error(t('无法识别语言，请选择已有语言或输入有效的语言标识。'));
              }
              return {
                value,
                label: languageName(value),
              };
            }
          : undefined
      }
      disabled={
        props.disabled || (isPostReference(props.name) && (context?.loading || !!context?.error))
      }
      hint={hint}
      onChange={set}
    />
  ) : control === 'date' ? (
    <div data-field={props.name} className="field field-inline date-field">
      <span>{label}</span>
      <div className="date-inputs">
        <div className="field">
          <small>{t('日期')}</small>
          <DateTimeInput
            name={props.name}
            aria-label={t('{p0}日期', { p0: label })}
            type="date"
            required={props.required}
            value={parts?.date || ''}
            onValidityChange={props.onDateValidityChange}
            disabled={props.disabled}
            onChange={(date) => set(updateDate(text, 'date', date))}
          />
        </div>
        <div className="field">
          <small>{t('时间（可选）')}</small>
          <DateTimeInput
            name={`${props.name}-time`}
            aria-label={t('{p0}时间', { p0: label })}
            type="time"
            value={parts?.time || ''}
            onValidityChange={props.onDateValidityChange}
            disabled={props.disabled || !parts?.date}
            onChange={(time) => set(updateDate(text, 'time', time))}
          />
        </div>
      </div>
      {parts?.time && (
        <small className="muted">
          {parts.zone === 'Z'
            ? t('时区：跟随系统（{p0}）', { p0: editorTimeZone(text) })
            : t('时区：{p0}', { p0: editorTimeZone(text) })}
        </small>
      )}
      {text && !parts ? (
        <ErrorNotice
          source="FormField"
          message={{
            key: '无法识别日期“{value}”，请用日期选择器修改。',
            params: {
              value: text,
            },
          }}
        />
      ) : null}
      {props.required && !text ? (
        <ErrorNotice source="FormField" message="此类内容需要填写发布时间。" className="danger small" />
      ) : null}
      {hint ? <small className="muted">{hint}</small> : null}
    </div>
  ) : control === 'color' ? (
    <div data-field={props.name} className="field field-inline">
      <label htmlFor={colorId}>{label}</label>
      <div className="color-inputs">
        <span
          aria-label={t('颜色预览：{p0}', {
            p0: text || t('未设置'),
          })}
          className="color-swatch"
          style={Object.assign(
            {},
            {
              backgroundColor: colorValid ? text : 'transparent',
            },
          )}
        />
        <input
          type="color"
          aria-label={t('选择{p0}', {
            p0: label,
          })}
          value={hexColor}
          disabled={props.disabled}
          onInput={($event) => {
            set(($event.target as HTMLInputElement).value);
          }}
        />
        <input
          id={colorId}
          aria-invalid={colorError || undefined}
          aria-describedby={colorError ? colorErrorId : undefined}
          name={props.name}
          value={text}
          disabled={props.disabled}
          placeholder="#425AEF"
          spellCheck="false"
          onInput={($event) => {
            set(($event.target as HTMLInputElement).value);
          }}
        />
      </div>
      {colorError ? (
        <small id={colorErrorId} className="danger">
          {error || (props.name.endsWith('_skin')
            ? t('主题色需要六位十六进制值，例如 #425AEF。')
            : t('颜色格式暂时无法预览。'))}
        </small>
      ) : text && !/^#[\da-f]{3}(?:[\da-f]{3})?$/i.test(text) ? (
        <small className="muted">{t('保留原颜色表达式；使用选择器后改为十六进制颜色。')}</small>
      ) : null}
      {hint ? <small className="muted">{hint}</small> : null}
    </div>
  ) : isImageField(props.name) ? (
    <ImageField
      action={props.imageAction}
      value={text}
      error={error}
      name={props.name}
      label={label}
      hint={hint}
      allowAddress={backupImage}
      preview={!backupImage && !props.name.endsWith('svg_sprite')}
      mode={imageMode}
      documentPath={props.documentPath ?? ''}
      disabled={props.disabled}
      onChange={set}
    />
  ) : control === 'icon' || control === 'symbol' ? (
    <div data-field={`${props.name}-preview`} className="field">
      {!customSprite || control === 'icon' ? (
        <SelectionField
          value={text}
          options={[
            {
              value: '',
              label: t('不显示图标'),
            },
            ...(control === 'icon' ? iconChoices : symbolChoices),
          ]}
          preview={control}
          name={props.name}
          label={label}
          disabled={props.disabled}
          onChange={set}
        />
      ) : (
        <label className="field">
          {label}
          <input
            name={props.name}
            value={text}
            disabled={props.disabled}
            onInput={($event) => {
              set(($event.target as HTMLInputElement).value);
            }}
          />
          <small className="muted">
            {t('自定义图标集：{sprite}。请输入图标标识。', {
              sprite: props.sprite || '',
            })}
          </small>
        </label>
      )}
      {control === 'icon' && text && !glyphs.has(text) ? (
        <small className="muted">{t('自定义图标值已保留，内置图标库暂无预览。')}</small>
      ) : null}
      {control === 'symbol' &&
      text &&
      !customSprite &&
      !symbolChoices.some((option) => option.value === text) ? (
        <small className="muted">{t('已有图标标识已保留，内置图标库暂无预览。')}</small>
      ) : null}
      {hint ? <small className="muted">{hint}</small> : null}
    </div>
  ) : control === 'emoji' ? (
    <div className="field">
      <label className="field field-inline">
        <span>{label}</span>
        <input
          name={props.name}
          value={text}
          disabled={props.disabled}
          onInput={($event) => {
            set(($event.target as HTMLInputElement).value);
          }}
        />
      </label>
      <div className="emoji-line">
        <span>{text || t('添加一句个人介绍')}</span>
      </div>
      <SelectionField
        value={emoji}
        options={emojiChoices}
        name={`${props.name}-emoji`}
        label={t('表情')}
        preview="emoji"
        disabled={props.disabled}
        onChange={chooseEmoji}
      />
    </div>
  ) : (
    <div
      className={classes('field form-input', props.className, props.kind === 'textarea' ? 'field-stacked' : 'field-inline')}
    >
      <label htmlFor={`field-${props.name}`}>{label}</label>
      {props.kind === 'textarea' ? (
        <textarea
          id={`field-${props.name}`}
          name={props.name}
          placeholder={props.placeholder}
          value={text}
          disabled={props.disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={errorId || warningId}
          rows={3}
          onInput={($event) => {
            set(($event.target as HTMLTextAreaElement).value);
          }}
        />
      ) : (
        <input
          id={`field-${props.name}`}
          name={props.name}
          placeholder={props.placeholder}
          type={
            props.kind === 'number' || typeof props.value === 'number'
              ? 'number'
              : props.name.endsWith('email')
                ? 'email'
                : 'text'
          }
          value={text}
          disabled={props.disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={errorId || warningId}
          step={props.kind === 'number' || typeof props.value === 'number' ? 'any' : undefined}
          onInput={($event) => {
            set(
              props.kind === 'number' || typeof props.value === 'number'
                ? Number(($event.target as HTMLInputElement).value)
                : ($event.target as HTMLInputElement).value,
            );
          }}
        />
      )}
      {error && <small className="danger" id={errorId} role="alert">{error}</small>}
      {linkWarning && <small role="status" id={warningId}>{t(linkWarning)}</small>}
      {sitePicker && optionalPagePicker ? (
        <details className="advanced-field">
          <ContentGroupSummary chevron>{t('选择站内页面')}</ContentGroupSummary>
          {sitePicker}
        </details>
      ) : sitePicker}
      {isLinkField(props.name) && context?.unresolved.length ? (
        <details className="advanced-field">
          <ContentGroupSummary>{t('部分内容需要手动填写地址')}</ContentGroupSummary>
          {context.unresolved.map((item) => (
            <p key={item}>{item}</p>
          ))}
        </details>
      ) : null}
      {hint ? <small className="muted">{hint}</small> : null}
    </div>
  );
}
