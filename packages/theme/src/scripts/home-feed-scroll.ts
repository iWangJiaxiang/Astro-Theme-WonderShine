interface FeedTouch {
  x: number;
  y: number;
  previousY: number;
  previousTime: number;
  speed: number;
  atStart: boolean;
  consumed: boolean;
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
  let previousPageTop = window.scrollY;
  let fractionalPixels = 0;
  let momentumFrame = 0;

  // The panel can open at page offset zero. Only a return to zero should close it.
  window.addEventListener('scroll', () => {
    const top = Math.max(0, window.scrollY);
    if (previousPageTop > 0.5 && top <= 0.5) setExpanded(false);
    previousPageTop = top;
  }, passive);

  document.querySelectorAll('#site-name, #page-name-text, #nav-totop button, #go-up').forEach(button => {
    button.addEventListener('click', () => {
      if (window.scrollY <= 0) setExpanded(false);
    }, { signal });
  });

  // Give the page the unused part of this very input, including the last
  // fraction of a touchpad tick. Native nested scrolling can lose that part.
  function scrollDown(pixels: number) {
    const distance = pixels + fractionalPixels;
    const wholePixels = Math.floor(distance);
    fractionalPixels = distance - wholePixels;
    if (!wholePixels) return;

    const remaining = Math.max(0, clip.scrollHeight - clip.clientHeight - clip.scrollTop);
    const listDistance = Math.min(remaining, wholePixels);
    if (listDistance > 0) clip.scrollTop += listDistance;
    const pageDistance = wholePixels - listDistance;
    if (pageDistance > 0) window.scrollBy({ top: pageDistance, behavior: 'instant' });
  }

  let lastWheelTime = -Infinity;
  let wheelDirection = 0;
  let wheelDistance = 0;
  let lastOpeningDelta = 0;
  sidebar.addEventListener('wheel', event => {
    if (event.ctrlKey || !event.cancelable || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    cancelAnimationFrame(momentumFrame);
    const direction = Math.sign(event.deltaY);
    if (event.timeStamp - lastWheelTime > 160 || direction !== wheelDirection) {
      wheelDistance = 0;
      lastOpeningDelta = 0;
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
      if (clip.scrollTop > 0 && clip.contains(event.target as Node)) return;
      event.preventDefault();
      if (clip.scrollTop > 0) clip.scrollTop -= pixels;
      else setExpanded(false);
      return;
    }

    if (!expanded) {
      if (footer.hidden) return;
      event.preventDefault();
      wheelDistance += pixels;
      if (wheelDistance >= 20) {
        lastOpeningDelta = pixels;
        setExpanded(true);
      }
      return;
    }

    // Only suppress a decaying tail. Steady wheel ticks must work without a
    // pause or pointer movement as soon as the opening transition finishes.
    if (panel.hasAttribute('data-opening') || pixels < lastOpeningDelta) {
      event.preventDefault();
      lastOpeningDelta = pixels;
      return;
    }
    lastOpeningDelta = 0;

    // Once the feed is at the bottom, leave page scrolling to the browser.
    // scrollTop can be fractional even though the two heights are rounded.
    if (clip.scrollHeight - clip.clientHeight - clip.scrollTop <= 0.5) return;
    event.preventDefault();
    scrollDown(pixels);
  }, { passive: false, signal });

  // An upward gesture at the page boundary generates no native scroll event.
  window.addEventListener('wheel', event => {
    if (!panel.hasAttribute('data-expanded') || window.scrollY > 0 || event.ctrlKey) return;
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
      if (panel.hasAttribute('data-expanded') && window.scrollY <= 0) pageTouchY = touch.clientY;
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
      atStart: clip.scrollTop <= 0,
      consumed: panel.hasAttribute('data-opening'),
    };
  }, passive);

  // Only intercept gestures in the feed. Keep page scrolling and pinch zoom native.
  sidebar.addEventListener('touchmove', event => {
    if (!gesture || event.touches.length !== 1 || !event.cancelable) return;
    if (gesture.consumed) {
      event.preventDefault();
      return;
    }
    const touch = event.touches[0];
    const vertical = gesture.y - touch.clientY;
    const horizontal = gesture.x - touch.clientX;
    if (Math.abs(horizontal) > Math.abs(vertical)) return;

    const expanded = panel.hasAttribute('data-expanded');
    if (expanded && vertical > 0) {
      event.preventDefault();
      const delta = gesture.previousY - touch.clientY;
      const elapsed = Math.max(1, event.timeStamp - gesture.previousTime);
      gesture.previousY = touch.clientY;
      gesture.previousTime = event.timeStamp;
      gesture.speed = delta / elapsed;
      if (delta > 0) scrollDown(delta);
      else clip.scrollTop += delta;
      return;
    }
    if ((!expanded && vertical > 0) || (expanded && gesture.atStart && vertical < 0)) {
      event.preventDefault();
      if (Math.abs(vertical) > 32) {
        gesture.consumed = true;
        setExpanded(!expanded);
      }
    }
  }, { passive: false, signal });

  window.addEventListener('touchcancel', () => {
    gesture = undefined;
    pageTouchY = undefined;
  }, passive);
  window.addEventListener('touchend', event => {
    if (pageTouchY !== undefined && event.changedTouches[0].clientY - pageTouchY > 32 && window.scrollY <= 0) {
      setExpanded(false);
    }
    const finished = gesture;
    gesture = undefined;
    pageTouchY = undefined;
    if (!finished || finished.consumed || finished.speed <= 0.1 || reducedMotion.matches) return;
    if (event.timeStamp - finished.previousTime > 80) return;

    let speed = Math.min(finished.speed, 3);
    let previousTime = performance.now();
    function coast(now: number) {
      if (!panel.hasAttribute('data-expanded')) return;
      const elapsed = Math.min(32, Math.max(0, now - previousTime));
      previousTime = now;
      scrollDown(speed * elapsed);
      speed *= Math.exp(-elapsed / 210);
      if (speed > 0.04) momentumFrame = requestAnimationFrame(coast);
    }
    momentumFrame = requestAnimationFrame(coast);
  }, passive);
  signal.addEventListener('abort', () => cancelAnimationFrame(momentumFrame), { once: true });

  document.addEventListener('keydown', event => {
    if (!panel.hasAttribute('data-expanded') || event.defaultPrevented) return;
    if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], dialog')) return;
    if (event.key === 'Escape' || event.key === 'Home' || (event.metaKey && event.key === 'ArrowUp')) {
      setExpanded(false);
      return;
    }
    const upward = event.key === 'PageUp' || event.key === 'ArrowUp' || (event.key === ' ' && event.shiftKey);
    if (!upward || (clip.contains(event.target as Node) && clip.scrollTop > 0)) return;
    if (window.scrollY <= 0) setExpanded(false);
  }, { signal });
}
