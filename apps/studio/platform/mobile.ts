import { appPlatform } from './app-platform';

/** Track the visible viewport for overlays and keyboard-aware layouts. */
export function installMobileShell(native = true): () => void {
  const platform = appPlatform();
  const mobile = platform !== 'desktop';
  const root = document.documentElement;
  if (native && mobile) {
    root.dataset.nativeMobile = 'true';
    root.dataset.nativePlatform = platform;
  } else if (native && navigator.platform.startsWith('Mac')) {
    root.dataset.nativePlatform = 'macos';
  } else if (native && navigator.platform.startsWith('Linux')) {
    root.dataset.nativePlatform = 'linux';
  }
  let systemFont: HTMLSpanElement | undefined;
  let fontObserver: ResizeObserver | undefined;
  if (root.dataset.nativePlatform === 'ios' && CSS.supports('font', '-apple-system-body')) {
    // WebKit exposes the user's Dynamic Type body size through this system font.
    systemFont = document.createElement('span');
    systemFont.className = 'native-system-font';
    systemFont.setAttribute('aria-hidden', 'true');
    document.body.append(systemFont);
    const updateFont = () => {
      const size = parseFloat(getComputedStyle(systemFont!).fontSize);
      if (size > 0) root.style.setProperty('--native-text-scale', (Math.max(1, size / 17) * 100) + '%');
    };
    updateFont();
    fontObserver = new ResizeObserver(updateFont);
    fontObserver.observe(systemFont);
  }
  // Keyboard navigation keeps its focus ring. A dialog or route that moves
  // focus after a tap should not paint an unrelated control as selected.
  let pointerTarget: EventTarget | null = null;
  let keyboard = false;
  let automatic: HTMLElement | null = null;
  const clearRing = () => { automatic?.removeAttribute('data-auto-focus'); automatic = null; };
  const onPointer = (event: PointerEvent) => { keyboard = false; pointerTarget = event.target; clearRing(); };
  const onKey = () => { keyboard = true; pointerTarget = null; clearRing(); };
  const onFocus = (event: FocusEvent) => {
    clearRing();
    if (keyboard || !(event.target instanceof HTMLElement) || pointerTarget instanceof Node && event.target.contains(pointerTarget)) return;
    automatic = event.target;
    automatic.setAttribute('data-auto-focus', '');
  };
  document.addEventListener('pointerdown', onPointer, true);
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('focusin', onFocus, true);
  const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  const previous = viewport?.content;
  const nativeMobile = native && mobile;
  const preventGestureZoom = (event: Event) => event.preventDefault();
  if (nativeMobile && viewport) {
    viewport.content = 'width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover';
  }
  // WebKit can allow pinch gestures even when the viewport requests a fixed scale.
  if (nativeMobile && platform === 'ios') {
    document.addEventListener('gesturestart', preventGestureZoom, { capture: true, passive: false });
  }
  const update = () => {
    const view = window.visualViewport;
    const layoutHeight = root.clientHeight;
    const visibleHeight = view?.height ?? innerHeight;
    const visibleTop = view?.offsetTop ?? 0;
    // A system accessory row can shorten the visual viewport even with a
    // hardware keyboard. Leave the system's pan separate from its height.
    const viewportInset = Math.max(0, layoutHeight - visibleHeight);
    if (root.dataset.nativePlatform === 'ios') {
      root.style.setProperty('--native-layout-height', `${layoutHeight}px`);
    }
    root.style.setProperty('--native-visible-height', `${visibleHeight}px`);
    root.style.setProperty('--native-visible-top', `${visibleTop}px`);
    root.style.setProperty('--native-viewport-inset', `${viewportInset}px`);
    root.style.setProperty('--studio-visible-width', `${view?.width ?? innerWidth}px`);
    root.style.setProperty('--studio-visible-left', `${view?.offsetLeft ?? 0}px`);
    root.toggleAttribute('data-compact-viewport', visibleHeight < 360);
    root.toggleAttribute('data-occluded-viewport', viewportInset > 1);
  };
  window.visualViewport?.addEventListener('resize', update);
  window.visualViewport?.addEventListener('scroll', update);
  window.addEventListener('resize', update);
  update();
  return () => {
    clearRing();
    fontObserver?.disconnect();
    systemFont?.remove();
    root.style.removeProperty('--native-text-scale');
    document.removeEventListener('pointerdown', onPointer, true);
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('focusin', onFocus, true);
    delete root.dataset.nativeMobile;
    delete root.dataset.nativePlatform;
    root.removeAttribute('data-compact-viewport');
    root.removeAttribute('data-occluded-viewport');
    if (viewport && previous !== undefined) viewport.content = previous;
    document.removeEventListener('gesturestart', preventGestureZoom, true);
    window.visualViewport?.removeEventListener('resize', update);
    window.visualViewport?.removeEventListener('scroll', update);
    window.removeEventListener('resize', update);
    root.style.removeProperty('--native-layout-height');
    root.style.removeProperty('--native-visible-height');
    root.style.removeProperty('--native-visible-top');
    root.style.removeProperty('--native-viewport-inset');
    root.style.removeProperty('--studio-visible-width');
    root.style.removeProperty('--studio-visible-left');
  };
}
