import { Callout } from '@radix-ui/themes';
import { Toast as ToastPrimitive } from 'radix-ui';
import { useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from '../i18n';
import { FloatingNotifications } from './glass/toaster';
import Icon from './Icon';

type Props = {
  children: ReactNode;
  severity?: 'success' | 'error' | 'info';
  persistent?: boolean;
  announce?: boolean;
  inline?: boolean;
};

const icons = { success: 'check', error: 'alert', info: 'info' };

function keepFieldVisible(receipt: HTMLLIElement | null) {
  const field = document.activeElement;
  if (!receipt || !field?.matches('.editor-page input, .editor-page .field textarea')) return;
  const bounds = field.getBoundingClientRect();
  const top = receipt.getBoundingClientRect().top;
  if (bounds.bottom > top && bounds.height < top) {
    window.scrollBy({ top: bounds.bottom - top + 8, behavior: 'instant' });
  }
}

export function Toast({
  children,
  severity = 'success',
  persistent = severity === 'error',
  announce = true,
  inline = false,
}: Props) {
  const t = useTranslation();
  const canFloat = useContext(FloatingNotifications);
  const [dismissed, setDismissed] = useState(false);
  const [floatReceipt, setFloatReceipt] = useState(false);
  const message = useRef<HTMLDivElement>(null);
  const floating = canFloat && (!inline || floatReceipt) && announce;

  useLayoutEffect(() => {
    if (floating || dismissed) return;
    const frame = requestAnimationFrame(() => {
      const notice = message.current;
      if (!notice?.getClientRects().length) return;
      if (severity !== 'error') {
        const dock = document.querySelector('.mobile-tabbar:not([hidden])');
        if (!dock?.getClientRects().length || notice.closest('dialog')) return;
        const bounds = notice.getBoundingClientRect();
        const dockTop = dock.getBoundingClientRect().top;
        // Content receipts follow the form, page settings receipts precede it.
        // Float clipped receipts instead of scrolling away from the active field.
        if (canFloat && announce && notice.parentElement?.matches('.editor-page:not(.embedded-editor), .embedded-settings')) {
          const topHit = document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + 1);
          if (bounds.bottom > dockTop || !notice.contains(topHit)) setFloatReceipt(true);
          return;
        }
        if (bounds.top >= window.innerHeight || bounds.bottom <= dockTop) return;
      }
      notice.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [dismissed, severity, floating, canFloat, announce]);

  useEffect(() => {
    if (floating || persistent || dismissed) return;
    const timeout = window.setTimeout(() => setDismissed(true), 6000);
    return () => window.clearTimeout(timeout);
  }, [floating, persistent, dismissed]);

  if (dismissed) return null;
  const closeButton = (
    <button
      type="button"
      className="toast-dismiss"
      aria-label={t('关闭提示')}
      onClick={floating ? undefined : () => setDismissed(true)}
    >
      <Icon name="close" size={16} />
    </button>
  );

  // Keep recovery actions in the owning form or native dialog. Some upload
  // regions already announce their results, so must not trigger a second alert.
  if (!floating) {
    const role = severity === 'error' ? 'alert' : 'status';
    const notification = announce ? 'studio-toast' : '';
    return (
      <Callout.Root
        ref={message}
        className={`studio-inline-notice notice ${severity} ${notification}`.trim()}
        role={announce ? role : undefined}
      >
        {children}
        {closeButton}
      </Callout.Root>
    );
  }

  return (
    <ToastPrimitive.Root
      ref={floatReceipt ? keepFieldVisible : undefined}
      data-slot="toast"
      className={`studio-toast glass-liquid ${severity}`}
      duration={persistent ? Infinity : undefined}
      type={severity === 'error' ? 'foreground' : 'background'}
    >
      <Icon name={icons[severity]} size={19} />
      <ToastPrimitive.Description asChild>
        <div>{children}</div>
      </ToastPrimitive.Description>
      <ToastPrimitive.Close asChild>{closeButton}</ToastPrimitive.Close>
    </ToastPrimitive.Root>
  );
}
