(() => {
    const page = document.getElementById('post-comment');
    const container = document.getElementById('twikoo-wrap');
    if (!container || !page) return
    const commentPath = page.dataset.commentPath || location.pathname.replace(/\/page\/\d$/, "");
    const init = () => {
        if (!page.isConnected) return;
        return twikoo.init({
            el: '#twikoo-wrap',
            envId: GLOBAL_CONFIG.source.twikoo.twikooUrl,
            lang: document.documentElement.lang,
            path: commentPath,
            onCommentLoaded: function () {
                if (!page.isConnected) return;
                const anonymous = page.querySelector('[data-visitor-mail]');
                if (anonymous) anonymous.disabled = false;
                page.dispatchEvent(new Event('twikoo:loaded'));
                typeof hljs === 'object' && hljs.highlightAll()
                typeof Prism === 'object' && Prism.highlightAllUnder(page)
            }
        })
    }

    const getCount = () => {
        twikoo.getCommentsCount({
            envId: GLOBAL_CONFIG.source.twikoo.twikooUrl,
            urls: [commentPath],
            includeReply: true
        }).then(function (res) {
            if (page.isConnected && res[0]) {
                const count = document.getElementById('twikoo-count');
                if (count) count.innerText = res[0].count;
            }
        }).catch(function (err) {
        });
    }

    let started = false;
    const loadTwikoo = async () => {
        if (started || !page.isConnected) return;
        started = true;
        try {
            if (typeof twikoo !== 'object') await getScript(GLOBAL_CONFIG.source.twikoo.js);
            if (!page.isConnected) return;
            await init();
            if (page.isConnected) getCount();
        } catch {
            if (!page.isConnected) return;
            container.textContent = document.documentElement.lang.startsWith('zh')
                ? '暂时无法加载评论' : 'Comments are temporarily unavailable';
            container.setAttribute('role', 'status');
        }
    }

    const barrage = document.querySelector?.('.comment-barrage');
    if (barrage) page.addEventListener('twikoo:request', loadTwikoo, {once: true});
    if (barrage && !barrage.hidden) void loadTwikoo();
    else if (GLOBAL_CONFIG.source.comments.lazyload) btf.loadComment(container, loadTwikoo);
    else void loadTwikoo();
})();
