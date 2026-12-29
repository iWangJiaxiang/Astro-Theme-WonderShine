import { bindFeedScroll } from './home-feed-scroll';

function initCarousel(panel: HTMLElement) {
  const carousel = panel.querySelector<HTMLElement>('.home-carousel');
  if (!carousel) return;

  const slides = Array.from(carousel.querySelectorAll<HTMLAnchorElement>('.home-slide'));
  const scope = panel.closest<HTMLElement>('#body-wrap');
  let current = 0;
  function syncColor() {
    const color = slides[current].dataset.coverColor;
    if (color) scope?.style.setProperty('--home-cover-color', color);
  }
  syncColor();

  const controls = carousel.querySelector<HTMLElement>('.home-slide-controls');
  if (!controls) return;
  controls.hidden = false;
  const counter = controls.querySelector('span')!;
  const dots = controls.querySelectorAll<HTMLButtonElement>('[data-page]');
  const related = panel.querySelector<HTMLElement>('.home-related');

  // Each link and responsive picture is rendered once. Keep the original slide
  // order in the array even while some of the links are in the lower grid.
  const restoreSlides = () => {
    if (!related?.childElementCount) return;
    for (const slide of related.querySelectorAll<HTMLAnchorElement>('.home-slide')) {
      slide.hidden = true;
      slide.inert = true;
      controls.before(slide);
    }
  };

  const advance = (step: number) => {
    if (!step || controls.inert) return;
    restoreSlides();
    carousel.dataset.step = String(Math.sign(step));
    dots[current].setAttribute('aria-pressed', 'false');
    slides[current].inert = true;
    slides[current].hidden = true;
    current = (current + step + slides.length) % slides.length;
    dots[current].setAttribute('aria-pressed', 'true');
    slides[current].hidden = false;
    slides[current].inert = false;
    counter.textContent = `${current + 1} / ${slides.length}`;
    syncColor();
  };

  dots.forEach((dot, index) => dot.addEventListener('click', () => advance(index - current)));
  controls.querySelectorAll<HTMLButtonElement>('[data-step]').forEach(button => {
    button.addEventListener('click', () => advance(Number(button.dataset.step)));
  });

  let start: Touch | undefined;
  let suppressClickUntil = 0;
  carousel.addEventListener('touchstart', event => {
    start = event.touches.length === 1 ? event.touches[0] : undefined;
  }, { passive: true });
  carousel.addEventListener('touchcancel', () => {
    start = undefined;
  });
  carousel.addEventListener('touchend', event => {
    if (!start) return;
    const touch = event.changedTouches[0];
    const horizontal = touch.clientX - start.clientX;
    const vertical = touch.clientY - start.clientY;
    start = undefined;
    if (Math.abs(horizontal) > 48 && Math.abs(horizontal) > 1.5 * Math.abs(vertical)) {
      suppressClickUntil = performance.now() + 350;
      advance(horizontal < 0 ? 1 : -1);
    }
  }, { passive: true });
  carousel.addEventListener('click', event => {
    if (performance.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
  carousel.addEventListener('keydown', event => {
    if (controls.inert || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    event.preventDefault();
    const focusedSlide = slides[current] === document.activeElement;
    advance(event.key === 'ArrowRight' ? 1 : -1);
    if (focusedSlide) slides[current].focus({ preventScroll: true });
    else if (document.activeElement?.hasAttribute('data-page')) dots[current].focus();
  });

  return (expanded: boolean, transition?: Animation) => {
    controls.inert = expanded;
    if (!related) return;
    related.inert = !expanded;
    if (expanded) {
      if (related.childElementCount) return;
      const others = slides.filter((_, index) => index !== current).slice(0, Number(related.dataset.size));
      for (const slide of others) {
        related.append(slide);
        slide.hidden = false;
        slide.inert = false;
      }
    } else if (transition) {
      // Keep the cards visible during the closing animation, even if reversed.
      const finish = () => {
        if (related.inert) restoreSlides();
      };
      transition.finished.then(finish, finish);
    } else {
      restoreSlides();
    }
  };
}

function initHomeHighlights() {
  const panel = document.querySelector<HTMLElement>('[data-home-highlights]');
  if (!panel || panel.dataset.ready) return;
  panel.dataset.ready = 'true';
  const setCarouselExpanded = initCarousel(panel);
  const featured = panel.querySelector<HTMLElement>('.home-featured');
  const sidebar = panel.querySelector<HTMLElement>('.home-threads');
  if (!sidebar) return;
  const clip = sidebar.querySelector<HTMLElement>('.home-feed-clip');
  if (!clip) return;

  const list = clip.querySelector('ol')!;
  const footer = sidebar.querySelector<HTMLElement>('.home-feed-footer');
  const links = Array.from(list.querySelectorAll('a'));
  const hasExtraThreads = !!list.querySelector('[data-extra-thread]');
  const previews = Array.from(list.querySelectorAll<HTMLElement>('li:not([data-extra-thread]) .home-thread'));
  const desktop = matchMedia('(min-width: 769px)');
  const listeners = new AbortController();
  const { signal } = listeners;
  let expanded = false;
  let previousFeedTop = 0;

  const updateSpacing = () => {
    // Keep the timeline spacing stable when extra threads are revealed.
    const compact = previews.length >= 3 && previews.every(body => {
      const lineHeight = parseFloat(getComputedStyle(body).lineHeight);
      return body.getBoundingClientRect().height <= 3 * lineHeight + 0.5;
    });
    list.toggleAttribute('data-compact', compact);
  };

  const updateFade = () => {
    const remaining = list.offsetHeight - clip.clientHeight - clip.scrollTop;
    clip.toggleAttribute('data-overflow', remaining > 1);
    clip.toggleAttribute('data-scrolled', clip.scrollTop > 1);
  };

  const updateClip = () => {
    if (expanded) {
      const tabIndex = list.offsetHeight > clip.clientHeight ? 0 : -1;
      if (clip.tabIndex !== tabIndex) clip.tabIndex = tabIndex;
    } else {
      // Use the final height so closing the panel does not need to remeasure
      // every link on every frame. Short lists need no hint on their own.
      // On mobile the feed can be taller than the cover. Its minimum stays
      // at the collapsed height even while max-height is transitioning.
      const sidebarStyle = getComputedStyle(sidebar);
      const collapsedHeight = featured && !desktop.matches
        ? parseFloat(sidebarStyle.minHeight)
        : parseFloat(sidebarStyle.getPropertyValue('--feed-height'));
      const available = collapsedHeight - clip.offsetTop;
      if (footer) {
        const hasRelated = desktop.matches && !!setCarouselExpanded;
        footer.hidden = !hasRelated && !hasExtraThreads && list.offsetHeight <= available + 1;
      }
      const bottom = clip.getBoundingClientRect().top + available - (footer?.offsetHeight ?? 0);
      // Do not leave a strip of a link tappable just above the expand button.
      const firstClipped = links.findIndex(link => {
        const bounds = link.getBoundingClientRect();
        return bounds.height > 0 && bottom - bounds.top < Math.min(24, bounds.height);
      });
      links.forEach((link, index) => {
        const clipped = firstClipped !== -1 && index >= firstClipped;
        if (link.inert !== clipped) link.inert = clipped;
      });
      clip.removeAttribute('tabindex');
    }
    updateFade();
  };

  const observer = new ResizeObserver(entries => {
    const resizedList = entries.some(entry => entry.target === list);
    if (resizedList) updateSpacing();
    const resizedCover = !desktop.matches && entries.some(entry => entry.target === featured);
    if (expanded || resizedList || resizedCover) updateClip();
    else updateFade();
  });
  if (featured) observer.observe(featured);
  observer.observe(clip);
  observer.observe(list);
  desktop.addEventListener('change', updateClip, { signal });
  updateSpacing();
  updateClip();
  document.addEventListener('astro:before-swap', () => {
    listeners.abort();
    observer.disconnect();
  }, { once: true });

  // A fixed feed still needs clipping and focus management, but no gesture handlers.
  if (!footer) return;
  const headerMore = sidebar.querySelector<HTMLAnchorElement>('.home-threads-more');
  const more = footer.querySelector('a');
  const expand = footer.querySelector('button')!;
  const collapse = sidebar.querySelector<HTMLButtonElement>('.home-feed-collapse')!;

  const setExpanded = (open: boolean) => {
    if (expanded === open || (open && footer.hidden)) return;
    const focused = document.activeElement;
    const restoreFocus = focused && focused.matches(':focus-visible') && panel.contains(focused);
    expanded = open;
    previousFeedTop = 0;
    clip.scrollTop = 0;
    panel.toggleAttribute('data-closing', !open && hasExtraThreads);
    panel.toggleAttribute('data-expanded', open);
    if (headerMore) headerMore.hidden = open;
    collapse.hidden = !open;
    expand.hidden = open;
    if (more) more.hidden = !open;
    expand.setAttribute('aria-expanded', String(open));
    collapse.setAttribute('aria-expanded', String(open));

    const transition = sidebar.getAnimations().find(animation =>
      'transitionProperty' in animation && animation.transitionProperty === 'max-height'
    );
    panel.toggleAttribute('data-opening', open && !!transition);
    if (open) {
      for (const link of links) {
        if (link.inert) link.inert = false;
      }
    }
    const finish = () => {
      if (expanded !== open) return;
      panel.removeAttribute('data-opening');
      panel.removeAttribute('data-closing');
      updateClip();
    };
    setCarouselExpanded?.(open, transition);
    if (transition) {
      transition.finished.then(finish, finish);
      updateClip();
    } else {
      finish();
    }
    if (restoreFocus && (focused.closest('[hidden], [inert]') || (!open && clip.contains(focused)))) {
      const toggle = open ? collapse : expand;
      (footer.hidden ? headerMore : toggle)?.focus({ preventScroll: true });
    }
  };

  expand.addEventListener('click', () => setExpanded(true));
  collapse.addEventListener('click', () => setExpanded(false));
  clip.addEventListener('scroll', () => {
    const top = Math.max(0, clip.scrollTop);
    const reachedStart = previousFeedTop > 0.5 && top <= 0.5;
    previousFeedTop = top;
    if (expanded && reachedStart && window.scrollY <= 0.5) setExpanded(false);
    else updateFade();
  }, { passive: true });

  bindFeedScroll(panel, clip, footer, setExpanded, signal);
}

initHomeHighlights();
document.addEventListener('astro:page-load', initHomeHighlights);
