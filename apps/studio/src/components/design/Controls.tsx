import { Button, Glass } from '../glass/glass';
import { Switch } from '../glass/switch';
import { Spinner, TextField } from '@radix-ui/themes';
import { StatusBadge, type StatusLabel } from './StatusBadge';
import { useId, useRef, useState, type ComponentPropsWithRef, type ReactNode } from 'react';
import { useTranslation } from '../../i18n';
import { ContentGroupSummary } from '../ContentGroup';
import Icon from '../Icon';
import { followChoiceChange } from '../../choice-focus';
import './design.css';

type ActionProps = Omit<ComponentPropsWithRef<typeof Button>, 'color' | 'variant' | 'loading'> & {
  tone?: 'primary' | 'secondary' | 'danger' | 'quiet';
  icon?: string;
  busy?: boolean;
};

const actionVariants = {
  primary: 'prominent',
  secondary: 'glass',
  quiet: 'ghost',
  danger: 'destructive',
} as const;

export function Action({
  tone = 'secondary',
  icon,
  children,
  busy,
  disabled,
  className = '',
  ...props
}: ActionProps) {
  const t = useTranslation();
  return (
    <Button
      type="button"
      variant={actionVariants[tone]}
      {...props}
      className={`ws-action ${className}`}
      disabled={disabled}
      loading={busy}
    >
      {busy && <Spinner className="loading-spinner" aria-hidden="true" size="1" />}
      {!busy && icon && <Icon name={icon} size={17} />}
      {busy ? t('处理中…') : children}
    </Button>
  );
}

interface SearchFieldProps {
  onEnter?(): void;
  expandable?: boolean;
  id?: string;
  className?: string;
  label: string;
  placeholder?: string;
  value: string;
  onChange(value: string): void;
}

export function SearchField({
  onEnter,
  id,
  className = 'ws-search',
  label,
  placeholder,
  value,
  onChange,
  expandable = false,
}: SearchFieldProps) {
  const t = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState(false);
  const expanded = !expandable || editing || !!value;
  const trigger = useRef<HTMLButtonElement>(null);
  function clear() {
    onChange('');
    input.current?.focus();
  }

  return (
    <>
      {!expanded && (
        <Action
          ref={trigger}
          tone="quiet"
          className="search-trigger"
          icon="search"
          aria-label={label}
          title={label}
          aria-expanded={false}
          onClick={() => input.current?.focus()}
        />
      )}
      <TextField.Root
        className={expanded ? className : className + ' collapsed-search'}
        tabIndex={expanded ? undefined : -1}
        aria-hidden={!expanded || undefined}
        onFocus={() => expandable && setEditing(true)}
        onBlur={event => {
          if (expandable && !event.currentTarget.contains(event.relatedTarget)) setEditing(false);
        }}
        ref={input}
        id={id}
        type="search"
        aria-label={label}
        placeholder={placeholder ?? label}
        value={value}
        onInput={event => onChange(event.currentTarget.value)}
        onKeyDown={event => {
          if (event.key === 'Enter' && onEnter && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.stopPropagation();
            onEnter();
            return;
          }
          if (event.key !== 'Escape' || event.nativeEvent.isComposing || (!value && !expandable)) return;
          event.preventDefault();
          event.stopPropagation();
          if (value) {
            clear();
          } else {
            setEditing(false);
            requestAnimationFrame(() => trigger.current?.focus());
          }
        }}
      >
        <TextField.Slot><Icon name="search" size={16} /></TextField.Slot>
        {value && (
          <TextField.Slot side="right">
            <Action tone="quiet" icon="close" aria-label={t('清空搜索')} onClick={clear} />
          </TextField.Slot>
        )}
      </TextField.Root>
    </>
  );
}

export function TaskHeader({
  title,
  scope,
  children,
}: {
  title: string;
  scope: string;
  children?: ReactNode;
}) {
  return (
    <header className="ws-heading">
      <div>
        <p>{scope}</p>
        <h1>{title}</h1>
      </div>
      {children}
    </header>
  );
}

export function TaskRow({
  title,
  detail,
  icon,
  disabled,
  status,
  expanded,
  controls,
  onClick,
}: {
  title: string;
  detail: string;
  icon?: string;
  disabled?: boolean;
  status?: StatusLabel;
  expanded?: boolean;
  controls?: string;
  onClick(): void;
}) {
  return (
    <button className="ws-row" type="button" aria-expanded={expanded} aria-controls={controls} disabled={disabled} onClick={onClick}>
      {icon && <Icon name={icon} size={22} />}
      <span>
        <strong>{title}</strong>
        <small>{detail}</small>
      </span>
      {status && <StatusBadge status={status} />}
      <Icon name={expanded === undefined ? "arrow" : expanded ? "chevron-down" : "chevron-right"} size={17} />
    </button>
  );
}

type SettingsSectionProps = {
  title?: string;
  panel?: string;
  hidden?: boolean;
  heading?: 'h2' | 'h3' | 'h4';
  collapsible?: boolean;
  children: ReactNode;
};

export function SettingsSection({ title, panel, hidden, heading: Heading = 'h2', collapsible, children }: SettingsSectionProps) {
  const t = useTranslation();
  const fields = <div className="settings-grid">{children}</div>;
  if (collapsible && title) {
    return (
      <Glass asChild intensity="strong">
        <details className="settings-form-group">
          <ContentGroupSummary>{title}</ContentGroupSummary>
          {fields}
        </details>
      </Glass>
    );
  }
  return (
    <Glass asChild intensity="strong">
      <section className={title ? 'settings-form-group has-heading' : 'settings-form-group'}
        aria-label={panel && t(panel)} data-section-panel={panel} hidden={hidden}>
        {title && (
          <header className="settings-group-heading">
            <Heading>{title}</Heading>
          </header>
        )}
        {fields}
      </section>
    </Glass>
  );
}

type SwitchProps = {
  label: string;
  checked: boolean;
  name?: string;
  disabled?: boolean;
  hint?: string;
  className?: string;
  onChange(checked: boolean): void;
};

export function SwitchField({ label, checked, name, disabled, hint, className = '', onChange }: SwitchProps) {
  const hintId = useId();
  return (
    <label className={`field checkbox-field form-switch ${className}`.trim()}>
      <Switch
        data-field={name}
        name={name}
        disabled={disabled}
        aria-label={label}
        aria-describedby={hint ? hintId : undefined}
        checked={checked}
        onCheckedChange={onChange}
      />
      <span>{label}</span>
      {hint && <small id={hintId} className="muted">{hint}</small>}
    </label>
  );
}

type OrderButtonsProps = {
  index: number;
  count: number;
  title: string;
  onMove(position: number): void;
  findRow?(position: number, controls: HTMLElement | null): Element | null | undefined;
};

export function OrderButtons({ index, count, title, onMove, findRow }: OrderButtonsProps) {
  const t = useTranslation();
  if (count < 2) return null;

  function move(button: HTMLButtonElement, direction: number) {
    const position = index + direction;
    const controls = button.parentElement;
    followChoiceChange(button, () => {
      const row = findRow ? findRow(position, controls) : controls;
      const target = row?.querySelector<HTMLButtonElement>(`[data-move="${direction}"]:enabled`)
        ?? row?.querySelector<HTMLButtonElement>('[data-move]:enabled');
      target?.scrollIntoView({ block: 'nearest' });
      return target;
    });
    onMove(position);
  }

  return (
    <div className="friend-order">
      <Action tone="quiet" icon="moveUp" data-move="-1" aria-label={t('上移「{title}」', { title })}
        disabled={index === 0} onClick={event => move(event.currentTarget, -1)} />
      <Action tone="quiet" icon="moveDown" data-move="1" aria-label={t('下移「{title}」', { title })}
        disabled={index === count - 1} onClick={event => move(event.currentTarget, 1)} />
    </div>
  );
}
