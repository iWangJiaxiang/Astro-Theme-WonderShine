function runPostAbstract() {
    const container = document.getElementById('abstract-container');
    const output = document.getElementById('abstract-content');
    if (!container || !output || !document.querySelector('#post #article-container')) return;

    const summary = Array.from(output.childNodes);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let observer;
    let timer;

    function stop() {
        clearTimeout(timer);
        observer?.disconnect();
        observer = undefined;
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
        typeMessage([document.createTextNode('我是文章摘要助手，是一个基于文章元数据的摘要生成器，在不久的将来我会进化为基于大模型的版本哟~ 点击下方的按钮，让我为你生成本文简介、推荐相关文章吧~')]);
    }

    function recommend() {
        stop();
        let links = document.querySelectorAll('.relatedPosts-list a');
        const related = links.length > 0;
        if (!related) links = document.querySelectorAll('.card-recent-post .aside-list-item a.title');

        const list = document.createElement('div');
        list.className = 'ai-recommend';
        for (const link of links) {
            if (!link.title || link.href === location.href) continue;
            const item = document.createElement('div');
            item.className = 'ai-recommend-item';
            const anchor = document.createElement('a');
            anchor.href = link.href;
            anchor.textContent = link.title;
            item.append(`推荐${list.childElementCount + 1}：`, anchor);
            list.append(item);
        }
        if (!list.childElementCount) {
            output.textContent = '暂无相关文章。';
            return;
        }
        output.replaceChildren(related ? '推荐文章：' : '你也可以看看本站最新发布的文章：', list);
    }

    container.querySelector('#abstract-tag')?.addEventListener('click', introduce);
    container.querySelector('#abstract-intro')?.addEventListener('click', introduce);
    container.querySelector('#abstract-generate')?.addEventListener('click', () => typeMessage(summary));
    container.querySelector('#abstract-recommend')?.addEventListener('click', recommend);
    container.querySelector('#abstract-home')?.addEventListener('click', () => {
        stop();
        output.textContent = '正在前往主页...';
        timer = setTimeout(() => pjax.loadUrl('/'), 1000);
    });
    container.querySelector('#abstract-hide')?.addEventListener('click', () => {
        stop();
        container.hidden = true;
    });
    document.addEventListener('pjax:send', stop, { once: true });

    typeMessage(summary);
}
