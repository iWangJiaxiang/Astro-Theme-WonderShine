// A classic script runs before the first paint, including the native connection screen.
(() => {
  // Keep the opening message readable while the application bundle loads.
  let language = (navigator.languages || [navigator.language]).find(value => /^(zh|en)\b/i.test(value));
  try {
    const saved = localStorage.getItem('studio-language');
    if (saved === 'en' || saved === 'zh-CN') language = saved;
  } catch { /* Storage is optional. */ }
  document.documentElement.lang = language?.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en';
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
