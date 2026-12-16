// glasscn DialogContent, adapted to keep Studio's native top layer. Radix owns
// the content scope. showModal owns inertness, cancellation and nested focus.
import { Theme } from '@radix-ui/themes';
import { Dialog as DialogPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';
import { activeOverlay, requestDialogClose } from '../../mobile-back';
import { FloatingNotifications } from './toaster';

function keepNativeFocus(event: Event) {
  event.preventDefault();
}

export function Dialog({ className = '', children, ...props }: ComponentProps<'dialog'>) {
  function requestClose(open: boolean) {
    if (open) return;
    // A blocking sign-in may have opened above the requesting layer.
    const active = activeOverlay();
    if (active instanceof HTMLDialogElement && active.open) requestDialogClose(active);
  }

  return (
    <DialogPrimitive.Root open modal={false} onOpenChange={requestClose}>
      <DialogPrimitive.Content
        asChild
        onInteractOutside={keepNativeFocus}
        onOpenAutoFocus={keepNativeFocus}
        onCloseAutoFocus={keepNativeFocus}
      >
        <Theme asChild>
          <dialog
            {...props}
            data-slot="dialog-content"
            aria-modal="true"
            className={`glass glass-liquid ${className}`.trim()}
          >
            <FloatingNotifications.Provider value={false}>{children}</FloatingNotifications.Provider>
          </dialog>
        </Theme>
      </DialogPrimitive.Content>
    </DialogPrimitive.Root>
  );
}
