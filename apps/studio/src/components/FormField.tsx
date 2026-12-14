import { SwitchField } from './design/Controls';
import { ContentGroupSummary } from './ContentGroup';
import { ErrorNotice } from './ErrorNotice';
import {
  dateParts,
  fieldChoices,
  fieldControl,
  isLinkField,
  isPostReference,
  updateDate,
} from '../../shared/form-fields';
import { isBackupImageField, isImageField } from '../../shared/media';
import type { Json } from '../../shared/types';
import { formContext } from '../form-context';
import { languageName, useTranslation } from '../i18n';
import { emojiChoices, glyphs, iconChoices, symbolChoices } from '../icons';
import { classes } from '../react-component';
import { useSignals } from '../reactivity';
import { useContext, useId } from 'react';
import ChoicePreview from './ChoicePreview';
import ImageField from './ImageField';
import SelectionField from './SelectionField';
type Props = {
  className?: string;
  value: Json | undefined;
  name: string;
  label: string;
  hint?: string;
  kind?: string;
  disabled?: boolean;
  required?: boolean;
  documentPath?: string;
  sprite?: string;

  onChange?(value: Json): void;
};
export default function FormField(props: Props) {
  useSignals();
  const t = useTranslation();
  const context = useContext(formContext);
  const backupImage = isBackupImageField(props.name);
  const label = t(backupImage ? '备用图标' : props.label);
  const hint = backupImage ? t('展示图片请使用「本地图标」。') : t(props.hint);
  const control = fieldControl(props.name);
  const imageMode = (() => {
    if (/^equipment\.groups\.\d+\.items\.\d+\.img$/.test(props.name)) return 'equipment';
    if (props.name === 'extra.cover' && props.documentPath && !props.documentPath.endsWith('/_index.md'))
      return 'colocated';
    return 'public';
  })();
  const text = String(props.value ?? '');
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
          ...(context?.posts.value || []),
        ]
      : fieldChoices(props.name)?.map((option) => ({
          ...option,
          label: t(option.label),
        }));
  })();
  const parts = dateParts(text);
  const colorValid = !text || CSS.supports('color', text);
  const colorId = useId();
  const colorErrorId = colorId + '-error';
  const colorError = !colorValid || (props.name.endsWith('_skin') && !/^#[\da-f]{6}$/i.test(text));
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
    if (!props.disabled) props.onChange?.(value);
  }
  function chooseEmoji(value: string | string[]) {
    const next = String(value);
    set(emoji ? text.replace(emoji, next) : `${next}${text ? ' ' + text : ''}`);
  }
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
        props.disabled || (isPostReference(props.name) && (context?.loading.value || !!context?.error.value))
      }
      hint={hint}
      onChange={set}
    />
  ) : control === 'date' ? (
    <div data-field={props.name} className="field field-inline date-field">
      <span>{label}</span>
      <div className="date-inputs">
        <label className="field">
          <small>{t('日期')}</small>
          <input
            name={props.name}
            aria-label={t('{p0}日期', {
              p0: label,
            })}
            type="date"
            required={props.required}
            value={parts?.date || ''}
            disabled={props.disabled}
            onInput={($event) => {
              set(updateDate(text, 'date', ($event.target as HTMLInputElement).value));
            }}
          />
        </label>
        <label className="field">
          <small>{t('时间（可选）')}</small>
          <input
            name={`${props.name}-time`}
            aria-label={t('{p0}时间', {
              p0: label,
            })}
            type="time"
            step="0.001"
            value={parts?.time.slice(0, 12) || ''}
            disabled={props.disabled || !parts?.date}
            onInput={($event) => {
              set(updateDate(text, 'time', ($event.target as HTMLInputElement).value));
            }}
          />
        </label>
      </div>
      {parts?.time && parts.time.length > 12 ? (
        <small className="muted">{t('时间显示到毫秒；未修改时间时保留原有完整精度。')}</small>
      ) : null}
      {parts?.time ? (
        <small className="muted">
          {parts.zone
            ? t('时区：{p0}', {
                p0: parts.zone === 'Z' ? 'UTC' : parts.zone,
              })
            : t('未指定时区，按站点原有规则处理')}
        </small>
      ) : null}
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
          {props.name.endsWith('_skin')
            ? t('主题色需要六位十六进制值，例如 #425AEF。')
            : t('颜色格式暂时无法预览。')}
        </small>
      ) : text && !/^#[\da-f]{3}(?:[\da-f]{3})?$/i.test(text) ? (
        <small className="muted">{t('保留原颜色表达式；使用选择器后改为十六进制颜色。')}</small>
      ) : null}
      {hint ? <small className="muted">{hint}</small> : null}
    </div>
  ) : isImageField(props.name) ? (
    <ImageField
      value={text}
      name={props.name}
      label={label}
      hint={hint}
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
        <ChoicePreview value={emoji} kind="emoji" />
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
          value={text}
          disabled={props.disabled}
          rows={3}
          onInput={($event) => {
            set(($event.target as HTMLTextAreaElement).value);
          }}
        />
      ) : (
        <input
          id={`field-${props.name}`}
          name={props.name}
          type={
            props.kind === 'number' || typeof props.value === 'number'
              ? 'number'
              : props.name.endsWith('email')
                ? 'email'
                : 'text'
          }
          value={text}
          disabled={props.disabled}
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
      {isLinkField(props.name) && context ? (
        <SelectionField
          value={text}
          options={context.links.value}
          name={`${props.name}-site-link`}
          label={t('选择站内页面')}
          disabled={props.disabled || context.loading.value}
          hint={t('可选择站内页面，也可直接填写外部链接。')}
          onChange={set}
        />
      ) : null}
      {isLinkField(props.name) && context?.unresolved.value.length ? (
        <details className="advanced-field">
          <ContentGroupSummary>{t('部分内容需要手动填写地址')}</ContentGroupSummary>
          {context.unresolved.value.map((item) => (
            <p key={item}>{item}</p>
          ))}
        </details>
      ) : null}
      {hint ? <small className="muted">{hint}</small> : null}
    </div>
  );
}
