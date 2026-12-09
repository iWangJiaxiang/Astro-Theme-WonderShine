(() => {
    const container = document.getElementById('waline-wrap');
    if (!container) return;

    async function loadWaline() {
        const source = GLOBAL_CONFIG.source.waline;
        if (!window.Waline) await getScript(source.js);
        if (!container.isConnected) return;
        window.walineInstance = window.Waline.init({
            el: container,
            serverURL: source.serverURL,
            pageview: false,
            dark: 'html[data-theme="dark"]',
            path: location.pathname.replace(/\/page\/\d+\/?$/, ''),
            comment: false,
            lang: GLOBAL_CONFIG.language,
            locale: source.locale || undefined,
        });
    }

    if (GLOBAL_CONFIG.source.comments.lazyload) btf.loadComment(container, loadWaline);
    else void loadWaline();
})();
