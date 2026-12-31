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
      if (!notice) return;
      if (severity !== 'error') {
        // Reveal a clipped receipt without moving an editor far from the cursor.
        const dock = document.querySelector('.mobile-tabbar:not([hidden])');
        if (!dock?.getClientRects().length || notice.closest('dialog')) return;
        const bounds = notice.getBoundingClientRect();
        const dockTop = dock.getBoundingClientRect().top;
        if (bounds.top >= window.innerHeight || bounds.bottom <= dockTop) return;
        // A save receipt must not push a visible field under the sticky section tabs.
        const properties = notice.parentElement?.querySelector(':scope.editor-page .editor-aside');
        const tabs = properties?.querySelector(':scope > .section-nav');
        if (properties && tabs?.getClientRects().length && getComputedStyle(tabs).position === 'sticky') {
          const edge = tabs.getBoundingClientRect().bottom;
          const shift = bounds.bottom - dockTop;
          const focused = properties.querySelector('.field:focus-within');
          for (const field of focused ? [focused] : properties.querySelectorAll('.field')) {
            const top = field.getBoundingClientRect().top;
            if (top >= edge && top < edge + shift) {
              setFloatReceipt(true);
              return;
            }
          }
        }
      }
      notice.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [dismissed, severity, floating]);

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
