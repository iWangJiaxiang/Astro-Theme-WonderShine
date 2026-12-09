(() => {
    const container = document.getElementById('artalk-wrap');
    if (!container) return;

    async function loadArtalk() {
        const source = GLOBAL_CONFIG.source.artalk;
        if (!window.Artalk) {
            await Promise.all([getCSS(source.css), getScript(source.js)]);
        }
        if (!container.isConnected) return;
        window.artalkItem = window.Artalk.init({
            el: container,
            server: source.artalkUrl,
            site: source.siteName,
            pageKey: location.pathname.replace(/\/page\/\d+\/?$/, ''),
            darkMode: document.documentElement.dataset.theme === 'dark',
            countEl: '#ArtalkCount',
        });
    }

    if (GLOBAL_CONFIG.source.comments.lazyload) btf.loadComment(container, loadArtalk);
    else void loadArtalk();
})();
