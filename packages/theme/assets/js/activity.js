// Older bookmarks stored the filter and page in the query string.
function resolveLegacyLocation(root) {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('type') && !url.searchParams.has('page')) return;
  const views = JSON.parse(root.dataset.activityViews);
  const kind = url.searchParams.get('type');
  const current = views.find(view => view.kind !== 'all' && url.pathname.startsWith(new URL(view.base, url).pathname));
  const target = kind ? views.find(view => view.kind === kind) || views[0] : current || views[0];
  const rawPage = url.searchParams.get('page') || '1';
  const requested = /^\d+$/.test(rawPage) ? Number(rawPage) : 1;
  const page = Math.min(target.pages, Math.max(1, Number.isSafeInteger(requested) ? requested : 1));
  url.pathname = page === 1 ? target.base : `${target.base}${root.dataset.paginatePath}/${page}/`;
  url.searchParams.delete('type');
  url.searchParams.delete('page');
  return url;
}

if (typeof document !== 'undefined') {
  const updateOverflow = node => {
    node.classList.toggle('is-overflowing', node.clientWidth > 0 &&
      (node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1));
  };
  const overflowObserver = typeof ResizeObserver === 'undefined' ? null :
    new ResizeObserver(entries => entries.forEach(entry => updateOverflow(entry.target)));
  const initialize = () => {
    overflowObserver?.disconnect();
    const body = document.getElementById('body-wrap');
    if (body?.dataset.language) document.documentElement.lang = body.dataset.language;
    const root = document.querySelector('[data-activity-views]');
    const destination = root && resolveLegacyLocation(root);
    if (destination) {
      window.location.replace(destination.href);
      return;
    }
    document.querySelectorAll('[data-overflow-fade]').forEach(node => {
      updateOverflow(node);
      overflowObserver?.observe(node);
    });
  };
  document.addEventListener('DOMContentLoaded', initialize);
  document.addEventListener('pjax:complete', initialize);
  document.addEventListener('astro:page-load', initialize);
  if (document.readyState !== 'loading') initialize();
  document.fonts?.ready.then(() => document.querySelectorAll('[data-overflow-fade]').forEach(updateOverflow));
}
