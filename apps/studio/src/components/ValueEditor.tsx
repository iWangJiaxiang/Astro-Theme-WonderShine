import { Action, SwitchField } from './design/Controls';
import { ContentGroupSummary, ContentGroupToggle } from './ContentGroup';
import {
  fieldChoices,
  fieldControl,
  isFriendGroup,
  isFriendLink,
  isLinkField,
  isPostReference,
  localDate,
  newItem,
} from '../../shared/form-fields';
import { isImageField } from '../../shared/media';
import { fieldLabels } from '../../shared/settings';
import { channelError, subscriptionChannelsPath } from '../../shared/page-settings';
import type { Json } from '../../shared/types';
import { useTranslation } from '../i18n';
import { classes } from '../ui';
import { followChoiceChange } from '../choice-focus';
import { useState, useId, useContext, useLayoutEffect } from 'react';
import { fieldValidation } from '../form-context';
import { siteHostname } from '../../../../packages/theme/src/lib/promotion';
import Icon from './Icon';
import Modal from './Modal';
import { useStudioPrompt } from './design/Prompt';
import SelectionField from './SelectionField';
import FormField from './FormField';
import ChoicePreview from './ChoicePreview';
import { absoluteChannelUrl, channelIcon, feedName, isSubscriptionFeed } from '../../../../packages/theme/src/lib/subscription-channels';
import SubscriptionFields, { type SubscriptionOptions } from './SubscriptionFields';

type Props = {
  value: Json;
  name: string;
  label?: string;
  depth?: number;
  sprite?: string;
  className?: string;
  childListKey?: string;
  allowExtraFields?: boolean;
  subscription?: SubscriptionOptions;
  onChange(value: Json): void;
};

export default function ValueEditor(props: Props) {
  const t = useTranslation();
  const [newKey, setNewKey] = useState('');
  const [expanded, setExpanded] = useState(new Set<number>());
  const id = useId();
  const reveal = useContext(fieldValidation)?.reveal;
  const isList = Array.isArray(props.value);
  useLayoutEffect(() => {
    if (!isList || !reveal?.name.startsWith(props.name + '.')) return;
    const index = Number(reveal.name.slice(props.name.length + 1).split('.')[0]);
    if (Number.isInteger(index)) setExpanded(previous => new Set([...previous, index]));
  }, [isList, props.name, reveal]);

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
  // Defaults are only for display. Keep optional keys absent until a field is edited.
  const friend = isFriendLink(props.name);
  const visibleFields: Entry = friend
    ? { display_name: '', url: '', description: '', local_logo: '', logo: '', ...object }
    : { ...object };
  if (friend || isFriendGroup(props.name)) {
    visibleFields.display_name = object.display_name ?? object.name ?? '';
    delete visibleFields.name;
  }
  if (props.childListKey === 'menus' && !Object.hasOwn(object, 'url')) {
    visibleFields.href = object.href ?? '';
  }
  if (props.childListKey) delete visibleFields[props.childListKey];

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
    if (key === props.childListKey || Object.hasOwn(object, key)) return;
    props.onChange({
      ...object,
      [key]: '',
    });
    setNewKey('');
  }
  const list = entryLists[props.name];
  if (list && Array.isArray(props.value) && props.value.every(isRecord)) {
    const supported = props.value.every((group) => {
      if (!list.key) return true;
      const children = group[list.key];
      return children === undefined || (Array.isArray(children) && children.every(isRecord));
    });
    if (supported) return <EntryList {...props} label={label} groups={props.value} list={list} />;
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
                allowExtraFields={props.allowExtraFields}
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
          allowExtraFields={props.allowExtraFields}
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
      {props.allowExtraFields !== false && <details className="advanced-field">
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
      </details>}
    </div>
  ) : (
    <FormField
      className={props.className}
      value={props.value}
      name={props.name}
      label={String(label)}
      normalizeText={/^shortlinks\.sites\.\d+\.domain$/.test(props.name)
        ? value => siteHostname(value).domain ?? value.trim()
        : undefined}
      sprite={props.sprite}
      onChange={($event) => {
        props.onChange($event);
      }}
    />
  );
}

type Entry = Record<string, Json>;
type ListSpec = { key?: string; add: string; edit: string };

const submenu = { key: 'menus', add: '添加子菜单', edit: '编辑子菜单' };
const entryLists: Record<string, ListSpec> = {
  [subscriptionChannelsPath]: { add: '添加渠道', edit: '编辑渠道' },
  groups: { key: 'links', add: '添加友链', edit: '编辑友链' },
  'friend.groups': { key: 'items', add: '添加友链', edit: '编辑友链' },
  'equipment.groups': { key: 'items', add: '添加设备', edit: '编辑设备' },
  'menu.nav_menu': submenu,
  'menu.nav_left_menu': submenu,
  'menu.footer_menu': submenu,
};

function isRecord(value: Json): value is Entry {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function entryTitle(entry: Entry) {
  return String(entry.display_name || entry.name || entry.url || entry.href || '');
}

type ListDraft = {
  parent?: number;
  index: number;
  position: number;
  value: Entry;
};

function EntryList({
  groups: savedGroups,
  list,
  name,
  label,
  sprite,
  subscription,
  onChange,
}: Props & { groups: Entry[]; list: ListSpec }) {
  const t = useTranslation();
  const { prompt, showPrompt } = useStudioPrompt();
  const [draft, setDraft] = useState<ListDraft | null>(null);
  const menu = list.key === 'menus';
  const friends = name === 'groups' || name === 'friend.groups';
  const channels = name === subscriptionChannelsPath;
  const addGroup = list.key ? t(menu ? '添加菜单' : '添加分组') : t(list.add);
  const editGroup = list.key ? t(menu ? '编辑菜单' : '编辑分组') : t(list.edit);

  function channelTitle(channel: Entry) {
    const title = String(channel.name ?? '').trim();
    if (title) return title;
    if (channel.type === 'qrcode') return t('二维码');
    return feedName(String(channel.type), subscription?.language || 'en') || t('自定义链接');
  }

  function channelAddress(channel: Entry) {
    const type = String(channel.type ?? 'link');
    if (type === 'qrcode') return String(channel.image ?? '').trim();
    return type === 'link' ? String(channel.url ?? '').trim() : subscription?.feeds[type] || '';
  }

  function fullAddress(channel: Entry) {
    return absoluteChannelUrl(channelAddress(channel), subscription?.baseUrl || '');
  }

  const groups = [...savedGroups];
  if (channels && subscription) {
    // Offer the remaining feeds without enabling them or marking the page as changed.
    const configured = new Set(savedGroups.map(fullAddress));
    for (const [type, path] of Object.entries(subscription.feeds)) {
      if (!configured.has(absoluteChannelUrl(path, subscription.baseUrl))) {
        groups.push({ type, enabled: false });
      }
    }
  }

  function channelProblem(value: Entry, index: number) {
    const error = channelError(value);
    if (error) return t(error);
    const address = fullAddress(value);
    if (!address || value.enabled === false) return '';

    const duplicate = groups.some((channel, position) =>
      position !== index && channel.enabled !== false && fullAddress(channel) === address,
    );
    return duplicate ? t('已有渠道使用这个地址，请修改地址或停用其中一个渠道。') : '';
  }

  function toggleChannel(index: number, enabled: boolean) {
    const value = { ...groups[index], enabled };
    const error = channelProblem(value, index);
    if (error) {
      showPrompt({ title: error });
      return;
    }
    apply({ index, position: index, value });
  }

  function childrenOf(group: Entry): Entry[] {
    if (!list.key) return [];
    return (group[list.key] as Entry[]) ?? [];
  }

  function listPath(parent?: number) {
    return parent === undefined ? name : `${name}.${parent}.${list.key}`;
  }

  function openEntry(index: number, parent?: number) {
    const entries = parent === undefined ? groups : childrenOf(groups[parent]);
    const value = entries[index] ?? newItem(listPath(parent), localDate(), entries[0]);
    if (!isRecord(value)) return;
    setDraft({ parent, index, position: index, value });
  }

  function close() {
    setDraft(null);
  }

  function apply(change: ListDraft, remove = false) {
    const { parent, index, position, value } = change;
    const entries = parent === undefined ? [...groups] : [...childrenOf(groups[parent])];
    if (!remove && entries[index] === value && index === position) {
      close();
      return;
    }
    entries.splice(index, 1);
    if (!remove) entries.splice(position, 0, value);
    if (parent === undefined) {
      onChange(entries);
    } else if (list.key) {
      const updated = [...groups];
      updated[parent] = { ...groups[parent], [list.key]: entries };
      onChange(updated);
    }
    close();
  }

  function moveButtons(entries: Entry[], index: number, title: string, parent?: number) {
    if ((!friends && !channels) || entries.length < 2) return null;
    function move(button: HTMLButtonElement, direction: number) {
      const position = index + direction;
      const listRoot = button.closest('.grouped-list');
      const target = listPath(parent) + '.' + position;
      followChoiceChange(button, () => {
        const row = listRoot?.querySelector(`[data-edit-entry="${target}"]`)?.parentElement;
        return (
          row?.querySelector<HTMLButtonElement>(`[data-move="${direction}"]:enabled`) ??
          row?.querySelector<HTMLButtonElement>('[data-move]:enabled')
        );
      });
      apply({ parent, index, position, value: entries[index] });
    }

    return (
      <div className="friend-order">
        <Action
          tone="quiet"
          icon="moveUp"
          data-move="-1"
          aria-label={t('上移「{title}」', { title })}
          disabled={index === 0}
          onClick={(event) => move(event.currentTarget, -1)}
        />
        <Action
          tone="quiet"
          icon="moveDown"
          data-move="1"
          aria-label={t('下移「{title}」', { title })}
          disabled={index === entries.length - 1}
          onClick={(event) => move(event.currentTarget, 1)}
        />
      </div>
    );
  }

  function editor(change: ListDraft) {
    const { parent, index, value } = change;
    const isGroup = parent === undefined;
    const entries = isGroup ? groups : childrenOf(groups[parent]);
    const original = entries[index];
    const path = listPath(parent) + '.' + index;
    const count = entries.length + (original ? 0 : 1);
    const title = isGroup ? (original ? editGroup : addGroup) : t(original ? list.edit : list.add);
    const childCount = original && isGroup ? childrenOf(original).length : 0;
    const hasName = Boolean(String(value.display_name ?? value.name ?? '').trim());
    let error = '';
    if (channels) {
      error = channelProblem(value, index);
    } else if (isFriendLink(path) && (!hasName || !String(value.url ?? '').trim())) {
      error = t('请填写友链名称和地址。');
    } else if (!original && !hasName) {
      error = t('请填写名称。');
    }
    function applyEntry() {
      if (!channels || isSubscriptionFeed(value.type)) {
        apply(change);
        return;
      }
      // Keep both drafts while switching types. Only persist the active destination.
      const channel = { ...value };
      if (channel.type === 'qrcode') {
        delete channel.url;
      } else {
        delete channel.image;
        delete channel.tips;
      }
      apply({ ...change, value: channel });
    }

    function confirmDelete() {
      showPrompt({
        title: t('删除「{title}」？', { title: channels ? channelTitle(original) : entryTitle(original) || title }),
        message: childCount ? t('同时删除其中的 {count} 项内容。', { count: childCount }) : undefined,
        action: t('删除'),
        destructive: true,
        onConfirm: () => apply(change, true),
      });
    }
    return (
      <Modal
        className="creation-modal entry-dialog"
        label={title}
        initialFocus="header button"
        onCancel={close}
      >
        <header>
          <h2>{title}</h2>
          <Action tone="quiet" onClick={close}>
            {t('取消')}
          </Action>
        </header>
        <div className="entry-fields">
          {channels ? (
            <SubscriptionFields
              path={path}
              value={value}
              subscription={subscription}
              onChange={updated => setDraft({ ...change, value: updated })}
            />
          ) : (
            <ValueEditor
              value={value}
              name={path}
              label={title}
              childListKey={isGroup ? list.key : undefined}
              sprite={sprite}
              onChange={(updated) => {
                if (isRecord(updated)) setDraft({ ...change, value: updated });
              }}
            />
          )}
          {!friends && !channels && count > 1 && (
            <SelectionField
              name={'order-' + path}
              label={t('顺序')}
              value={String(change.position)}
              options={Array.from({ length: count }, (_, position) => ({
                value: String(position),
                label: String(position + 1),
              }))}
              onChange={(position) => setDraft({ ...change, position: Number(position) })}
            />
          )}
        </div>
        <footer>
          <small role="status">{error || t('应用后请在页面保存更改。')}</small>
          {original && (!channels || !isSubscriptionFeed(original.type)) && (
            <Action tone="quiet" className="danger" icon="trash" onClick={confirmDelete}>
              {t('删除')}
            </Action>
          )}
          <Action tone="primary" className="apply-entry" disabled={!!error} onClick={applyEntry}>
            {t('应用更改')}
          </Action>
        </footer>
      </Modal>
    );
  }

  return (
    <div className={classes('structured grouped-list', { 'friend-list': friends, 'channel-list': channels })} data-structured={name}>
      <div className="structured-heading">
        {channels ? <h2>{label}</h2> : <span>{label}</span>}
        <span className="count">
          {channels ? groups.filter(channel => channel.enabled !== false).length + ' / ' : ''}
          {groups.length}
        </span>
        <Action tone={channels ? 'primary' : 'secondary'} aria-haspopup="dialog" icon="plus" onClick={() => openEntry(groups.length)}>
          {addGroup}
        </Action>
      </div>
      {!groups.length && (
        <p className="muted small">{t(channels ? '尚未添加自定义渠道。' : '暂未添加内容')}</p>
      )}
      {channels && subscription?.generated === false && (
        <p className="muted small">{t('订阅源卡片暂时隐藏。请在下方「RSS 和 Atom 输出设置」中开启生成。')}</p>
      )}
      {groups.map((group, groupIndex) => {
        if (channels) {
          const title = channelTitle(group);
          const address = channelAddress(group);
          const feed = isSubscriptionFeed(group.type);
          const filenameStart = feed ? address.lastIndexOf('/') + 1 : 0;
          return (
            <div className="entry-line" data-hidden={group.enabled === false || undefined} key={groupIndex}>
              <Action
                tone="quiet"
                className="entry-row"
                data-edit-entry={name + '.' + groupIndex}
                aria-haspopup="dialog"
                aria-label={editGroup + ' ' + title}
                onClick={() => openEntry(groupIndex)}
              >
                <ChoicePreview kind="icon" value={channelIcon(group)} />
                <span className="entry-info">
                  <strong>{title}</strong>
                  <small title={address}>
                    {feed && <span className="feed-directory">{address.slice(0, filenameStart)}</span>}
                    {group.type === 'qrcode' ? t('二维码') : address.slice(filenameStart) || t('尚未生成此订阅源')}
                  </small>
                </span>
                <Icon name="pen" size={16} />
              </Action>
              <SwitchField
                name={name + '.' + groupIndex + '.enabled'}
                label={t('在订阅页显示「{title}」', { title })}
                className="channel-visibility"
                checked={group.enabled !== false}
                onChange={enabled => toggleChannel(groupIndex, enabled)}
              />
              {moveButtons(groups, groupIndex, title)}
            </div>
          );
        }
        const items = childrenOf(group);
        const groupTitle = entryTitle(group) || label + ' ' + (groupIndex + 1);
        return (
          <section key={groupIndex} className="entry-group" aria-label={groupTitle}>
            <div className="entry-heading">
              <Action
                tone="quiet"
                aria-haspopup="dialog"
                aria-label={editGroup + ' ' + groupTitle}
                data-edit-entry={name + '.' + groupIndex}
                onClick={() => openEntry(groupIndex)}
              >
                <strong>{groupTitle}</strong>
                <span className="count">{items.length}</span>
                <Icon name="pen" size={16} />
              </Action>
              <Action
                aria-haspopup="dialog"
                tone="quiet"
                icon="plus"
                className="add-entry"
                aria-label={t(list.add)}
                onClick={() => openEntry(items.length, groupIndex)}
              >
                <span>{t(list.add)}</span>
              </Action>
              {moveButtons(groups, groupIndex, groupTitle)}
            </div>
            {items.map((item, index) => {
              const itemName = entryTitle(item) || t('未命名内容');
              const detail = String(item.url || item.href || item.model || item.description || '');
              return (
                <div key={index} className="entry-line">
                  <Action
                    tone="quiet"
                    className="entry-row"
                    data-edit-entry={listPath(groupIndex) + '.' + index}
                    aria-haspopup="dialog"
                    aria-label={t(list.edit) + ' ' + itemName}
                    onClick={() => openEntry(index, groupIndex)}
                  >
                    <span className="entry-info">
                      <strong>{itemName}</strong>
                      {detail && detail !== itemName && <small>{detail}</small>}
                    </span>
                    <Icon name="pen" size={16} />
                    <span className="entry-edit-label">{t('编辑')}</span>
                  </Action>
                  {moveButtons(items, index, itemName, groupIndex)}
                </div>
              );
            })}
          </section>
        );
      })}
      {draft && editor(draft)}
      {prompt}
    </div>
  );
}
