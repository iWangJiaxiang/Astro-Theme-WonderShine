function runPostAbstract() {
    const container = document.getElementById('abstract-container');
    const output = document.getElementById('abstract-content');
    const article = document.querySelector('#post #article-container');
    if (!container?.dataset.labels || !output || !article) return;

    const settings = GLOBAL_CONFIG.source.postAi;
    const labels = JSON.parse(container.dataset.labels);
    const refresh = container.querySelector('#abstract-refresh');
    const toggle = container.querySelector('#abstract-toggle');
    const tag = container.querySelector('#abstract-tag');
    const summary = Array.from(output.childNodes);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let useTianli = settings.modeName === 'tianli';
    let request;
    let observer;
    let timer;

    function stop() {
        clearTimeout(timer);
        observer?.disconnect();
        observer = undefined;
        request?.abort();
        request = undefined;
    }

    function typeMessage(nodes) {
        stop();
        output.replaceChildren(...nodes);
        const text = output.innerText;
        if (!text || reducedMotion.matches || !window.IntersectionObserver) return;

        // Keep the complete message in the layout and accessibility tree.
        // Only the visible copy changes, so the article and its TOC stay put.
        const source = document.createElement('span');
        source.className = 'abstract-source';
        source.append(...nodes);
        const typing = document.createElement('span');
        typing.className = 'abstract-typing';
        typing.setAttribute('aria-hidden', 'true');
        const visibleText = document.createTextNode('');
        typing.append(visibleText);
        output.replaceChildren(source, typing);

        const characters = Array.from(text);
        let position = 0;
        function reveal() {
            if (position === characters.length || reducedMotion.matches) {
                stop();
                output.replaceChildren(...nodes);
                return;
            }
            const character = characters[position++];
            visibleText.appendData(character);
            timer = setTimeout(reveal, /[,.，。!?！？]/.test(character) ? 150 : 20);
        }

        observer = new IntersectionObserver(([entry], current) => {
            if (current !== observer) return;
            clearTimeout(timer);
            if (entry.isIntersecting) timer = setTimeout(reveal, position ? 20 : 200);
        });
        observer.observe(output);
    }

    function introduce() {
        typeMessage([document.createTextNode(useTianli ? labels.tianli_intro : labels.intro)]);
    }

    function showFallback() {
        stop();
        output.replaceChildren(labels.failed, document.createElement('br'), ...summary);
    }

    async function generate() {
        if (!useTianli) {
            typeMessage(summary);
            return;
        }
        if (!settings.keys || settings.keys === 'xxxx') {
            showFallback();
            return;
        }
        if (!labels.confirm || !window.confirm(labels.confirm)) return;

        stop();
        const current = new AbortController();
        request = current;
        timer = setTimeout(showFallback, 15000);
        output.textContent = labels.loading;
        try {
            if (typeof window.requestTianliSummary !== 'function') {
                await window.getScript('/js/abstract/tianli.js');
                if (request !== current || !container.isConnected) return;
            }
            const text = await window.requestTianliSummary(article, settings, current.signal);
            // The user may have switched modes, opened another page or started a new request.
            if (request !== current || !container.isConnected) return;
            request = undefined;
            typeMessage([document.createTextNode(text)]);
        } catch {
            if (request === current) showFallback();
        }
    }

    function recommend() {
        stop();
        let links = document.querySelectorAll('.relatedPosts-list a');
        const related = links.length > 0;
        if (!related) links = document.querySelectorAll('.card-recent-post .aside-list-item a.title');

        const list = document.createElement('div');
        list.className = 'ai-recommend';
        for (const link of links) {
            if (!link.title || (link.origin === location.origin && link.pathname === location.pathname)) continue;
            const item = document.createElement('div');
            item.className = 'ai-recommend-item';
            const anchor = document.createElement('a');
            anchor.href = link.href;
            anchor.textContent = link.title;
            item.append(anchor);
            list.append(item);
        }
        if (!list.childElementCount) {
            output.textContent = labels.none;
            return;
        }
        output.replaceChildren(related ? labels.related : labels.recent, list);
    }

    if (useTianli && toggle && refresh && tag) {
        toggle.addEventListener('click', () => {
            useTianli = !useTianli;
            toggle.setAttribute('aria-pressed', String(useTianli));
            refresh.hidden = !useTianli;
            tag.textContent = useTianli ? 'Tianli GPT' : container.dataset.localName;
            typeMessage(summary);
        });
    }
    refresh?.addEventListener('click', generate);
    tag?.addEventListener('click', introduce);
    container.querySelector('#abstract-intro')?.addEventListener('click', introduce);
    container.querySelector('#abstract-generate')?.addEventListener('click', generate);
    container.querySelector('#abstract-recommend')?.addEventListener('click', recommend);
    container.querySelector('#abstract-home')?.addEventListener('click', () => {
        stop();
        pjax.loadUrl(container.dataset.home);
    });
    container.querySelector('#abstract-hide')?.addEventListener('click', () => {
        stop();
        container.hidden = true;
    });
    document.addEventListener('pjax:send', stop, { once: true });

    typeMessage(summary);
}
