import { StatusBadge, type StatusLabel } from './StatusBadge';
import { useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { t } from '../../i18n';
import { useSignals } from '../../reactivity';
import Icon from '../Icon';
import './design.css';

type ActionProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: 'primary' | 'secondary' | 'danger' | 'quiet';
  icon?: string;
  busy?: boolean;
};

export function Action({
  tone = 'secondary',
  icon,
  children,
  busy,
  disabled,
  className = '',
  ...props
}: ActionProps) {
  useSignals();
  return (
    <button
      type="button"
      {...props}
      className={`ws-action ws-${tone} ${className}`}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
    >
      {icon && <Icon name={icon} size={17} />}
      {busy ? t('处理中…') : children}
    </button>
  );
}

interface SearchFieldProps {
  id?: string;
  className?: string;
  label: string;
  placeholder?: string;
  value: string;
  onChange(value: string): void;
}

export function SearchField({ id, className = 'ws-search', label, placeholder, value, onChange }: SearchFieldProps) {
  useSignals();
  const input = useRef<HTMLInputElement>(null);
  function clear() {
    onChange('');
    input.current?.focus();
  }

  return (
    <div className={className}>
      <Icon name="search" size={18} />
      <input
        ref={input}
        id={id}
        type="search"
        aria-label={label}
        placeholder={placeholder ?? label}
        value={value}
        onChange={event => onChange(event.currentTarget.value)}
        onKeyDown={event => {
          if (event.key !== 'Escape' || !value || event.nativeEvent.isComposing) return;
          event.preventDefault();
          event.stopPropagation();
          clear();
        }}
      />
      {value && <Action tone="quiet" icon="close" aria-label={t('清空搜索')} onClick={clear} />}
    </div>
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
  status,
  onClick,
}: {
  title: string;
  detail: string;
  status?: StatusLabel;
  onClick(): void;
}) {
  return (
    <button className="ws-row" type="button" onClick={onClick}>
      <span>
        <strong>{title}</strong>
        <small>{detail}</small>
      </span>
      {status && <StatusBadge status={status} />}
      <Icon name="arrow" size={17} />
    </button>
  );
}

type SettingsSectionProps = {
  title?: string;
  heading?: 'h2' | 'h3' | 'h4';
  children: ReactNode;
};

export function SettingsSection({ title, heading: Heading = 'h2', children }: SettingsSectionProps) {
  return (
    <section className={title ? 'settings-form-group has-heading' : 'settings-form-group'}>
      {title && (
        <header className="settings-group-heading">
          <Heading>{title}</Heading>
        </header>
      )}
      <div className="settings-grid">{children}</div>
    </section>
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
      <input
        type="checkbox"
        role="switch"
        name={name}
        disabled={disabled}
        aria-label={label}
        aria-describedby={hint ? hintId : undefined}
        checked={checked}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
      <span>
        {label}
        {hint && (
          <small id={hintId} className="muted">
            {hint}
          </small>
        )}
      </span>
    </label>
  );
}
