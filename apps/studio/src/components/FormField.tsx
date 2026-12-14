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
import { languageName, t } from '../i18n';
import { emojiChoices, glyphs, iconChoices, symbolChoices } from '../icons';
import { classes, component, type StudioComponent } from '../react-component';
import { computed, inject, useId } from '../reactivity';
import ChoicePreview from './ChoicePreview';
import ImageField from './ImageField';
import SelectionField from './SelectionField';
type Props = {
  modelValue: Json | undefined;
  name: string;
  label: string;
  hint?: string;
  kind?: string;
  disabled?: boolean;
  required?: boolean;
  documentPath?: string;
  sprite?: string;
};
type Events = {
  'update:modelValue': [value: Json];
};
const FormField: StudioComponent<Props, Events> = component<Props, Events>(
  'FormField',
  (props, emit, expose) => {
    const context = inject(formContext, undefined);
    const backupImage = computed(() => isBackupImageField(props.name));
    const label = computed(() => t(backupImage.value ? '备用图标' : props.label));
    const hint = computed(() => (backupImage.value ? t('展示图片请使用「本地图标」。') : t(props.hint)));
    const control = computed(() => fieldControl(props.name));
    const imageMode = computed(() => {
      if (/^equipment\.groups\.\d+\.items\.\d+\.img$/.test(props.name)) return 'equipment';
      if (props.name === 'extra.cover' && props.documentPath && !props.documentPath.endsWith('/_index.md'))
        return 'colocated';
      return 'public';
    });
    const text = computed(() => String(props.modelValue ?? ''));
    const choiceOptions = computed(() => {
      if (props.name === 'default_language') {
        const codes = new Set([text.value, 'zh-CN', 'zh-TW', 'en', 'ja', 'ko', 'fr', 'de', 'es']);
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
    });
    const parts = computed(() => dateParts(text.value));
    const colorValid = computed(() => !text.value || CSS.supports('color', text.value));
    const colorId = useId();
    const colorErrorId = colorId + '-error';
    const colorError = computed(
      () => !colorValid.value || (props.name.endsWith('_skin') && !/^#[\da-f]{6}$/i.test(text.value)),
    );
    const hexColor = computed(() =>
      /^#[\da-f]{6}$/i.test(text.value)
        ? text.value
        : /^#[\da-f]{3}$/i.test(text.value)
          ? '#' + [...text.value.slice(1)].map((c) => c + c).join('')
          : '#425aef',
    );
    const customSprite = computed(() => !!props.sprite && props.sprite !== '/img/icons/sprite.svg');
    const emoji = computed(
      () =>
        [
          ...new Intl.Segmenter(undefined, {
            granularity: 'grapheme',
          }).segment(text.value),
        ].find((item) => /\p{Extended_Pictographic}/u.test(item.segment))?.segment || '',
    );
    function set(value: Json) {
      if (!props.disabled) emit('update:modelValue', value);
    }
    function chooseEmoji(value: string | string[]) {
      const next = String(value);
      set(
        emoji.value ? text.value.replace(emoji.value, next) : `${next}${text.value ? ' ' + text.value : ''}`,
      );
    }
    return () =>
      props.kind === 'boolean' || typeof props.modelValue === 'boolean' ? (
        <SwitchField
          name={props.name}
          label={label.value}
          hint={hint.value}
          checked={Boolean(props.modelValue)}
          disabled={props.disabled}
          onChange={set}
        />
      ) : choiceOptions.value ? (
        <SelectionField
          modelValue={props.modelValue}
          name={props.name}
          label={label.value}
          options={choiceOptions.value}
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
            props.disabled ||
            (isPostReference(props.name) && (context?.loading.value || !!context?.error.value))
          }
          hint={hint.value}
          onUpdateModelValue={set}
        />
      ) : control.value === 'date' ? (
        <div data-field={props.name} className="field field-inline date-field">
          <span>{label.value}</span>
          <div className="date-inputs">
            <label className="field">
              <small>{t('日期')}</small>
              <input
                name={props.name}
                aria-label={t('{p0}日期', {
                  p0: label.value,
                })}
                type="date"
                required={props.required}
                value={parts.value?.date || ''}
                disabled={props.disabled}
                onInput={($event) => {
                  set(updateDate(text.value, 'date', ($event.target as HTMLInputElement).value));
                }}
              />
            </label>
            <label className="field">
              <small>{t('时间（可选）')}</small>
              <input
                name={`${props.name}-time`}
                aria-label={t('{p0}时间', {
                  p0: label.value,
                })}
                type="time"
                step="0.001"
                value={parts.value?.time.slice(0, 12) || ''}
                disabled={props.disabled || !parts.value?.date}
                onInput={($event) => {
                  set(updateDate(text.value, 'time', ($event.target as HTMLInputElement).value));
                }}
              />
            </label>
          </div>
          {parts.value?.time && parts.value.time.length > 12 ? (
            <small className="muted">{t('时间显示到毫秒；未修改时间时保留原有完整精度。')}</small>
          ) : null}
          {parts.value?.time ? (
            <small className="muted">
              {parts.value.zone
                ? t('时区：{p0}', {
                    p0: parts.value.zone === 'Z' ? 'UTC' : parts.value.zone,
                  })
                : t('未指定时区，按站点原有规则处理')}
            </small>
          ) : null}
          {text.value && !parts.value ? (
            <ErrorNotice
              source="FormField"
              message={{
                key: '无法识别日期“{value}”，请用日期选择器修改。',
                params: {
                  value: text.value,
                },
              }}
            />
          ) : null}
          {props.required && !text.value ? (
            <ErrorNotice source="FormField" message="此类内容需要填写发布时间。" className="danger small" />
          ) : null}
          {hint.value ? <small className="muted">{hint.value}</small> : null}
        </div>
      ) : control.value === 'color' ? (
        <div data-field={props.name} className="field field-inline">
          <label htmlFor={colorId}>{label.value}</label>
          <div className="color-inputs">
            <span
              aria-label={t('颜色预览：{p0}', {
                p0: text.value || t('未设置'),
              })}
              className="color-swatch"
              style={Object.assign(
                {},
                {
                  backgroundColor: colorValid.value ? text.value : 'transparent',
                },
              )}
            />
            <input
              type="color"
              aria-label={t('选择{p0}', {
                p0: label.value,
              })}
              value={hexColor.value}
              disabled={props.disabled}
              onInput={($event) => {
                set(($event.target as HTMLInputElement).value);
              }}
            />
            <input
              id={colorId}
              aria-invalid={colorError.value || undefined}
              aria-describedby={colorError.value ? colorErrorId : undefined}
              name={props.name}
              value={text.value}
              disabled={props.disabled}
              placeholder="#425AEF"
              spellCheck="false"
              onInput={($event) => {
                set(($event.target as HTMLInputElement).value);
              }}
            />
          </div>
          {colorError.value ? (
            <small id={colorErrorId} className="danger">
              {props.name.endsWith('_skin')
                ? t('主题色需要六位十六进制值，例如 #425AEF。')
                : t('颜色格式暂时无法预览。')}
            </small>
          ) : text.value && !/^#[\da-f]{3}(?:[\da-f]{3})?$/i.test(text.value) ? (
            <small className="muted">{t('保留原颜色表达式；使用选择器后改为十六进制颜色。')}</small>
          ) : null}
          {hint.value ? <small className="muted">{hint.value}</small> : null}
        </div>
      ) : isImageField(props.name) ? (
        <ImageField
          modelValue={text.value}
          name={props.name}
          label={label.value}
          hint={hint.value}
          preview={!backupImage.value && !props.name.endsWith('svg_sprite')}
          mode={imageMode.value}
          documentPath={props.documentPath ?? ''}
          disabled={props.disabled}
          onUpdateModelValue={set}
        />
      ) : control.value === 'icon' || control.value === 'symbol' ? (
        <div data-field={`${props.name}-preview`} className="field">
          {!customSprite.value || control.value === 'icon' ? (
            <SelectionField
              modelValue={text.value}
              options={[
                {
                  value: '',
                  label: t('不显示图标'),
                },
                ...(control.value === 'icon' ? iconChoices : symbolChoices),
              ]}
              preview={control.value}
              name={props.name}
              label={label.value}
              disabled={props.disabled}
              onUpdateModelValue={set}
            />
          ) : (
            <label className="field">
              {label.value}
              <input
                name={props.name}
                value={text.value}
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
          {control.value === 'icon' && text.value && !glyphs.has(text.value) ? (
            <small className="muted">{t('自定义图标值已保留，内置图标库暂无预览。')}</small>
          ) : null}
          {control.value === 'symbol' &&
          text.value &&
          !customSprite.value &&
          !symbolChoices.some((option) => option.value === text.value) ? (
            <small className="muted">{t('已有图标标识已保留，内置图标库暂无预览。')}</small>
          ) : null}
          {hint.value ? <small className="muted">{hint.value}</small> : null}
        </div>
      ) : control.value === 'emoji' ? (
        <div className="field">
          <label className="field field-inline">
            <span>{label.value}</span>
            <input
              name={props.name}
              value={text.value}
              disabled={props.disabled}
              onInput={($event) => {
                set(($event.target as HTMLInputElement).value);
              }}
            />
          </label>
          <div className="emoji-line">
            <ChoicePreview value={emoji.value} kind="emoji" />
            <span>{text.value || t('添加一句个人介绍')}</span>
          </div>
          <SelectionField
            modelValue={emoji.value}
            options={emojiChoices}
            name={`${props.name}-emoji`}
            label={t('表情')}
            preview="emoji"
            disabled={props.disabled}
            onUpdateModelValue={chooseEmoji}
          />
        </div>
      ) : (
        <div
          className={classes(
            'field form-input',
            props.kind === 'textarea' ? 'field-stacked' : 'field-inline',
          )}
        >
          <label htmlFor={`field-${props.name}`}>{label.value}</label>
          {props.kind === 'textarea' ? (
            <textarea
              id={`field-${props.name}`}
              name={props.name}
              value={text.value}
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
                props.kind === 'number' || typeof props.modelValue === 'number'
                  ? 'number'
                  : props.name.endsWith('email')
                    ? 'email'
                    : 'text'
              }
              value={text.value}
              disabled={props.disabled}
              step={props.kind === 'number' || typeof props.modelValue === 'number' ? 'any' : undefined}
              onInput={($event) => {
                set(
                  props.kind === 'number' || typeof props.modelValue === 'number'
                    ? Number(($event.target as HTMLInputElement).value)
                    : ($event.target as HTMLInputElement).value,
                );
              }}
            />
          )}
          {isLinkField(props.name) && context ? (
            <SelectionField
              modelValue={text.value}
              options={context.links.value}
              name={`${props.name}-site-link`}
              label={t('选择站内页面')}
              disabled={props.disabled || context.loading.value}
              hint={t('可选择站内页面，也可直接填写外部链接。')}
              onUpdateModelValue={set}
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
          {hint.value ? <small className="muted">{hint.value}</small> : null}
        </div>
      );
  },
  {},
);
export default FormField;
