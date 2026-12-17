interface FeedTouch {
  x: number;
  y: number;
  previousY: number;
  previousTime: number;
  speed: number;
  canExpand: boolean;
}

export function bindFeedScroll(
  panel: HTMLElement,
  clip: HTMLElement,
  footer: HTMLElement,
  setExpanded: (expanded: boolean) => void,
  signal: AbortSignal,
) {
  const sidebar = clip.parentElement!;
  const passive = { passive: true, signal };
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const pageAtTop = () => window.scrollY <= 0.5;
  let wasAtTop = pageAtTop();
  let fractionalPixels = 0;
  let momentumFrame = 0;

  // The panel can open at page offset zero. Only a return to zero should close it.
  window.addEventListener('scroll', () => {
    const atTop = pageAtTop();
    if (atTop && !wasAtTop) setExpanded(false);
    wasAtTop = atTop;
  }, passive);

  document.querySelectorAll('#site-name, #page-name-text, #nav-totop button, #go-up').forEach(button => {
    button.addEventListener('click', () => {
      if (pageAtTop()) setExpanded(false);
    }, { signal });
  });

  // Scroll down through the feed first. On the way back, return the page
  // to the top before consuming any upward movement inside the feed.
  function scrollFeed(pixels: number) {
    const distance = pixels + fractionalPixels;
    const wholePixels = Math.trunc(distance);
    fractionalPixels = distance - wholePixels;
    if (!wholePixels) return;
    if (wholePixels < 0) {
      if (!pageAtTop()) window.scrollBy({ top: wholePixels, behavior: 'instant' });
      else clip.scrollTop += wholePixels;
      return;
    }

    const remaining = Math.max(0, clip.scrollHeight - clip.clientHeight - clip.scrollTop);
    const listDistance = Math.min(remaining, wholePixels);
    if (listDistance > 0) clip.scrollTop += listDistance;
    const pageDistance = wholePixels - listDistance;
    if (pageDistance > 0) window.scrollBy({ top: pageDistance, behavior: 'instant' });
  }

  const wheelPauseMs = 160;
  const wheelNoisePixels = 2;
  let lastWheelTime = -Infinity;
  let wheelDirection = 0;
  let wheelDistance = 0;
  let openingWheel: { peak: number; low: number; lastDropTime: number } | undefined;
  sidebar.addEventListener('wheel', event => {
    if (event.ctrlKey || !event.cancelable || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    cancelAnimationFrame(momentumFrame);
    const direction = Math.sign(event.deltaY);
    if (event.timeStamp - lastWheelTime > wheelPauseMs || direction !== wheelDirection) {
      wheelDistance = 0;
      openingWheel = undefined;
      fractionalPixels = 0;
    }
    lastWheelTime = event.timeStamp;
    wheelDirection = direction;

    let pixels = Math.abs(event.deltaY);
    if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) pixels *= 18;
    if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) pixels *= clip.clientHeight;

    const expanded = panel.hasAttribute('data-expanded');
    if (direction < 0) {
      if (!expanded) return;
      event.preventDefault();
      if (pageAtTop() && clip.scrollTop <= 0.5) setExpanded(false);
      else scrollFeed(-pixels);
      return;
    }

    if (!expanded) {
      if (footer.hidden) return;
      event.preventDefault();
      wheelDistance += pixels;
      if (wheelDistance >= 20) {
        wheelDistance = 0;
        fractionalPixels = 0;
        openingWheel = { peak: pixels, low: pixels, lastDropTime: event.timeStamp };
        setExpanded(true);
      }
      return;
    }

    // Trackpad inertia can repeat or rebound slightly as it fades. Resume on
    // renewed acceleration or sustained input at a slower pace. A wheel that
    // never slowed down can continue as soon as the transition finishes.
    if (openingWheel && pixels < openingWheel.peak) {
      if (pixels < openingWheel.low) {
        openingWheel.low = pixels;
        openingWheel.lastDropTime = event.timeStamp;
      }
      const accelerating = pixels - openingWheel.low > Math.max(wheelNoisePixels, openingWheel.low / 2);
      const steady = pixels > wheelNoisePixels && event.timeStamp - openingWheel.lastDropTime >= wheelPauseMs;
      if (!accelerating && !steady) {
        event.preventDefault();
        return;
      }
    }
    if (panel.hasAttribute('data-opening')) {
      event.preventDefault();
      openingWheel = { peak: pixels, low: pixels, lastDropTime: event.timeStamp };
      return;
    }
    openingWheel = undefined;

    // Once the feed is at the bottom, leave page scrolling to the browser.
    // scrollTop can be fractional even though the two heights are rounded.
    if (clip.scrollHeight - clip.clientHeight - clip.scrollTop <= 0.5) return;
    event.preventDefault();
    scrollFeed(pixels);
  }, { passive: false, signal });

  // An upward gesture at the page boundary generates no native scroll event.
  window.addEventListener('wheel', event => {
    if (!panel.hasAttribute('data-expanded') || !pageAtTop() || event.ctrlKey) return;
    if (event.target instanceof Element && event.target.closest('dialog')) return;
    if (event.deltaY < -Math.abs(event.deltaX) && !sidebar.contains(event.target as Node)) setExpanded(false);
  }, passive);

  let gesture: FeedTouch | undefined;
  let pageTouchY: number | undefined;
  window.addEventListener('touchstart', event => {
    cancelAnimationFrame(momentumFrame);
    gesture = undefined;
    pageTouchY = undefined;
    if (event.touches.length !== 1) return;
    if (event.target instanceof Element && event.target.closest('dialog')) return;
    const touch = event.touches[0];
    if (!sidebar.contains(event.target as Node)) {
      if (panel.hasAttribute('data-expanded') && pageAtTop()) pageTouchY = touch.clientY;
      return;
    }
    if (footer.hidden) return;
    fractionalPixels = 0;
    gesture = {
      x: touch.clientX,
      y: touch.clientY,
      previousY: touch.clientY,
      previousTime: event.timeStamp,
      speed: 0,
      canExpand: !panel.hasAttribute('data-expanded'),
    };
  }, passive);

  // Only intercept gestures in the feed. Keep page scrolling and pinch zoom native.
  sidebar.addEventListener('touchmove', event => {
    if (!gesture || event.touches.length !== 1 || !event.cancelable) return;
    const expanded = panel.hasAttribute('data-expanded');
    // Returning to the top can collapse the feed before the finger lifts.
    if (!expanded && !gesture.canExpand) {
      event.preventDefault();
      return;
    }
    const touch = event.touches[0];
    const vertical = gesture.y - touch.clientY;
    const horizontal = gesture.x - touch.clientX;
    if (Math.abs(horizontal) > Math.abs(vertical)) return;

    // Keep the finger position current without carrying distance or velocity
    // across the transition. A continuing swipe can then scroll normally.
    if ((!expanded && vertical > 0) || panel.hasAttribute('data-opening')) {
      event.preventDefault();
      gesture.previousY = touch.clientY;
      gesture.previousTime = event.timeStamp;
      gesture.speed = 0;
      if (!expanded && vertical > 32) {
        gesture.canExpand = false;
        setExpanded(true);
      }
      return;
    }
    if (!expanded) return;
    event.preventDefault();
    const delta = gesture.previousY - touch.clientY;
    const elapsed = Math.max(1, event.timeStamp - gesture.previousTime);
    gesture.previousY = touch.clientY;
    gesture.previousTime = event.timeStamp;
    if (delta < 0 && pageAtTop() && clip.scrollTop <= 0.5) {
      gesture.speed = 0;
      if (vertical < -32) setExpanded(false);
      return;
    }
    gesture.speed = delta / elapsed;
    scrollFeed(delta);
  }, { passive: false, signal });

  window.addEventListener('touchcancel', () => {
    gesture = undefined;
    pageTouchY = undefined;
  }, passive);
  window.addEventListener('touchend', event => {
    if (pageTouchY !== undefined && event.changedTouches[0].clientY - pageTouchY > 32 && pageAtTop()) {
      setExpanded(false);
    }
    const finished = gesture;
    gesture = undefined;
    pageTouchY = undefined;
    if (!finished || !panel.hasAttribute('data-expanded') || Math.abs(finished.speed) <= 0.1 || reducedMotion.matches) return;
    if (event.timeStamp - finished.previousTime > 80) return;

    let speed = Math.max(-3, Math.min(finished.speed, 3));
    let previousTime = performance.now();
    function coast(now: number) {
      if (!panel.hasAttribute('data-expanded')) return;
      const elapsed = Math.min(32, Math.max(0, now - previousTime));
      previousTime = now;
      scrollFeed(speed * elapsed);
      speed *= Math.exp(-elapsed / 210);
      if (Math.abs(speed) > 0.04) momentumFrame = requestAnimationFrame(coast);
    }
    momentumFrame = requestAnimationFrame(coast);
  }, passive);
  signal.addEventListener('abort', () => cancelAnimationFrame(momentumFrame), { once: true });

  document.addEventListener('keydown', event => {
    if (!panel.hasAttribute('data-expanded') || event.defaultPrevented) return;
    if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], dialog')) return;
    if (event.key === 'Escape') {
      setExpanded(false);
      return;
    }
    const goToTop = event.key === 'Home' || (event.metaKey && event.key === 'ArrowUp');
    const upward = event.key === 'PageUp' || event.key === 'ArrowUp' || (event.key === ' ' && event.shiftKey);
    if (!goToTop && !upward) return;
    const insideFeed = clip.contains(event.target as Node);
    if (pageAtTop()) {
      if (goToTop || !insideFeed || clip.scrollTop <= 0.5) setExpanded(false);
      return;
    }

    // With focus in a long list, the browser would scroll only that list.
    if (!insideFeed) return;
    event.preventDefault();
    cancelAnimationFrame(momentumFrame);
    if (goToTop) {
      window.scrollTo({ top: 0 });
    } else {
      const step = event.key === 'ArrowUp' ? 40 : window.innerHeight;
      window.scrollBy({ top: -step, behavior: 'instant' });
    }
  }, { signal });
}
