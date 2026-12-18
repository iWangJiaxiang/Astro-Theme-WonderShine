import { wrapDialogTab } from './dialog-focus';

const desktop = matchMedia('(min-width: 769px) and (any-hover: hover) and (any-pointer: fine)');
const referenceSelector = 'a[data-reference-preview]';
let hover: { link: HTMLAnchorElement; dialog: HTMLDialogElement } | undefined;
let hoverTimer: number | undefined;

function previewFor(link: HTMLAnchorElement) {
  if (typeof HTMLDialogElement === 'undefined' || !link.dataset.referencePreview) return;
  const template = document.getElementById(link.dataset.referencePreview);
  if (!(template instanceof HTMLTemplateElement)) return;
  const dialog = template.content.firstElementChild?.cloneNode(true);
  if (dialog instanceof HTMLDialogElement) return dialog;
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(value, maximum));
}

function positionPreview(link: HTMLAnchorElement, dialog: HTMLDialogElement) {
  const bounds = link.getBoundingClientRect();
  const feed = link.closest('.home-threads')?.getBoundingClientRect();
  const centerX = bounds.left + bounds.width / 2;
  const centerY = bounds.top + bounds.height / 2;
  const gap = 12;
  const margin = 12;
  const width = dialog.offsetWidth;
  const height = dialog.offsetHeight;
  const viewportWidth = document.documentElement.clientWidth;
  const viewportHeight = document.documentElement.clientHeight;
  const above = bounds.top - gap - margin;
  const below = viewportHeight - bounds.bottom - gap - margin;
  const leftEdge = feed?.left ?? bounds.left;
  const leftSpace = leftEdge - gap - margin;
  const rightSpace = viewportWidth - bounds.right - gap - margin;

  // Leave the homepage feed visible. In lists, keep the neighbouring column accessible.
  const preferSide = Boolean(feed) || height > Math.max(above, below);
  let left = centerX - width / 2;
  let top = centerY - height / 2;
  if (preferSide && width <= Math.max(leftSpace, rightSpace)) {
    const onLeft = leftSpace > rightSpace;
    dialog.dataset.side = onLeft ? 'left' : 'right';
    left = onLeft ? leftEdge - gap - width : bounds.right + gap;
    if (feed) top = clamp(top, feed.top + margin, feed.bottom - height - margin);
    top = clamp(top, margin, viewportHeight - height - margin);
    if (feed && onLeft) dialog.style.setProperty('--feed-gap', bounds.left - leftEdge + gap + 'px');
    dialog.style.setProperty('--tip', clamp(centerY - top, 22, height - 22) + 'px');
  } else {
    const placeBelow = below >= above;
    dialog.dataset.side = placeBelow ? 'below' : 'above';
    dialog.style.maxHeight = Math.max(above, below) + 'px';
    top = placeBelow ? bounds.bottom + gap : bounds.top - gap - dialog.offsetHeight;
    left = clamp(left, margin, viewportWidth - width - margin);
    dialog.style.setProperty('--tip', clamp(centerX - left, 22, width - 22) + 'px');
  }
  dialog.style.left = left + 'px';
  dialog.style.top = top + 'px';
}

function hidePreview() {
  window.clearTimeout(hoverTimer);
  if (!hover) return;
  hover.link.removeAttribute('data-preview-active');
  hover.link.removeAttribute('aria-describedby');
  hover.dialog.remove();
  hover = undefined;
}

function delayHide() {
  // Allow the pointer to cross the small gap between the link and its preview.
  window.clearTimeout(hoverTimer);
  hoverTimer = window.setTimeout(hidePreview, 180);
}

function showPreview(link: HTMLAnchorElement) {
  hidePreview();
  if (!desktop.matches || !link.isConnected) return;
  const dialog = previewFor(link);
  if (!dialog) return;

  hover = { link, dialog };
  link.setAttribute('data-preview-active', '');
  dialog.classList.add('preview-hover');
  dialog.querySelector('.preview-close')?.remove();
  const stats = dialog.querySelector('.preview-stats');
  if (stats) dialog.querySelector('.preview-byline')?.append(stats);
  dialog.querySelector('.preview-footer')?.remove();
  const summary = dialog.querySelector('.preview-body p');
  if (summary) {
    summary.id = link.dataset.referencePreview + '-summary';
    link.setAttribute('aria-describedby', summary.id);
  }
  dialog.addEventListener('pointerenter', () => window.clearTimeout(hoverTimer));
  dialog.addEventListener('pointerleave', delayHide);
  // Opening without showModal keeps focus on the link and the surrounding page interactive.
  dialog.open = true;
  document.body.append(dialog);
  positionPreview(link, dialog);
}

function onReferenceEnter(this: HTMLAnchorElement, event: PointerEvent) {
  if (!desktop.matches || event.pointerType !== 'mouse') return;
  window.clearTimeout(hoverTimer);
  if (this !== hover?.link) hoverTimer = window.setTimeout(() => showPreview(this), 220);
  this.addEventListener('pointerleave', delayHide, { once: true });
}

function onReferenceFocus(this: HTMLAnchorElement) {
  if (!desktop.matches || !this.matches(':focus-visible')) return;
  showPreview(this);
  this.addEventListener('blur', delayHide, { once: true });
}

function bindReferences() {
  if (!desktop.matches) hidePreview();
  for (const link of document.querySelectorAll<HTMLAnchorElement>(referenceSelector)) {
    if (desktop.matches) link.removeAttribute('aria-haspopup');
    else link.setAttribute('aria-haspopup', 'dialog');
    link.addEventListener('pointerenter', onReferenceEnter);
    link.addEventListener('focus', onReferenceFocus);
  }
}

bindReferences();
document.addEventListener('astro:page-load', bindReferences);
desktop.addEventListener('change', bindReferences);

function onPageScroll(event: Event) {
  if (event.target instanceof Node && hover?.dialog.contains(event.target)) return;
  hidePreview();
}

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !hover) return;
  // Escape dismisses the preview before the expanded homepage feed.
  event.preventDefault();
  hidePreview();
}, true);
document.addEventListener('scroll', onPageScroll, true);
// The homepage consumes the first wheel gesture to expand its feed before it scrolls.
document.addEventListener('wheel', onPageScroll, { capture: true, passive: true });
window.addEventListener('resize', hidePreview);

// Touch devices keep the modal. Desktop clicks and modified clicks follow the original link.
document.addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (!(event.target instanceof Element)) return;
  const link = event.target.closest<HTMLAnchorElement>(referenceSelector);
  if (!link) return;
  hidePreview();
  const pointer = 'pointerType' in event ? event.pointerType : '';
  if (desktop.matches && pointer !== 'touch' && pointer !== 'pen') return;
  const dialog = previewFor(link);
  if (!dialog?.showModal) return;

  event.preventDefault();
  document.body.append(dialog);
  dialog.addEventListener('keydown', wrapDialogTab);
  dialog.querySelector('.preview-close')?.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', click => {
    if (click.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (link.isConnected) link.focus({ preventScroll: true });
  });
  dialog.showModal();
  const content = dialog.querySelector<HTMLElement>('.preview-scroll');
  if (content && content.scrollHeight > content.clientHeight) content.tabIndex = 0;
}, true);

document.addEventListener('astro:before-preparation', () => {
  hidePreview();
  document.querySelector<HTMLDialogElement>('dialog.reference-preview[open]')?.close();
});
document.addEventListener('astro:before-swap', hidePreview);
