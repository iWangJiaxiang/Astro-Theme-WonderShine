import { Dialog } from './glass/dialog';
import { Action } from './design/Controls';
import { StatusBadge } from './design/StatusBadge';
import { ErrorNotice } from './ErrorNotice';
import type { Choice } from '../../shared/choices';
import type { Json } from '../../shared/types';
import { errorMessage } from '../api';
import { useTranslation, type Message } from '../i18n';
import { followChoiceChange } from '../choice-focus';
import { overlayPosition } from '../overlay-position';
import { createBusinessModal } from '../modal-layer';
import { classes, preventSearchSubmit } from '../ui';
import { useState, useLayoutEffect, useRef, useId, Fragment } from 'react';
import { createPortal } from 'react-dom';
import ChoicePreview from './ChoicePreview';
import Icon from './Icon';
type Props = {
  onChange?(value: string | string[]): void;
  value: Json | undefined;
  options: Choice[];
  searchQuery?: (search: string) => string;
  unsavedValues?: string[];
  name: string;
  label: string;
  multiple?: boolean;
  allowCustomValues?: boolean;
  disabled?: boolean;
  hint?: string;
  error?: string;
  preview?: string;
  compact?: boolean | 'toolbar';
  inlineAction?: boolean;
  anchored?: boolean;
  icon?: string;
  createOption?: (title: string) => Promise<Choice>;
  createLabel?: string;
  createHint?: string;
  createdHint?: string;
  searchPlaceholder?: string;
};
function choiceStatus(option?: Choice) {
  if (option?.draft) return '草稿';
  if (option?.parentDraft) return '上级为草稿';
  if (option?.scheduled) return '未到发布时间';
}

function choiceLabel(option: Choice) {
  const status = choiceStatus(option);
  if (!status) return option.label;
  return <>{option.label} <StatusBadge status={status} /></>;
}
export default function SelectionField(props: Props) {
  const t = useTranslation();
  const id = useId(),
    dialog = useRef<HTMLDialogElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    inline = useRef<HTMLFieldSetElement>(null);
  const [opened, setOpened] = useState(false),
    [search, setSearch] = useState(''),
    [pending, setPending] = useState<string[]>([]);
  const [creating, setCreating] = useState(false),
    [createError, setCreateError] = useState<Message>(''),
    [created, setCreated] = useState(false),
    [addedOptions, setAddedOptions] = useState<Choice[]>([]);
  const normalized = (value: string) => value.trim().replace(/\s+/gu, ' ').normalize('NFKC').toLowerCase();
  const query = search.trim().replace(/\s+/gu, ' ');
  const selected = props.multiple
    ? Array.isArray(props.value)
      ? props.value.filter((v): v is string => typeof v === 'string' && !!v)
      : []
    : [String(props.value ?? '')];
  const known = useRef(new Set<string>());
  const checkedValues = new Set(selected);
  const pendingValues = new Set(pending);
  const unsavedValues = new Set(props.unsavedValues);
  useLayoutEffect(() => {
    for (const value of selected) {
      if (value && !unsavedValues.has(value)) known.current.add(value);
    }
  });
  const options = (() => {
    const choices = [...props.options];
    const values = new Set(choices.map((option) => option.value));
    // A temporary taxonomy entry belongs to this selection, not the site
    // dictionary. It can also come from a restored browser draft.
    for (const value of unsavedValues) {
      if (values.has(value)) continue;
      if (checkedValues.has(value) || (opened && pendingValues.has(value))) {
        choices.push({ value, label: t('{value}（未保存）', { value }) });
      }
      values.add(value);
    }
    for (const option of addedOptions) {
      if (values.has(option.value)) continue;
      choices.push(option);
      values.add(option.value);
    }
    if (props.allowCustomValues !== false) {
      for (const value of new Set([...known.current, ...selected.filter(Boolean)])) {
        if (!values.has(value))
          choices.push({
            value,
            label: t('{value}（自定义）', {
              value,
            }),
          });
      }
    }
    // Two labels can refer to different terms, documents or destinations.
    const labels = new Set<string>();
    const duplicates = new Set<string>();
    for (const choice of choices) {
      if (labels.has(choice.label)) duplicates.add(choice.label);
      labels.add(choice.label);
    }
    if (!duplicates.size) return choices;
    return choices.map(choice => {
      if (!duplicates.has(choice.label)) return choice;
      return {
        ...choice,
        label: `${choice.label} (${choice.value})`,
        searchTerms: [...(choice.searchTerms ?? []), choice.label],
      };
    });
  })();
  const searchText = normalized(props.searchQuery?.(search) ?? search);
  const filtered = options.filter((option) =>
    normalized(
      `${option.label} ${t(choiceStatus(option))} ${option.value} ${(option.searchTerms || []).join(' ')}`,
    ).includes(searchText),
  );
  const visibleChoice = filtered.find((option) => option.value === pending[0]);
  const canConfirm =
    !creating &&
    !props.disabled &&
    (props.multiple ? !props.createOption || pending.length > 0 || selected.length > 0 : !!visibleChoice);
  const canCreate =
    !!props.createOption &&
    !!query &&
    !options.some((option) =>
      [option.value, option.label, ...(option.searchTerms || [])].some(
        (term) => normalized(term) === normalized(query),
      ),
    );
  const choicesByValue = new Map(options.map((option) => [option.value, option]));
  function selectedLabel(value: string) {
    const choice = choicesByValue.get(value);
    return choice ? choiceLabel(choice) : value;
  }
  function plainLabel(value: string) {
    const choice = choicesByValue.get(value);
    const status = choiceStatus(choice);
    if (choice && status) return choice.label + ' (' + t(status) + ')';
    return choice?.label || value;
  }
  const compactValues = selected.filter((value) => !!value || (!props.multiple && choicesByValue.has(value)));
  function toggle(values: string[], value: string): string[] {
    return props.multiple
      ? values.includes(value)
        ? values.filter((item) => item !== value)
        : [...values, value]
      : [value];
  }
  function publish(values: string[]) {
    if (!props.disabled) props.onChange?.(props.multiple ? values : (values[0] ?? ''));
  }
  const releasePosition = useRef<() => void>(() => {});
  function positionMenu(menu: HTMLDialogElement) {
    const anchor = trigger.current;
    if (!props.anchored || !anchor) return;
    const viewport = window.visualViewport;
    const triggerButton = anchor;
    function place() {
      const bounds = triggerButton.getBoundingClientRect();
      const width = viewport?.width ?? window.innerWidth;
      const height = viewport?.height ?? window.innerHeight;
      const left = viewport?.offsetLeft ?? 0;
      const top = viewport?.offsetTop ?? 0;
      // Switching to the narrow editor can hide the properties panel while
      // its series picker is open. Keep the picker usable until it reattaches.
      menu.style.width = Math.min(bounds.width || 360, width - 16) + 'px';
      menu.style.maxHeight = Math.max(1, height - 16) + 'px';
      const panel = menu.getBoundingClientRect();
      const position = bounds.width
        ? overlayPosition(bounds, panel, { left, top, width, height })
        : { left: left + (width - panel.width) / 2, top: top + (height - panel.height) / 2 };
      menu.style.top = position.top + 'px';
      menu.style.left = position.left + 'px';
    }
    place();
    const observer = new ResizeObserver(place);
    observer.observe(menu);
    observer.observe(anchor);
    window.addEventListener('scroll', place, true);
    viewport?.addEventListener('resize', place);
    viewport?.addEventListener('scroll', place);
    releasePosition.current = () => {
      observer.disconnect();
      window.removeEventListener('scroll', place, true);
      viewport?.removeEventListener('resize', place);
      viewport?.removeEventListener('scroll', place);
    };
    menu.querySelector<HTMLInputElement>('input[type="search"]')?.focus({
      preventScroll: true,
    });
  }
  const modal = useRef<ReturnType<typeof createBusinessModal> | null>(null);
  function open() {
    if (props.disabled || creating) return;
    setPending([...selected]);
    setSearch('');
    setCreateError('');
    setCreated(false);
    setOpened(true);
  }
  const inlineAction = props.multiple && props.inlineAction;
  const toolbar = props.compact === 'toolbar';
  const isInline = !inlineAction && !props.anchored && !props.compact && !props.createOption && options.length <= 5;
  function fieldTarget(confirmed?: string, index = 0) {
    let target: HTMLElement | null | undefined = trigger.current;
    if (!target && inline.current && !inline.current.disabled) {
      const inputs = [...inline.current.querySelectorAll<HTMLInputElement>('input:not(:disabled)')];
      target =
        inputs.find((input) => input.value === confirmed) ??
        inputs.find((input) => input.checked) ??
        inputs[Math.min(index, inputs.length - 1)] ??
        inline.current;
    }
    return target;
  }
  // Capture focus before a responsive or filtered option disappears.
  const focused = useRef<{
    node: HTMLElement;
    index: number;
    menu: boolean;
  } | null>(null);
  useLayoutEffect(() => {
    const previous = focused.current;
    if (!previous || previous.node.isConnected) return;
    focused.current = null;
    if (document.activeElement !== document.body && document.activeElement !== dialog.current) return;
    if (previous.menu && dialog.current?.open) {
      const inputs = dialog.current.querySelectorAll<HTMLInputElement>(
        '.selection-result-options input:not(:disabled)',
      );
      (
        inputs[Math.min(previous.index, inputs.length - 1)] ??
        dialog.current.querySelector<HTMLInputElement>('input[type=search]')
      )?.focus({
        preventScroll: true,
      });
    } else
      fieldTarget(undefined, previous.index)?.focus({
        preventScroll: true,
      });
  });
  function close(confirmed?: string) {
    if (creating && !props.disabled) return;
    releasePosition.current();
    modal.current?.close();
    setOpened(false);
    let target = fieldTarget(confirmed);
    // A portaled chooser can outlive a responsive disclosure's open state.
    // Use the outermost folded ancestor's summary, never reopen its contents.
    for (let parent = target?.parentElement; parent; parent = parent.parentElement) {
      if (!parent.matches('details:not([open])')) continue;
      const summary = parent.querySelector<HTMLElement>(':scope > summary');
      if (!summary?.contains(target ?? null)) target = summary;
    }
    if (
      !target?.isConnected ||
      target.closest('[hidden], [inert]') ||
      target.matches(':disabled') ||
      !target.getClientRects().length
    )
      return;
    const style = getComputedStyle(target);
    if (style.visibility === 'hidden' || style.visibility === 'collapse') return;
    const activeModal = document.activeElement?.closest('dialog:modal');
    if (activeModal && !activeModal.contains(target)) return;
    target.focus({ preventScroll: true });
    // A taller upload panel can push the folded filter below the dialog footer.
    if (target.matches('summary')) {
      target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    }
  }
  function confirm() {
    if (!canConfirm) return;
    publish(pending);
    close(props.multiple ? undefined : pending[0]);
  }
  async function create(button: HTMLButtonElement) {
    if (!props.createOption || !canCreate || creating || props.disabled) return;
    const owner = dialog.current;
    const restoreFocus = document.activeElement === button;
    let createdValue: string | undefined;
    setCreating(true);
    setCreateError('');
    setCreated(false);
    try {
      const option = await props.createOption(query);
      if (!owner?.open || owner !== dialog.current) return;
      setAddedOptions([...addedOptions.filter((item) => item.value !== option.value), option]);
      setPending(props.multiple ? [...new Set([...pending, option.value])] : [option.value]);
      setCreated(true);
      createdValue = option.value;
    } catch (error) {
      if (owner?.open && owner === dialog.current) setCreateError(errorMessage(error));
    } finally {
      setCreating(false);
      if (restoreFocus) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (
          owner?.open &&
          owner === dialog.current &&
          opened &&
          !props.disabled &&
          [document.body, owner, button].some((node) => node === document.activeElement)
        ) {
          const option = [
            ...owner.querySelectorAll<HTMLInputElement>('.selection-result-options input'),
          ].find((input) => input.value === createdValue);
          (option ?? owner.querySelector<HTMLInputElement>('input[type="search"]'))?.focus();
        }
      }
    }
  }
  useLayoutEffect(() => {
    if (!opened) return;
    if (props.disabled) {
      close();
      return;
    }
    const instance = createBusinessModal(
      () => dialog.current,
      () => !!dialog.current,
      positionMenu,
    );
    modal.current = instance;
    instance.open();
    return () => {
      releasePosition.current();
      instance.dispose();
      modal.current = null;
    };
  }, [opened, props.disabled]);
  return (
    <div
      data-field={props.name}
      onFocusCapture={(event) => {
        const node = event.target;
        if (node.closest(".selected-choices")) { focused.current = null; return; }
        const group = node.closest('fieldset');
        const index = group ? [...group.querySelectorAll('input')].findIndex((input) => input === node) : 0;
        focused.current = {
          node,
          index: Math.max(0, index),
          menu: !!dialog.current?.contains(node),
        };
      }}
      onBlurCapture={(event) => {
        if (event.relatedTarget) focused.current = null;
      }}
      className={classes('field choice-field', {
        'field-inline': !inlineAction,
        'choice-inline-action': inlineAction,
        'choice-multiple': props.multiple,
        'choice-preview-field': props.preview,
        'choice-compact': !!props.compact,
      })}
    >
      <span
        id={`${id}-label`}
        className={classes({
          'sr-only': !!props.compact,
        })}
      >
        {props.label}
      </span>
      {isInline ? (
        <fieldset
          ref={inline}
          tabIndex={-1}
          disabled={props.disabled}
          aria-labelledby={`${id}-label`}
          aria-invalid={props.error ? true : undefined}
          aria-describedby={props.error ? `${id}-error` : props.hint ? `${id}-hint` : undefined}
          className={classes('choice-options', {
            'radio-options': !props.multiple,
          })}
        >
          {options.map((option) => (
            <label
              key={option.value}
              className={classes('choice-tile', {
                selected: checkedValues.has(option.value),
              })}
            >
              <input
                type={props.multiple ? 'checkbox' : 'radio'}
                name={props.name}
                value={option.value}
                checked={checkedValues.has(option.value)}
                onChange={() => {
                  publish(toggle(selected, option.value));
                }}
              />
              <ChoicePreview value={option.value} kind={props.preview} />
              <span>{choiceLabel(option)}</span>
            </label>
          ))}
          {!options.length ? <small className="muted">{t('暂无可选项，请先添加关联内容。')}</small> : null}
        </fieldset>
      ) : (
        <Action
          ref={trigger}
          tone={inlineAction || props.compact ? 'quiet' : 'secondary'}
          type="button"
          name={props.name}
          disabled={props.disabled || (creating && !opened)}
          aria-haspopup="dialog"
          aria-expanded={opened}
          aria-invalid={props.error ? true : undefined}
          aria-describedby={props.error ? `${id}-error` : props.hint ? `${id}-hint` : undefined}
          aria-labelledby={props.compact && !compactValues.length ? `${id}-label` : `${id}-label ${id}-value`}
          title={
            props.compact && compactValues.length
              ? compactValues.map((value) => plainLabel(value)).join(t('、'))
              : undefined
          }
          className={toolbar ? 'composer-tool choice-trigger' : 'secondary choice-trigger'}
          onClick={() => {
            open();
          }}
        >
          {!props.multiple ? <ChoicePreview value={selected[0] || ''} kind={props.preview} /> : null}
          {inlineAction ? (
            <span id={`${id}-value`} className="choice-edit-label">
              <Icon name={selected.length ? 'pen' : 'plus'} size={14} />
              {selected.length ? t('编辑') : t('添加')}
              {selected.length > 0 && (
                <span className="sr-only">{t('（已选 {p0} 项）', { p0: selected.length })}</span>
              )}
            </span>
          ) : props.compact ? (
            <Fragment>
              {props.icon ? <Icon name={props.icon} size={toolbar ? 17 : 16} /> : null}
              <span id={`${id}-value`} className="choice-value">
                {compactValues.length
                  ? compactValues.map((value, index) => (
                      <span key={value}>
                        {index > 0 && t('、')}
                        {selectedLabel(value)}
                      </span>
                    ))
                  : props.label}
              </span>
            </Fragment>
          ) : (
            <Fragment>
              <span id={`${id}-value`} className="choice-value">
                {props.multiple
                  ? t('选择{p0}{p1}', {
                      p0: props.label,
                      p1: selected.length
                        ? t('（已选 {p0} 项）', {
                            p0: selected.length,
                          })
                        : '',
                    })
                  : choicesByValue.get(selected[0])?.label || t('请选择…')}
              </span>
            </Fragment>
          )}
          {!inlineAction && (
            <span className="choice-trailing" aria-hidden="true">
              {props.compact && props.multiple && selected.length > 0 && (
                <span className="choice-count">{selected.length}</span>
              )}
              {!toolbar && <Icon name="more" size={16} />}
            </span>
          )}
        </Action>
      )}
      {!props.compact && props.multiple && selected.length ? (
        <div
          aria-label={t('已选{p0}', {
            p0: props.label,
          })}
          className="selected-choices"
        >
          {selected.map((value, index) => (
            <button
              key={`${value}-${index}`}
              type="button"
              disabled={props.disabled}
              aria-label={t('移除{p0}：{p1}', {
                p0: props.label,
                p1: plainLabel(value),
              })}
              onClick={($event) => {
                const button = $event.currentTarget as HTMLButtonElement;
                const group = button.parentElement;
                followChoiceChange(button, () => {
                  if (group?.isConnected)
                    return (
                      group.querySelectorAll('button')[index] ??
                      group.querySelector<HTMLButtonElement>('button:last-child')
                    );
                  return fieldTarget();
                });
                publish(selected.filter((_, i) => i !== index));
              }}
            >
              <span className="selected-choice-name">{choicesByValue.get(value)?.label ?? value}</span>
              {choicesByValue.get(value)?.draft && <StatusBadge status="草稿" />}
              {' '}<span aria-hidden="true" className="selected-choice-remove">×</span>
            </button>
          ))}
        </div>
      ) : null}
      {props.error && <small id={`${id}-error`} role="alert" className="danger">{props.error}</small>}
      {props.hint ? (
        <small id={`${id}-hint`} className="muted">
          {props.hint}
        </small>
      ) : null}
      {createPortal(
        <Fragment>
          {opened ? (
            <Dialog
              ref={dialog}
              aria-labelledby={`${id}-title`}
              aria-busy={creating}
              className={classes('selection-dialog', {
                'selection-visual': props.preview,
                'anchored-choice-menu': props.anchored,
                'selection-creatable': props.createOption,
              })}
              onCancel={($event) => {
                $event.preventDefault();
                close();
              }}
              onClick={($event) => {
                $event.target === dialog.current && close();
              }}
            >
              <div className="selection-panel selection-field-panel">
                <div className="card-heading">
                  <h2 id={`${id}-title`}>{props.label}</h2>
                  <Action tone="quiet"
                    type="button"
                    disabled={creating}
                    className="text-button"
                    onClick={() => {
                      close();
                    }}
                  >
                    {t('取消')}
                  </Action>
                </div>
                <label className="field selection-search">
                  <span>{t(props.createOption ? '搜索或创建选项' : '搜索选项')}</span>
                  <input
                    value={search ?? ''}
                    type="search"
                    disabled={creating}
                    placeholder={props.searchPlaceholder || t(props.createOption ? '搜索已有项，或输入新名称…' : '输入名称搜索…')}
                    onInput={($event) => {
                      setSearch($event.currentTarget.value);
                      setCreateError('');
                      setCreated(false);
                    }}
                    onKeyDown={preventSearchSubmit}
                  />
                </label>
                {props.createOption ? (
                  <div className="selection-create">
                    {canCreate || creating ? (
                      <button
                        type="button"
                        disabled={creating || props.disabled}
                        className={classes('selection-create-action', {
                          primary: !pending.length && !selected.length,
                        })}
                        onClick={($event) => {
                          void create($event.currentTarget as HTMLButtonElement);
                        }}
                      >
                        <Icon name="plus" size={17} />
                        <span>
                          {creating
                            ? t('正在创建…')
                            : t(props.createLabel || '创建「{title}」', {
                                title: query,
                              })}
                        </span>
                      </button>
                    ) : null}
                    {createError ? (
                      <ErrorNotice source="SelectionField" message={createError} />
                    ) : created && props.createdHint ? (
                      <p role="status" className="muted small">
                        {props.createdHint}
                      </p>
                    ) : props.createHint && canCreate ? (
                      <p className="muted small">{props.createHint}</p>
                    ) : null}
                  </div>
                ) : null}
                {(filtered.length > 0 || !canCreate) && (
                  <div className="selection-results">
                    <fieldset
                      disabled={creating}
                      aria-label={props.label}
                      className={classes('selection-result-options', {
                        'radio-options': !props.multiple,
                      })}
                    >
                      {filtered.map((option) =>
                        props.anchored ? (
                          <button
                            key={option.value}
                            type="button"
                            value={option.value}
                            className="series-option"
                            aria-pressed={checkedValues.has(option.value)}
                            onClick={() => {
                              publish([option.value]);
                              close(option.value);
                            }}
                          >
                            <span>{choiceLabel(option)}</span>
                            {checkedValues.has(option.value) && <Icon name="check" size={16} />}
                          </button>
                        ) : (
                          <label
                            key={option.value}
                            className={classes('choice-tile', {
                              selected: pendingValues.has(option.value),
                            })}
                          >
                            <input
                              type={props.multiple ? 'checkbox' : 'radio'}
                              name={`${props.name}-dialog`}
                              value={option.value}
                              checked={pendingValues.has(option.value)}
                              onChange={() => {
                                setPending(toggle(pending, option.value));
                              }}
                            />
                            <ChoicePreview value={option.value} kind={props.preview} />
                            <span>{choiceLabel(option)}</span>
                          </label>
                        ),
                      )}
                      {!filtered.length ? (
                        <p className="muted">
                          {t(
                            props.createOption
                              ? query
                                ? '没有匹配的选项，可以直接创建。'
                                : '暂无选项，输入名称即可创建。'
                              : options.length
                                ? '没有匹配的选项'
                                : '暂无可选项，请先添加关联内容。',
                          )}
                        </p>
                      ) : null}
                    </fieldset>
                  </div>
                )}
                {!props.anchored && (
                  <div className="selection-footer">
                    <small
                      className={classes('muted', {
                        'pending-choice-label': !props.multiple && !!visibleChoice,
                      })}
                      title={props.multiple ? undefined : visibleChoice?.label}
                    >
                      {props.multiple
                        ? t('已选 {selected}/{count} 项', { selected: pending.length, count: options.length })
                        : visibleChoice
                          ? t('已选：{label}', { label: plainLabel(visibleChoice.value) })
                          : search.trim()
                            ? t('找到 {count} 项', { count: filtered.length })
                            : t('共 {count} 项', { count: options.length })}
                    </small>
                    <Action tone="primary"
                      type="button"
                      disabled={!canConfirm}
                      className="primary"
                      onClick={() => {
                        confirm();
                      }}
                    >
                      {t('确认选择')}
                    </Action>
                  </div>
                )}
              </div>
            </Dialog>
          ) : null}
        </Fragment>,
        document.body,
      )}
    </div>
  );
}
