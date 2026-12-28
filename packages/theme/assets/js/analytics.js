// Custom scripts decide which events to send and where. This module only notifies local listeners.
let page;
let previousUrl = document.referrer;
let seen = new Set();
let observer;
let overlayObserver;

function notify(name, data) {
  const detail = { ...page.context, name, data };
  window.dispatchEvent(new CustomEvent('wondershine:analytics', { detail }));
}

function mayObserve() {
  if (document.visibilityState !== 'visible') return false;
  const box = document.getElementById('loading-box');
  if (!box || box.hidden) return true;
  const background = box.querySelector('.loading-bg');
  return box.classList.contains('loaded') && (!background || getComputedStyle(background).visibility === 'hidden');
}

function observeCards() {
  observer?.disconnect();
  const visit = page;
  if (!visit?.enabled || !visit.surface || !mayObserve() || !window.IntersectionObserver) return;
  observer = new IntersectionObserver((entries, active) => {
    if (observer !== active || visit !== page || !mayObserve()) return;
    for (const { target, intersectionRect } of entries) {
      if (!target.isConnected || !intersectionRect.width || !intersectionRect.height) continue;
      const id = target.dataset.threadId;
      active.unobserve(target);
      if (id && !seen.has(id)) {
        seen.add(id);
        notify('thread_impression', { thread_id: id, surface: visit.surface, lang: visit.lang });
      }
    }
  }, { threshold: [0, 1e-10] });
  for (const card of document.querySelectorAll('[data-thread-surface] [data-thread-id]')) {
    if (!seen.has(card.dataset.threadId)) observer.observe(card);
  }
}

function mount() {
  if (page?.body === document.body) return;
  const enabled = !!document.querySelector('script[data-analytics-events]');
  const surface = document.querySelector('[data-thread-surface]')?.dataset.threadSurface;
  // Timeline filters use a real Astro swap with a different query on the same path.
  if (surface !== 'timeline' || page?.path !== location.pathname) seen = new Set();
  // Normalize only the tracking URL. The visitor can keep using the published aliases.
  const campaign = window.wondershineCampaign;
  const url = campaign?.original === location.href ? campaign.url : location.href;
  const context = { url, title: document.title, referrer: previousUrl };
  page = {
    body: document.body,
    path: location.pathname,
    lang: document.documentElement.lang,
    surface,
    context,
    enabled,
  };
  previousUrl = url;
  observer?.disconnect();
  overlayObserver?.disconnect();
  if (!enabled) return;
  notify('pageview');
  observeCards();
  const box = document.getElementById('loading-box');
  if (surface && box) {
    overlayObserver = new MutationObserver(observeCards);
    overlayObserver.observe(box, { attributes: true, attributeFilter: ['hidden', 'class'] });
  }
}

document.addEventListener('astro:before-swap', () => {
  observer?.disconnect();
  overlayObserver?.disconnect();
});
document.addEventListener('astro:page-load', mount);
document.addEventListener('visibilitychange', observeCards);
document.addEventListener('transitionend', event => {
  if (event.target.matches?.('#loading-box .loading-bg') && event.propertyName === 'visibility') observeCards();
});
mount();
