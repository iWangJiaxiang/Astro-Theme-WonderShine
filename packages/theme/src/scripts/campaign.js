// Run before any analytics snippet, including on Astro's client-side page swaps.
(() => {
  const { aliases, restore } = document.currentScript.dataset;
  const normalized = new URL(location.href);
  const params = normalized.searchParams;
  for (const [field, alias] of Object.entries(JSON.parse(aliases))) {
    if (!alias || alias === field || !params.has(alias)) continue;
    // Keep the first populated standard value. Never publish two competing values.
    const value = params.getAll(field).find(Boolean) || params.getAll(alias).find(Boolean) || '';
    params.set(field, value);
    params.delete(alias);
  }

  if (restore && normalized.href !== location.href) {
    try {
      history.replaceState(history.state, '', normalized.href);
    } catch {
      // Sandboxed browsers can still pass the normalized URL to a tracker.
    }
  }

  const campaign = {
    original: location.href,
    url: normalized.href,
    utm: Object.fromEntries([...params].filter(([key]) => key.startsWith('utm_'))),
  };
  window.wondershineCampaign = campaign;
  // Give inline and deferred snippets a chance to subscribe during the first page load.
  const notify = () => window.dispatchEvent(new CustomEvent('wondershine:campaign', { detail: campaign }));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', notify, { once: true });
  else notify();
})();
