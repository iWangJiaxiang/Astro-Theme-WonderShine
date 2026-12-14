// A classic script runs before the first paint, including the native connection screen.
(() => {
  let scheme;
  try {
    const stored = localStorage.getItem('studio-appearance');
    const override = stored === null ? localStorage.getItem('studio-theme') : JSON.parse(stored)?.['extra.style.color_scheme'];
    if (override === 'dark' || override === 'light' || override === 'system') scheme = override;
    if (stored === null && (scheme === 'light' || scheme === 'dark')) {
      localStorage.setItem('studio-appearance', JSON.stringify({ 'extra.style.color_scheme': scheme }));
    }
    localStorage.removeItem('studio-theme');
    localStorage.removeItem('studio-site-scheme');
  } catch { /* The system preference also works without storage. */ }
  document.documentElement.dataset.theme = scheme === 'dark' || (scheme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
})();
