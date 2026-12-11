/** Keep Tab and Shift+Tab inside a modal, including at the ends of its tab order. */
export function wrapDialogTab(event: KeyboardEvent) {
  if (event.key !== 'Tab' || !(event.currentTarget instanceof HTMLDialogElement)) return;
  const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input:not(:disabled)')]
    .filter(element => element.tabIndex >= 0 && element.getClientRects().length > 0);
  const first = controls[0];
  const last = controls.at(-1);
  const boundary = event.shiftKey ? first : last;
  const destination = event.shiftKey ? last : first;
  if (destination && document.activeElement === boundary) {
    event.preventDefault();
    destination.focus();
  }
}
