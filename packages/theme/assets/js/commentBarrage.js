(() => {
    const page = document.getElementById('post-comment');
    const panel = document.querySelector('.comment-barrage');
    const template = document.getElementById('comment-barrage-template');
    if (!page || !panel || !template) return;

    const settings = GLOBAL_CONFIG.source.comments;
    const limit = Math.max(1, Math.floor(Number(settings.maxBarrage) || 1));
    const interval = Math.max(1000, Number(settings.barrageTime) || 4000);
    const desktop = matchMedia('(min-width: 769px)');
    let enabled = true;
    try { enabled = localStorage.getItem('commentBarrageSwitch') !== 'false'; } catch {}
    let comments = [];
    let index = 0;
    let timer;

    function showNext() {
        if (!comments.length || panel.hidden) return;
        if (panel.childElementCount && (panel.matches(':hover') || panel.contains(document.activeElement))) return;
        const comment = comments[index];
        index = (index + 1) % comments.length;
        const card = template.content.firstElementChild.cloneNode(true);
        const content = comment.querySelector('.tk-content').cloneNode(true);
        for (const block of content.querySelectorAll('pre')) block.replaceWith(panel.dataset.code);
        for (const image of content.querySelectorAll('img')) image.replaceWith(image.alt || panel.dataset.image);
        const link = card.querySelector('.barrageContent');
        link.textContent = content.textContent.trim();
        link.href = '#' + encodeURIComponent(comment.id);
        card.querySelector('.barrageNick').textContent = comment.querySelector('.tk-nick')?.textContent || '';
        const avatar = comment.querySelector('.tk-avatar img');
        const image = card.querySelector('.barrageAvatar');
        if (avatar?.src) {
            image.src = avatar.src;
            image.hidden = false;
        }
        const authorAvatar = settings.mailMd5 && avatar?.src.includes('/avatar/' + settings.mailMd5);
        if (comment.classList.contains('tk-master') || authorAvatar) {
            const badge = card.querySelector('.barrageTitle');
            badge.textContent = panel.dataset.author;
            badge.classList.add('barrageBloggerTitle');
        }
        if (panel.childElementCount >= Math.min(limit, comments.length)) panel.firstElementChild.remove();
        panel.append(card);
    }

    function refresh() {
        clearInterval(timer);
        timer = undefined;
        panel.replaceChildren();
        comments = [...page.querySelectorAll('#twikoo .tk-comment[id]')].filter(comment => comment.querySelector('.tk-content'));
        index = 0;
        if (panel.hidden || !comments.length) return;
        showNext();
        if (comments.length > 1) timer = setInterval(showNext, interval);
    }

    function updateVisibility() {
        panel.hidden = !enabled || !desktop.matches;
        const button = document.getElementById('consoleCommentBarrage');
        button?.classList.toggle('on', enabled);
        button?.querySelector('button')?.setAttribute('aria-pressed', String(enabled));
        const label = document.querySelector('.menu-commentBarrage-text');
        if (label) label.textContent = enabled ? panel.dataset.hide : panel.dataset.show;
        if (!panel.hidden) page.dispatchEvent(new Event('twikoo:request'));
        refresh();
    }

    panel.addEventListener('barrage:toggle', () => {
        enabled = !enabled;
        try { localStorage.setItem('commentBarrageSwitch', String(enabled)); } catch {}
        updateVisibility();
    });
    panel.addEventListener('click', event => {
        if (event.target.closest('.comment-barrage-close')) wjx.switchCommentBarrage();
    });
    page.addEventListener('twikoo:loaded', refresh);
    desktop.addEventListener('change', updateVisibility);
    document.addEventListener('astro:before-swap', () => {
        clearInterval(timer);
        desktop.removeEventListener('change', updateVisibility);
        page.removeEventListener('twikoo:loaded', refresh);
    }, {once: true});
    updateVisibility();
})();
