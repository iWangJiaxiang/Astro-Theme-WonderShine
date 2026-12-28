// Android delivers back after the input method has had a chance to dismiss.
export const mobileBackEvent = 'studio:back';

export function activeOverlay() {
  const focusedMenu = document.activeElement?.closest<HTMLElement>('[role=menu][data-state=open]');
  if (focusedMenu) return focusedMenu;
  const modal = document.activeElement?.closest<HTMLDialogElement>('dialog[open]');
  return modal ?? [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1)
    ?? document.querySelector<HTMLElement>('[role=dialog][data-state=open], [role=alertdialog][data-state=open], [role=menu][data-state=open], .save-mode-menu')
    ?? (window.matchMedia('(max-width: 760px)').matches ? document.querySelector<HTMLElement>('.media-directory-disclosure[open]') : null);
}

export function requestDialogClose(dialog: HTMLDialogElement) {
  if (typeof dialog.requestClose === 'function') dialog.requestClose();
  else if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
}

export function listenForMobileBack(goBack: () => boolean) {
  function back(event: Event) {
    if (event.defaultPrevented) return;
    const overlay = activeOverlay();
    if (overlay) {
      event.preventDefault();
      if (overlay instanceof HTMLDialogElement) {
        // Keep native dialogs under their owner's control, including locked sign-in.
        requestDialogClose(overlay);
      } else {
        // Radix routes Escape to its topmost dismissable layer.
        overlay.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      }
      return;
    }
    if (goBack()) event.preventDefault();
  }
  window.addEventListener(mobileBackEvent, back);
  return () => window.removeEventListener(mobileBackEvent, back);
}
