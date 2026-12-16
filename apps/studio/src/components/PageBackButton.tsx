import { t } from '../i18n';
import { Action } from './design/Controls';

export type PageBackAction = { label: string; onClick: () => void; className?: string };

export default function PageBackButton({
  label,
  onClick,
  className = '',
  disabled,
}: PageBackAction & { disabled?: boolean }) {
  const description = t('返回{page}', { page: label });
  return (
    <Action
      tone="quiet"
      className={`page-back ${className}`.trim()}
      icon="chevron-left"
      aria-label={description}
      title={description}
      onClick={onClick}
      disabled={disabled}
    >
      <span className="sr-only">{label}</span>
    </Action>
  );
}
