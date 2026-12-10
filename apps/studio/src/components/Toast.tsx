import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '../i18n';
import Icon from './Icon';

type Props = {
  children: ReactNode;
  severity?: 'success' | 'error' | 'info';
  persistent?: boolean;
  announce?: boolean;
};

const active = new Set<HTMLDivElement>();

function positionToasts() {
  // Native dialogs have their own top layer. Keep their notices inside the focus boundary.
  const offsets = new Map<HTMLDialogElement | null, number>();
  for (const toast of active) {
    const height = toast.getBoundingClientRect().height;
    if (!height) continue;
    const owner = toast.closest('dialog');
    const offset = offsets.get(owner) ?? 0;
    toast.style.setProperty('--toast-offset', offset + 'px');
    offsets.set(owner, offset + height + 8);
  }
}

export function Toast({ children, severity = 'success', persistent = severity === 'error', announce = true }: Props) {
  const node = useRef<HTMLDivElement>(null);
  const [dismissed, setDismissed] = useState(false);
  useLayoutEffect(() => {
    const toast = node.current;
    if (!toast) return;
    active.add(toast);
    const observer = new ResizeObserver(positionToasts);
    observer.observe(toast);
    positionToasts();
    return () => {
      observer.disconnect();
      active.delete(toast);
      positionToasts();
    };
  }, [dismissed]);
  useEffect(() => {
    if (persistent || dismissed) return;
    const timeout = window.setTimeout(() => setDismissed(true), 6000);
    return () => window.clearTimeout(timeout);
  }, [persistent, dismissed]);
  if (dismissed) return null;
  return <div ref={node} className={`studio-toast notice ${severity}`} role={announce ? (severity === 'error' ? 'alert' : 'status') : undefined}>
    {children}
    <button type="button" className="toast-dismiss" aria-label={t('关闭提示')} onClick={() => setDismissed(true)}>
      <Icon name="close" size={16} />
    </button>
  </div>;
}
