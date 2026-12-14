import { Theme } from '@radix-ui/themes';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { containModalFocus, createBusinessModal } from '../modal-layer';
import './modal.css';

type Props = {
  children?: ReactNode;
  className?: string;
  label?: string;
  labelledBy?: string;
  describedBy?: string;
  initialFocus?: string;
  returnFocus?: HTMLElement | null;
  blocking?: boolean;
  busy?: boolean;
  preventCancel?: boolean;
  dismissOnBackdrop?: boolean;
  onCancel?(): void;
};

/** Mount only while open. Native modality permits a sign-in challenge above any editor. */
export default function Modal(props: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [opener] = useState(
    () =>
      props.returnFocus ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null),
  );
  const { blocking, initialFocus } = props;
  useLayoutEffect(() => {
    const node = dialog.current!;
    function focusInitial() {
      const initial = initialFocus ? node.querySelector<HTMLElement>(initialFocus) : null;
      (initial || node).focus({ preventScroll: true });
    }
    let dispose: () => void;
    if (blocking) {
      node.showModal();
      dispose = containModalFocus(node);
      focusInitial();
    } else {
      const modal = createBusinessModal(
        () => node,
        () => node.isConnected,
        focusInitial,
      );
      modal.open();
      dispose = modal.dispose;
    }
    return () => {
      dispose();
      if (node.open) node.close();
      queueMicrotask(() => {
        if (!opener?.isConnected || opener.closest('[inert]') || node.open) return;
        const active = document.activeElement;
        if (active && active !== document.body && active !== opener && !node.contains(active)) return;
        opener.focus({ preventScroll: true });
      });
    };
  }, [opener, blocking, initialFocus]);

  function cancel() {
    if (!blocking && !props.preventCancel) props.onCancel?.();
  }
  return createPortal(
    <Theme asChild><dialog
      ref={dialog}
      tabIndex={-1}
      aria-label={props.label}
      aria-labelledby={props.labelledBy}
      aria-describedby={props.describedBy}
      aria-modal="true"
      aria-busy={props.busy}
      className={`shared-modal ${props.className ?? ''}`}
      onClick={(event) => {
        if (props.dismissOnBackdrop && event.target === event.currentTarget) cancel();
      }}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        event.stopPropagation();
        cancel();
      }}
    >
      {props.children}
    </dialog></Theme>,
    document.body,
  );
}
