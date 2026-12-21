import { Action } from './design/Controls';
import { ContentGroupSummary, ContentGroupToggle } from './ContentGroup';
import {
  fieldChoices,
  fieldControl,
  isLinkField,
  isPostReference,
  localDate,
  newItem,
} from '../../shared/form-fields';
import { isBackupImageField, isImageField } from '../../shared/media';
import { fieldLabels } from '../../shared/settings';
import type { Json } from '../../shared/types';
import { useTranslation } from '../i18n';
import { classes } from '../ui';
import { useState, useId } from 'react';
import Icon from './Icon';
import FormField from './FormField';
type Props = {
  value: Json;
  name: string;
  label?: string;
  depth?: number;
  sprite?: string;
  className?: string;
  onChange(value: Json): void;
};

export default function ValueEditor(props: Props) {
  const t = useTranslation();
  const [newKey, setNewKey] = useState('');
  const [expanded, setExpanded] = useState(new Set<number>());
  const id = useId();
  function toggle(index: number) {
    const next = new Set(expanded);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    setExpanded(next);
  }
  function itemTitle(item: Json, index: number): string {
    if (typeof item === 'string' && item) return item;
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      for (const key of [
        'name',
        'display_name',
        'title',
        'tittle',
        'label',
        'text',
        'content',
        'authorInfoTitle',
        'occupation',
        'widget',
        'id',
        'url',
      ]) {
        if (typeof item[key] === 'string' && item[key] && !isImageField(`${props.name}.${index}.${key}`)) {
          const choice = fieldChoices(`${props.name}.${index}.${key}`)?.find(
            (option) => option.value === item[key],
          );
          return choice ? t(choice.label) : (item[key] as string);
        }
      }
    }
    return `${label} ${index + 1}`;
  }
  function itemDescription(item: Json): string {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return '';
    return Object.entries(item)
      .filter(([, value]) => Array.isArray(value))
      .map(([key, value]) => `${t(fieldLabels[key] || key)} (${(value as Json[]).length})`)
      .join(' / ');
  }
  const label = t(props.label || fieldLabels[props.name.split('.').at(-1)!] || props.name.split('.').at(-1));
  const depth = props.depth || 0;
  const object =
    props.value && !Array.isArray(props.value) && typeof props.value === 'object' ? props.value : {};
  // Offer both icon fields without writing an empty local_logo into untouched entries.
  const visibleFields = isBackupImageField(`${props.name}.logo`)
    ? { ...object, local_logo: object.local_logo ?? '', logo: object.logo ?? '' }
    : object;

  function compactObject(value: Json, path: string): boolean {
    if (!value || Array.isArray(value) || typeof value !== 'object') return false;
    const entries = Object.entries(value);
    return (
      entries.length > 0 &&
      entries.length <= 4 &&
      entries.every(([key, item]) => {
        const field = `${path}.${key}`;
        return (
          (item === null || typeof item !== 'object') &&
          fieldControl(field) === 'text' &&
          !fieldChoices(field) &&
          !isImageField(field) &&
          !isLinkField(field) &&
          !isPostReference(field) &&
          !(typeof item === 'string' && (item.includes('\n') || item.length > 160))
        );
      })
    );
  }
  function compactItem(value: Json, index: number): boolean {
    const path = `${props.name}.${index}`;
    return value !== null && typeof value === 'object'
      ? compactObject(value, path)
      : !isImageField(path) && fieldControl(path) !== 'emoji';
  }
  function changeItem(index: number, value?: Json) {
    const items = [...(props.value as Json[])];
    if (value === undefined) {
      items.splice(index, 1);
      setExpanded(new Set([...expanded].filter((i) => i !== index).map((i) => (i > index ? i - 1 : i))));
    } else items[index] = value;
    props.onChange(items);
  }
  function move(index: number, direction: number) {
    const items = [...(props.value as Json[])];
    [items[index], items[index + direction]] = [items[index + direction], items[index]];
    setExpanded(
      new Set([...expanded].map((i) => (i === index ? i + direction : i === index + direction ? index : i))),
    );
    props.onChange(items);
  }
  function addItem() {
    setExpanded(new Set([...expanded, (props.value as Json[]).length]));
    props.onChange([
      ...(props.value as Json[]),
      newItem(props.name, localDate(), (props.value as Json[])[0]),
    ]);
  }
  function addKey() {
    const key = newKey.trim();
    if (!/^[A-Za-z_][\w-]*$/.test(key) || ['__proto__', 'constructor', 'prototype'].includes(key)) return;
    if (Object.hasOwn(object, key)) return;
    props.onChange({
      ...object,
      [key]: '',
    });
    setNewKey('');
  }
  return Array.isArray(props.value) ? (
    <div
      data-structured={props.name}
      className={classes('structured', props.className, {
        nested: depth > 0,
      })}
    >
      <div className="structured-heading">
        <span>{label}</span>
        <span className="count">{props.value.length}</span>
      </div>
      {!props.value.length ? <p className="muted small">{t('暂未添加内容')}</p> : null}
      {props.value.map((item, index) => {
        const compact = compactItem(item, index);
        const open = expanded.has(index);
        const title = itemTitle(item, index);
        const summary = open ? '' : itemDescription(item);
        return (
          <div
            key={index}
            className={classes('structured-item', {
              'compact-item': compact,
              'collapsible-item': !compact,
            })}
          >
            {!compact ? (
              <ContentGroupToggle
                className="structured-toggle"
                expanded={open}
                aria-label={t(open ? '收起{title}' : '展开{title}', {
                  title,
                })}
                aria-controls={`${id}-${index}`}
                onClick={() => toggle(index)}
              >
                <span className="structured-summary">
                  <Icon name="chevron-right" size={16} />
                  <strong>{title}</strong>
                  {summary && <small>{summary}</small>}
                </span>
              </ContentGroupToggle>
            ) : null}
            <div className="item-actions">
              <button
                type="button"
                disabled={index === 0}
                aria-label={t('上移{p0}第{p1}项', {
                  p0: label,
                  p1: index + 1,
                })}
                className="icon-button"
                onClick={() => {
                  move(index, -1);
                }}
              >
                <Icon name="moveUp" size={16} />
              </button>
              <button
                type="button"
                disabled={index === (props.value as Json[]).length - 1}
                aria-label={t('下移{p0}第{p1}项', {
                  p0: label,
                  p1: index + 1,
                })}
                className="icon-button"
                onClick={() => {
                  move(index, 1);
                }}
              >
                <Icon name="moveDown" size={16} />
              </button>
              <Action
                tone="quiet"
                type="button"
                aria-label={t('删除{p0}第{p1}项', {
                  p0: label,
                  p1: index + 1,
                })}
                className="text-button danger"
                onClick={() => {
                  changeItem(index);
                }}
              >
                <Icon name="trash" size={16} />
                <span>{t('移除')}</span>
              </Action>
            </div>
            <div id={`${id}-${index}`} className="structured-body" hidden={!compact && !open}>
              <ValueEditor
                value={item}
                name={`${props.name}.${index}`}
                label={`${label} ${index + 1}`}
                depth={depth + 1}
                sprite={props.sprite}
                onChange={($event) => {
                  changeItem(index, $event);
                }}
              />
            </div>
          </div>
        );
      })}
      <button
        type="button"
        className="add-button"
        onClick={() => {
          addItem();
        }}
      >
        {t('＋ 添加{label}', {
          label: label,
        })}
      </button>
    </div>
  ) : props.value !== null && typeof props.value === 'object' ? (
    <div
      className={classes('object-fields', props.className, {
        'compact-object': compactObject(visibleFields, props.name),
      })}
    >
      {Object.entries(visibleFields).map(([key, value]) => (
        <ValueEditor
          key={key}
          value={value}
          name={`${props.name}.${key}`}
          label={fieldLabels[key] || key}
          depth={depth + 1}
          sprite={
            typeof object.svg_sprite === 'string' && object.svg_sprite ? object.svg_sprite : props.sprite
          }
          className={classes({
            'value-number': typeof value === 'number',
          })}
          onChange={($event) => {
            props.onChange({
              ...object,
              [key]: $event,
            });
          }}
        />
      ))}
      <details className="advanced-field">
        <ContentGroupSummary>
          {t('添加扩展字段')}
          <span className="extension-target" id={`${id}-target`}>
            {label}
          </span>
        </ContentGroupSummary>
        <div className="row">
          <input
            value={newKey ?? ''}
            aria-label={t('扩展字段名称')}
            aria-describedby={`${id}-target`}
            placeholder={t('字段名称')}
            onInput={($event) => {
              setNewKey($event.currentTarget.value);
            }}
          />
          <Action
            type="button"
            className="secondary"
            onClick={() => {
              addKey();
            }}
          >
            {t('添加')}
          </Action>
        </div>
      </details>
    </div>
  ) : (
    <FormField
      className={props.className}
      value={props.value}
      name={props.name}
      label={String(label)}
      sprite={props.sprite}
      onChange={($event) => {
        props.onChange($event);
      }}
    />
  );
}
