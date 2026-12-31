import { useRef } from 'react';
import { useTranslation } from '../i18n';
import { useSelectionMotion } from './useSelectionMotion';

export function scrollInSection(target: HTMLElement, block: 'start' | 'nearest') {
  // The page already reserves the header. Section tabs can wrap to two rows.
  const container = target.closest('.template-settings-layout, .editor-aside') ?? target.closest('.guide-page, .settings-page');
  const navigation = container?.querySelector<HTMLElement>('.section-nav');
  if (navigation && getComputedStyle(navigation).position === 'sticky') {
    const previousMargin = target.style.scrollMarginTop;
    target.style.scrollMarginTop = navigation.offsetHeight + 'px';
    target.scrollIntoView({ block });
    target.style.scrollMarginTop = previousMargin;
  } else {
    target.scrollIntoView({ block });
  }
}

type Section = {
  id: string;
  label: string;
  changed?: boolean;
  disabled?: boolean;
};

type Props = {
  label: string;
  items: Section[];
  describedBy?: string;
  current: string;
  onSelect(id: string): void;
  className?: string;
};

/** Peer tasks share a page. Selecting one does not push a new history entry. */
export function SectionNav({ label, items, current, onSelect, describedBy, className = '' }: Props) {
  const t = useTranslation();
  const start = useRef<HTMLDivElement>(null);
  const selected = useSelectionMotion(current);
  if (items.length < 2) return null;
  return (
    <>
      <div ref={start} className="section-start" aria-hidden="true" />
      <nav
        className={`section-nav ${className}`}
        aria-label={t(label)}
        aria-describedby={describedBy}
        data-count={items.length}
        onKeyDown={event => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
          const buttons = [...event.currentTarget.querySelectorAll('button:enabled')];
          const index = buttons.indexOf(event.target as Element);
          if (index < 0) return;
          event.preventDefault();
          let next = index + (event.key === 'ArrowRight' ? 1 : -1);
          if (event.key === 'Home') next = 0;
          if (event.key === 'End') next = buttons.length - 1;
          const button = buttons[(next + buttons.length) % buttons.length] as HTMLButtonElement;
          button.focus();
          button.click();
        }}
      >
        {items.map(item => (
          <button
            key={item.id}
            type="button"
            data-section={item.id}
            disabled={item.disabled}
            aria-current={item.id === current ? 'true' : undefined}
            onClick={() => {
              onSelect(item.id);
              if (start.current && start.current.getBoundingClientRect().top < 0) {
                start.current.scrollIntoView({ block: 'start' });
              }
            }}
          >
            <span className="nav-selection" aria-hidden="true" ref={item.id === current ? selected : undefined} />
            {t(item.label)}
            {item.changed && <span className="section-changed" title={t('未保存')}>
              <span className="sr-only">{t('未保存')}</span>
            </span>}
          </button>
        ))}
      </nav>
    </>
  );
}
