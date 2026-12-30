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
    if (body?.dataset.language) document.documentElement.lang = document.body.dataset.displayLanguage || body.dataset.language;
    document.querySelectorAll('[data-copy-thread]').forEach(button => {
      if (!window.btf?.copyText) return;
      button.hidden = false;
      button.onclick = async () => {
        const copied = await window.btf.copyText(new URL(button.dataset.copyThread, location.href).href);
        window.btf.snackbarShow(copied ? GLOBAL_CONFIG.copy.success : GLOBAL_CONFIG.copy.failed);
      };
    });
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
