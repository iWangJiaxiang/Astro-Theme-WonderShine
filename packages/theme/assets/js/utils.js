var btf = {
    // Labels created after the initial page translation follow the current script.
    uiText(text) {
        if (typeof text === 'string' && document.documentElement.lang === 'zh-TW' && btf.toTraditional) {
            return btf.toTraditional(text);
        }
        return text;
    },

    async copyText(text) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch {
            const input = document.createElement('textarea');
            input.value = text;
            input.style.cssText = 'position:fixed;opacity:0';
            const previousFocus = document.activeElement;
            document.body.append(input);
            try {
                input.select();
                return document.execCommand('copy');
            } catch {
                return false;
            } finally {
                input.remove();
                previousFocus?.focus?.({ preventScroll: true });
            }
        }
    },

    async imageToBlob(source) {
        const image = new Image();
        image.crossOrigin = 'anonymous';
        image.src = source;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        canvas.getContext('2d').drawImage(image, 0, 0);
        return new Promise((resolve, reject) => {
            canvas.toBlob(blob => {
                if (blob) resolve(blob);
                else reject(new Error('Image encoding failed'));
            }, 'image/png');
        });
    },

    async copyPageUrl() {
        const copied = await btf.copyText(window.location.href);
        btf.snackbarShow(copied ? GLOBAL_CONFIG.copy.success : GLOBAL_CONFIG.copy.failed);
    },

    // 修改时间显示"最近"
    diffDateExact: function (d, more = false) {
        const dateNow = new Date();
        const datePost = new Date(d);
        const dateDiff = dateNow.getTime() - datePost.getTime();
        const minute = 1000 * 60;
        const hour = minute * 60;
        const day = hour * 24;
        const month = day * 30;

        let result;
        if (more) {
            const monthCount = dateDiff / month;
            const dayCount = dateDiff / day;
            const hourCount = dateDiff / hour;
            const minuteCount = dateDiff / minute;

            if (monthCount >= 1) {
                result = datePost.toLocaleDateString(GLOBAL_CONFIG.language, { timeZone: GLOBAL_CONFIG.timeZone }).replace(/\//g, "-");
            } else if (dayCount >= 1) {
                result = parseInt(dayCount) + " " + GLOBAL_CONFIG.date_suffix.day;
            } else if (hourCount >= 1) {
                result = parseInt(hourCount) + " " + GLOBAL_CONFIG.date_suffix.hour;
            } else if (minuteCount >= 1) {
                result = parseInt(minuteCount) + " " + GLOBAL_CONFIG.date_suffix.min;
            } else {
                result = GLOBAL_CONFIG.date_suffix.just;
            }
        } else {
            result = parseInt(dateDiff / day);
        }
        return result;
    },

    debounce: function (func, wait, immediate) {
        let timeout
        return function () {
            const context = this
            const args = arguments
            const later = function () {
                timeout = null
                if (!immediate) func.apply(context, args)
            }
            const callNow = immediate && !timeout
            clearTimeout(timeout)
            timeout = setTimeout(later, wait)
            if (callNow) func.apply(context, args)
        }
    },

    throttle: function (func, wait, options) {
        let timeout, context, args
        let previous = 0
        if (!options) options = {}

        const later = function () {
            previous = options.leading === false ? 0 : new Date().getTime()
            timeout = null
            func.apply(context, args)
            if (!timeout) context = args = null
        }

        const throttled = function () {
            const now = new Date().getTime()
            if (!previous && options.leading === false) previous = now
            const remaining = wait - (now - previous)
            context = this
            args = arguments
            if (remaining <= 0 || remaining > wait) {
                if (timeout) {
                    clearTimeout(timeout)
                    timeout = null
                }
                previous = now
                func.apply(context, args)
                if (!timeout) context = args = null
            } else if (!timeout && options.trailing !== false) {
                timeout = setTimeout(later, remaining)
            }
        }

        return throttled
    },

    sidebarPaddingR: () => {
        const innerWidth = window.innerWidth
        const clientWidth = document.body.clientWidth
        const paddingRight = innerWidth - clientWidth
        if (innerWidth !== clientWidth) {
            document.body.style.paddingRight = paddingRight + 'px'
        }
    },

    snackbarShow: (text, showActionFunction = false, duration = 2000, actionText = false) => {
        const { position, bgLight, bgDark } = GLOBAL_CONFIG.Snackbar;
        const bg = document.documentElement.getAttribute("data-theme") === "light" ? bgLight : bgDark;
        const root = document.querySelector(":root");
        root.style.setProperty("--wjx-snackbar-time", duration + "ms");

        Snackbar.show({
            text: btf.uiText(text),
            backgroundColor: bg,
            onActionClick: showActionFunction,
            actionText: btf.uiText(actionText),
            showAction: actionText,
            duration: duration,
            pos: position,
            customClass: "snackbar-css",
        });
    },

    initJustifiedGallerys: function (selector) {
        selector.forEach((function(t) {
                btf.isHidden(t) || fjGallery(t, {
                    itemSelector: ".fj-gallery-item",
                    rowHeight: 240,
                    gutter: 4,
                    onJustify: function() {
                        this.$container.style.opacity = "1"
                    }
                })
            }
        ))
        document.querySelectorAll('#article-container .loadings')[0]?.classList.remove("loadings");
    },

    diffDate: (d, more = false) => {
        const dateNow = new Date()
        const datePost = new Date(d)
        const dateDiff = dateNow.getTime() - datePost.getTime()
        const minute = 1000 * 60
        const hour = minute * 60
        const day = hour * 24
        const month = day * 30

        let result
        if (more) {
            const monthCount = dateDiff / month
            const dayCount = dateDiff / day
            const hourCount = dateDiff / hour
            const minuteCount = dateDiff / minute

            if (monthCount > 12) {

                result = datePost.toLocaleDateString(GLOBAL_CONFIG.language, { timeZone: GLOBAL_CONFIG.timeZone })
            } else if (dayCount >= 7) {
                result = datePost.toLocaleDateString(GLOBAL_CONFIG.language, { month: 'numeric', day: 'numeric', timeZone: GLOBAL_CONFIG.timeZone })
            } else if (dayCount >= 1) {
                result = parseInt(dayCount) + '' + GLOBAL_CONFIG.date_suffix.day
            } else if (hourCount >= 1) {
                result = parseInt(hourCount) + ' ' + GLOBAL_CONFIG.date_suffix.hour
            } else if (minuteCount >= 1) {
                result = parseInt(minuteCount) + ' ' + GLOBAL_CONFIG.date_suffix.min
            } else {
                result = GLOBAL_CONFIG.date_suffix.just
            }
        } else {
            result = parseInt(dateDiff / day)
        }
        return result
    },

    loadComment: (dom, callback) => {
        if ('IntersectionObserver' in window) {
            const observerItem = new IntersectionObserver((entries) => {
                if (entries[0].isIntersecting) {
                    callback()
                    observerItem.disconnect()
                }
            }, {threshold: [0]})
            observerItem.observe(dom)
            document.addEventListener('pjax:send', () => observerItem.disconnect(), {once:true})
        } else {
            callback()
        }
    },


    scrollToDest: (e,t)=>{
        if (e < 0 || t < 0)
            return;
        const n = window.scrollY || window.screenTop;
        if (e -= 70,
        "CSS"in window && CSS.supports("scroll-behavior", "smooth"))
            return void window.scrollTo({
                top: e,
                behavior: "smooth"
            });
        let o = null;
        t = t || 500,
            window.requestAnimationFrame((function i(s) {
                    if (o = o || s,
                    n < e) {
                        const r = s - o;
                        window.scrollTo(0, (e - n) * r / t + n),
                            r < t ? window.requestAnimationFrame(i) : window.scrollTo(0, e)
                    } else {
                        const r = s - o;
                        window.scrollTo(0, n - (n - e) * r / t),
                            r < t ? window.requestAnimationFrame(i) : window.scrollTo(0, e)
                    }
                }
            ))
    },

    fadeIn: (ele, time) => {
        ele.style.cssText = `display:block;animation: to_show ${time}s`
    },

    fadeOut: (ele, time) => {
        ele.addEventListener('animationend', function f() {
            ele.style.cssText = "display: none; animation: '' "
            ele.removeEventListener('animationend', f)
        })
        ele.style.animation = `to_hide ${time}s`
    },

    getParents: (elem, selector) => {
        for (; elem && elem !== document; elem = elem.parentNode) {
            if (elem.matches(selector)) return elem
        }
        return null
    },

    siblings: (ele, selector) => {
        return [...ele.parentNode.children].filter((child) => {
            if (selector) {
                return child !== ele && child.matches(selector)
            }
            return child !== ele
        })
    },

    /**
     *
     * @param {*} selector
     * @param {*} eleType the type of create element
     * @param {*} id id
     * @param {*} cn class name
     */
    wrap: function (selector, eleType, id = '', cn = '') {
        const creatEle = document.createElement(eleType)
        if (id) creatEle.id = id
        if (cn) creatEle.className = cn
        selector.parentNode.insertBefore(creatEle, selector)
        creatEle.appendChild(selector)
    },

    unwrap: function (el) {
        const elParentNode = el.parentNode
        if (elParentNode !== document.body) {
            elParentNode.parentNode.insertBefore(el, elParentNode)
            elParentNode.parentNode.removeChild(elParentNode)
        }
    },

    isJqueryLoad: (fn) => {
        if (typeof jQuery === 'undefined') {
            getScript(GLOBAL_CONFIG.source.jQuery).then(fn)
        } else {
            fn()
        }
    },

    isHidden: (ele) => ele.offsetHeight === 0 && ele.offsetWidth === 0,

    getEleTop: (ele) => {
        let actualTop = ele.offsetTop
        let current = ele.offsetParent

        while (current !== null) {
            actualTop += current.offsetTop
            current = current.offsetParent
        }

        return actualTop
    },

    animateIn: (ele, text) => {
        ele.style.display = "block";
        ele.style.animation = text;
    },

    animateOut: (ele, text) => {
        ele.addEventListener("animationend", function f() {
          ele.style.display = "";
          ele.style.animation = "";
          ele.removeEventListener("animationend", f);
        });
        ele.style.animation = text;
    },

    addGlobalFn: (key, fn, name = false, parent = window) => {
        const globalFn = parent.globalFn || {};
        const keyObj = globalFn[key] || {};
    
        if (name && keyObj[name]) return;
    
        name = name || Object.keys(keyObj).length;
        keyObj[name] = fn;
        globalFn[key] = keyObj;
        parent.globalFn = globalFn;
      },

    addEventListenerPjax: (ele, event, fn, option = false) => {
        ele.addEventListener(event, fn, option);
        btf.addGlobalFn("pjax", () => {
          ele.removeEventListener(event, fn, option);
        });
      },

    //过滤标签
    changeContent: (content,length = null)=>{
        if (content === '') return content

        content = content.replace(/<img.*?src="(.*?)"?[^\>]+>/ig, '[图片]') // replace image link
        content = content.replace(/<a[^>]+?href=["']?([^"']+)["']?[^>]*>([^<]+)<\/a>/gi, '[链接]') // replace url
        content = content.replace(/<pre><code>.*?<\/pre>/gi, '[代码]') // replace code
        content = content.replace(/<[^>]+>/g, "") // remove html tag

        if (length!=null){
            if (content.length > length) {
                content = content.substring(0, length) + '...'
            }
        }

        return content
    }

}

let wjx_cookiesTime = null
// 第一次播放音乐
,wjx_musicFirst = false
// 音乐播放状态
,wjx_musicPlaying = false
,wjx_keyboard = false
,refreshNum = 1;
// 私有函数
var wjx = {
    // 检测显示模式
    darkModeStatus: function () {
        let theme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'
        if (theme == 'light') {
            $(".menu-darkmode-text").text("深色模式");
        } else {
            $(".menu-darkmode-text").text("浅色模式");
        }
    },

    // 首页bb
    initIndexEssay: function() {
        if (document.querySelector("#bber-talk")) {
            $(".swiper-wrapper .swiper-slide").each(function () {
                var text = $(this)[0].innerText;
                if (text != 'undefined') {
                    $(this).text(btf.changeContent(text));
                }
            })
            new Swiper(".swiper-container",{
                direction: "vertical",
                loop: !0,
                autoplay: {
                    delay: 3e3,
                    pauseOnMouseEnter: !0
                }
            })
        }
    },


    // 只在首页显示
    onlyHome: function () {
        var urlinfo = window.location.pathname;
        urlinfo = decodeURIComponent(urlinfo);
        if (urlinfo == '/') {
            $('.only-home').attr('style', 'display: flex');
        } else {
            $('.only-home').attr('style', 'display: none');
        }
    },

    //是否在首页
    is_Post: function () {
        var url = window.location.href;  //获取url
        if (url.indexOf("/archives/") >= 0) { //判断url地址中是否包含code字符串
            return true;
        } else {
            return false;
        }
    },


    //监测是否在页面开头
    addNavBackgroundInit: function() {
        var e = 0
            , t = 0;
        document.body && (e = document.body.scrollTop),
        document.documentElement && (t = document.documentElement.scrollTop),
        0 != (e - t > 0 ? e : t) && (document.getElementById("page-header").classList.add("nav-fixed"),
            $("#cookies-window").hide())
    },

    // 页脚友链
    addFriendLinksInFooter: async function () {
        const list = document.getElementById('friend-links-in-footer');
        const group = list?.closest('[data-footer-friends]');
        if (!group) return;
        const { dataUrl, items, linksNum, linksUrl } = GLOBAL_CONFIG.source.links;
        if (!list.friends) {
            let entries = items || [];
            if (dataUrl) {
                try {
                    const response = await fetch(dataUrl);
                    if (!response.ok || !list.isConnected) return;
                    const data = await response.json();
                    entries = data.groups.flatMap(section => section.display_style === 'deprecated' ? [] : section.links || []);
                } catch {
                    return;
                }
            }
            if (!list.isConnected) return;
            const unique = new Map();
            for (const entry of entries) {
                if (entry.url && entry.display_name) unique.set(entry.url, entry);
            }
            list.friends = [...unique.values()];
        }
        if (!list.friends.length) return;
        const refresh = group.querySelector('#footer-random-friends-btn');
        refresh.hidden = list.friends.length <= linksNum;
        refresh.style.transform = 'rotate(' + 360 * refreshNum++ + 'deg)';
        const links = getArrayItems(list.friends, linksNum).map(friend => {
            const link = document.createElement('a');
            link.className = 'footer-item';
            link.href = friend.url;
            link.textContent = friend.display_name;
            link.target = '_blank';
            link.rel = 'noopener nofollow external';
            return link;
        });
        if (linksUrl) {
            const more = document.createElement('a');
            more.className = 'footer-item';
            more.href = linksUrl;
            more.textContent = list.dataset.more;
            links.push(more);
        }
        list.replaceChildren(...links);
        group.hidden = false;
    },

    //禁止图片右键单击
    stopImgRightDrag: function () {
        var img = $("img");
        img.on("dragstart", function () {
            return false;
        });
    },

    topCategoriesBarScroll: function () {
        if (document.getElementById("category-bar-items")) {
            let xscroll = document.getElementById("category-bar-items");
            xscroll.addEventListener("mousewheel", function (e) {
                //计算鼠标滚轮滚动的距离
                let v = -e.wheelDelta / 2;
                xscroll.scrollLeft += v;
                //阻止浏览器默认方法
                e.preventDefault();
            }, false);
        }
    },

    //作者卡片问好
    sayhi: function () {
        const greeting = document.getElementById('author-info__sayhi');
        if (!greeting) return;
        const introduce = GLOBAL_CONFIG.profileStyle === 'default' && document.documentElement.lang.startsWith('zh');
        greeting.textContent = getTimeState() + (introduce ? '！我是' : '');
    },

    // 二维码
    qrcodeCreate: function () {
        const container = document.getElementById('qrcode');
        const trigger = container?.closest('.copyright-link');
        if (!trigger || container.dataset.ready) return;
        container.dataset.ready = 'true';
        const panel = container.closest('.copyright-main');
        let request;
        const load = () => {
            if (request) return;
            request = (typeof QRCode === 'undefined' ? getScript('/libs/qrcode/qrcode.min.js') : Promise.resolve())
                .then(() => {
                    if (!container.isConnected) return;
                    container.replaceChildren();
                    new QRCode(container, {text: window.location.href, width: 250, height: 250,
                        colorDark: '#000', colorLight: '#fff', correctLevel: QRCode.CorrectLevel.H});
                }).catch(() => {request = undefined;});
        };
        const showCode = () => {
            load();
            if (panel?.showPopover && !panel.matches(':popover-open')) panel.showPopover();
        };
        const hideCode = () => {
            if (panel?.isConnected && !trigger.matches(':hover, :focus-within')) panel.hidePopover?.();
        };
        trigger.addEventListener('pointerenter', showCode);
        trigger.addEventListener('focusin', showCode);
        trigger.addEventListener('pointerleave', hideCode);
        trigger.addEventListener('focusout', () => queueMicrotask(hideCode));
        panel?.addEventListener('beforetoggle', event => {
            if (event.newState === 'open') load();
        });
        trigger.hidden = false;
    },

    // 刷新即刻短文瀑布流
    reflashEssayWaterFall: function() {
        document.querySelector("#waterfall") && setTimeout((function() {
                const target = document.getElementById('waterfall');
                (typeof waterfall === 'function' ? Promise.resolve() : getScript('/libs/waterfall/waterfall.min.js')).then(() => {
                    if (!target?.isConnected) return;
                    waterfall('#waterfall'); target.classList.add('show');
                }).catch(() => {})
            }
        ), 500)
    },

    async downloadImage(imgsrc, name) {
        const menu = window.rm;
        menu?.hideRightMenu();
        if (menu?.downloadimging) return;
        if (menu) menu.downloadimging = true;
        try {
            const blob = await btf.imageToBlob(imgsrc);
            const link = document.createElement('a');
            link.href = URL.createObjectURL(blob);
            link.download = name || 'photo';
            try {
                link.click();
            } finally {
                setTimeout(() => URL.revokeObjectURL(link.href), 60000);
            }
        } catch {
            btf.snackbarShow(GLOBAL_CONFIG.i18n.download_failed);
        } finally {
            if (menu) menu.downloadimging = false;
        }
    },

    //控制评论弹幕
    switchCommentBarrage: function () {
        document.querySelector('.comment-barrage')?.dispatchEvent(new Event('barrage:toggle'));
        if(GLOBAL_CONFIG.rightMenuEnable){
            rm.hideRightMenu();
        }
    },

    //隐藏cookie窗口
    hidecookie: function () {
        const notice = document.getElementById('cookies-window');
        if (!notice) return;
        wjx_cookiesTime = setTimeout(() => {
            notice.classList.add('cw-hide');
            setTimeout(() => { notice.hidden = true; }, 1000);
        }, 3000);
    },

    //隐藏今日推荐

    //更改主题色
    changeThemeColor: function (color) {
        if (document.querySelector('meta[name="theme-color"]') !== null) {
            document.querySelector('meta[name="theme-color"]').setAttribute('content', color)
        }
    },

    //自适应主题色
    initThemeColor: function () {
        if (wjx.is_Post()) {
            const currentTop = window.scrollY || document.documentElement.scrollTop
            if (currentTop === 0) {
                let themeColor = getComputedStyle(document.documentElement).getPropertyValue('--wjx-main');
                wjx.changeThemeColor(themeColor);
            } else {
                let themeColor = getComputedStyle(document.documentElement).getPropertyValue('--wjx-background');
                wjx.changeThemeColor(themeColor);
            }
        } else {
            let themeColor = getComputedStyle(document.documentElement).getPropertyValue('--wjx-background');
            wjx.changeThemeColor(themeColor);
        }
    },

    //跳转到指定位置
    jumpTo: function (dom) {
        $(document).ready(function () {
            $("html,body").animate({
                scrollTop: $(dom).eq(i).offset().top
            }, 500 /*scroll实现定位滚动*/); /*让整个页面可以滚动*/
        });
    },

    //显示加载动画
    showLoading: function () {
        document.getElementById("loading-box").classList.remove("loaded");
        let cardColor = getComputedStyle(document.documentElement).getPropertyValue('--wjx-card-bg');
        wjx.changeThemeColor(cardColor);
    },

    //隐藏加载动画
    hideLoading: function () {
        document.getElementById("loading-box").classList.add("loaded");
    },

    //切换音乐播放状态
    musicToggle: async function (changePaly = true) {
        const navMusicEl = document.getElementById("nav-music");
        const element = navMusicEl?.querySelector('meting-js');
        if (!element || element.dataset.loading === 'true') return;
        try {
            element.dataset.loading = 'true';
            const player = element?.aplayer || await window.ensureNavMusic();
            if (!element?.isConnected || document.querySelector('#nav-music meting-js') !== element) return;
            wjx.musicBindEvent();
            const playing = changePaly ? player.audio.paused : !player.audio.paused;
            const english = !document.documentElement.lang.startsWith('zh');
            const label = playing ? (english ? 'Pause music' : '暂停音乐') : (english ? 'Play music' : '播放音乐');
            const currentNav = document.getElementById('nav-music');
            currentNav?.classList.toggle('playing', playing);
            currentNav?.classList.toggle('stretch', playing);
            document.querySelector('#consoleMusic')?.classList.toggle('on', playing);
            const menu = document.getElementById('menu-music-toggle');
            if (menu) menu.innerHTML = '<i class="icon-' + (playing ? 'pause' : 'play') + '"></i><span>' + label + '</span>';
            const tip = document.getElementById('nav-music-hoverTips');
            if (tip) tip.textContent = label;
            wjx_musicPlaying = playing;
            if (changePaly) player.toggle();
            if (GLOBAL_CONFIG.rightMenuEnable) rm.hideRightMenu();
        } catch (error) {
            console.warn('Navigation music could not be loaded', error);
            const tip = document.getElementById('nav-music-hoverTips');
            if (tip) tip.textContent = document.documentElement.lang.startsWith('zh') ? btf.uiText('加载失败，点击重试') : 'Could not load music. Click to retry';
        } finally {
            delete element.dataset.loading;
        }
    },

    // Bind once to the persisted element, rather than once to the old document.
    musicBindEvent: function () {
        const element = document.querySelector('#nav-music meting-js');
        if (!element || element.dataset.musicBound === 'true') return;
        element.querySelector('.aplayer-music')?.addEventListener('click', () => wjx.musicTelescopic());
        element.querySelector('.aplayer-button')?.addEventListener('click', () => wjx.musicToggle(false));
        element.dataset.musicBound = 'true';
        wjx_musicFirst = true;
    },

    // 音乐伸缩
    musicTelescopic: function () {
        const navMusicEl = document.getElementById("nav-music");
        if (navMusicEl.classList.contains("stretch")) {
            navMusicEl.classList.remove("stretch");
        } else {
            navMusicEl.classList.add("stretch");
        }
    },

    //音乐上一曲
    musicSkipBack: async function () {
        try {
            const player = document.querySelector('meting-js')?.aplayer || await window.ensureNavMusic();
            player.skipBack();
            if (window.rm) rm.hideRightMenu();
        } catch (error) { console.warn('Music could not skip backward', error); }
    },

    //音乐下一曲
    musicSkipForward: async function () {
        try {
            const player = document.querySelector('meting-js')?.aplayer || await window.ensureNavMusic();
            player.skipForward();
            if (window.rm) rm.hideRightMenu();
        } catch (error) { console.warn('Music could not skip forward', error); }
    },

    //获取音乐中的名称
    musicGetName: function () {
        for (var e = $(".aplayer-title"), t = [], o = e.length - 1; o >= 0; o--)
            t[o] = e[o].innerText;
        return t[0]
    },


    rewardShowConsole: function (trigger) {
        wjx.showConsole(trigger, true);
        wjx.initConsoleState();
    },

    showConsole: function (trigger, reward = false) {
        const dialog = document.getElementById("console");
        if (!dialog) return;
        $(dialog).find(".console-card-group-reward").css("display", reward ? "flex" : "none");
        $(dialog).find(".console-card-group").css("display", reward ? "none" : "flex");
        if (!dialog.open) {
            // Let the dialog restore focus to its trigger even after a pointer click.
            trigger?.focus({ preventScroll: true });
            dialog.showModal();
        }
    },

    hideConsole: function () {
        document.getElementById("console")?.close();
    },

    isEditing: function (event) {
        return event.composedPath().some(element => element instanceof HTMLElement &&
            (element.isContentEditable || element.matches('input, textarea, select, [role="textbox"]')));
    },

    shiftShortcut: function (event) {
        if (!GLOBAL_CONFIG.keyboard || !event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.defaultPrevented || event.repeat || event.isComposing || event.keyCode === 229) return;
        if (!wjx.isEditing(event)) return event.key.toLowerCase();
    },

    //快捷键功能开关
    keyboardToggle: function () {
        wjx_keyboard = !wjx_keyboard;
        const control = document.getElementById('consoleKeyboard');
        control?.classList.toggle('on', wjx_keyboard);
        control?.setAttribute('aria-pressed', String(wjx_keyboard));
        try {
            localStorage.setItem('keyboardToggle', String(wjx_keyboard));
        } catch {
            // Private browsing can disable storage. Keep the in-page toggle available.
        }
    },

    //滚动到指定id
    scrollTo: function(e) {
        const t = document.getElementById(e);
        if (t) {
            const e = t.getBoundingClientRect().top + window.pageYOffset - 80
                , o = window.pageYOffset
                , n = e - o;
            let a = null;
            window.requestAnimationFrame((function e(t) {
                    a || (a = t);
                    const l = t - a
                        , i = (c = Math.min(l / 0, 1)) < .5 ? 2 * c * c : (4 - 2 * c) * c - 1;
                    var c;
                    window.scrollTo(0, o + n * i),
                    l < 600 && window.requestAnimationFrame(e)
                }
            ))
        }
    },

    //隐藏侧边栏
    hideAsideBtn: () => { // Hide aside
        const $htmlDom = document.documentElement.classList
        $htmlDom.contains('hide-aside')
            ? saveToLocal.set('aside-status', 'show', 2)
            : saveToLocal.set('aside-status', 'hide', 2)
        $htmlDom.toggle('hide-aside')
        $htmlDom.contains("hide-aside") ? document.querySelector("#consoleHideAside").classList.add("on") : document.querySelector("#consoleHideAside").classList.remove("on")
    },
    changeSayHelloText: function () {
        const greeting = document.getElementById('author-info__sayhi');
        if (!greeting) return;
        const choices = GLOBAL_CONFIG.helloText.filter(value => value && value !== greeting.textContent);
        if (!choices.length) return;
        greeting.textContent = choices[Math.floor(Math.random() * choices.length)];
    },

    //匿名评论
    addRandomCommentInfo: function (visitorMail) {
        // 从形容词数组中随机取一个值
        const randomAdjective = adjectives[Math.floor(Math.random() * adjectives.length)];

        // 从蔬菜水果动物名字数组中随机取一个值
        const randomName = vegetablesAndFruits[Math.floor(Math.random() * vegetablesAndFruits.length)];

        // 将两个值组合成一个字符串
        const name = `${randomAdjective}${randomName}`;

        const form = document.querySelector('#twikoo .tk-submit');
        if (!form) return;
        for (const [field, value] of [['nick', name], ['mail', visitorMail]]) {
            const input = form.querySelector('input[name="' + field + '"]');
            if (!input) continue;
            input.value = value;
            input.dispatchEvent(new Event('input', {bubbles: true}));
            input.dispatchEvent(new Event('change', {bubbles: true}));
        }
        form.querySelector('textarea')?.focus();
    },

    //爱发电赞助
    addPowerLinksInPostRightSide: async function() {
        const image = document.getElementById("power-star-image")
            , star = document.getElementById("power-star")
            , title = document.getElementById("power-star-title")
            , desc = document.getElementById("power-star-desc");
        if (image && star && title && desc)
            try {
                const list = GLOBAL_CONFIG.source.power.list
                    , i = wjx.getRandomInt(0, list.length)
                    , power = list[i].realNode;
                image.style.backgroundImage = `url(${power.avatar})`,
                    star.href = power.link,
                    title.innerText = power.name,
                    desc.innerText = power.descr
            } catch (e) {}
    },
    getRandomInt: function(e, t) {
        return Math.floor(Math.random() * (t - e)) + e
    },

    //初始化console图标
    initConsoleState: function() {
        document.documentElement.classList.contains("hide-aside") ? document.querySelector("#consoleHideAside").classList.add("on") : document.querySelector("#consoleHideAside").classList.remove("on")
    },


    // Match the active player instead of assuming a fixed URL or polling after navigation.
    changeMusicBg: function (refreshOnly = true) {
        const page = document.getElementById('anMusic-page');
        const element = page?.querySelector('meting-js');
        const background = document.getElementById('an_music_bg');
        if (!element || !background) return;

        const status = page.querySelector('.playlist-status');
        let loadingTimeout;
        function showUnavailable() {
            clearTimeout(loadingTimeout);
            if (!status || !page.isConnected || element.aplayer) return;
            status.querySelector('[data-waiting]').hidden = true;
            status.querySelector('[data-unavailable]').hidden = false;
        }

        function updateCover() {
            const cover = page.querySelector('.aplayer-pic');
            if (cover && page.isConnected) background.style.backgroundImage = cover.style.backgroundImage;
        }

        function connectPlayer() {
            if (!page.isConnected || !element.aplayer) return;
            clearTimeout(loadingTimeout);
            if (status) status.hidden = true;
            updateCover();
            element.aplayer.on('loadeddata', updateCover);

            const navPlayer = document.querySelector('#nav-music meting-js')?.aplayer;
            if (navPlayer?.audio && !navPlayer.audio.paused) wjx.musicToggle();

            const menu = page.querySelector('.aplayer-icon-menu');
            const mask = document.querySelector('.music-mask');
            if (!menu || !mask) return;
            menu.addEventListener('click', () => {
                mask.style.display = 'block';
                mask.style.animation = '0.5s ease 0s 1 normal none running to_show';
            });
            mask.addEventListener('click', () => {
                page.querySelector('.aplayer-list')?.classList.remove('aplayer-list-hide');
                mask.style.display = 'none';
            });
        }

        if (refreshOnly || element.dataset.coverBound) return updateCover();
        element.dataset.coverBound = 'true';
        if (element.aplayer) connectPlayer();
        else {
            loadingTimeout = setTimeout(showUnavailable, 10000);
            element.addEventListener('meting:error', showUnavailable, { once: true });
            element.addEventListener('meting:removed', () => clearTimeout(loadingTimeout), { once: true });
            element.addEventListener('meting:ready', connectPlayer, { once: true });
        }
    },

};
const adjectives = ["美丽的", "英俊的", "聪明的", "勇敢的", "可爱的", "慷慨的", "善良的", "可靠的", "开朗的", "成熟的", "稳重的", "真诚的", "幽默的", "豁达的", "有趣的", "活泼的", "优雅的", "敏捷的", "温柔的", "温暖的", "敬业的", "细心的", "耐心的", "深沉的", "朴素的", "含蓄的", "率直的", "开放的", "务实的", "坚强的", "自信的", "谦虚的", "文静的", "深刻的", "纯真的", "朝气蓬勃的", "慎重的", "大方的", "顽强的", "迷人的", "机智的", "善解人意的", "富有想象力的", "有魅力的", "独立的", "好奇的", "干净的", "宽容的", "尊重他人的", "体贴的", "守信的", "有耐性的", "有责任心的", "有担当的", "有远见的", "有智慧的", "有眼光的", "有冒险精神的", "有爱心的", "有同情心的", "喜欢思考的", "喜欢学习的", "具有批判性思维的", "善于表达的", "善于沟通的", "善于合作的", "善于领导的", "有激情的", "有幽默感的", "有思想的", "有个性的", "有正义感的", "有责任感的", "有创造力的", "有想象力的", "有艺术细胞的", "有团队精神的", "有协调能力的", "有决策能力的", "有组织能力的", "有学习能力的", "有执行能力的", "有分析能力的", "有逻辑思维的", "有创新能力的", "有专业素养的", "有商业头脑的"]
    , vegetablesAndFruits = ["萝卜", "白菜", "芹菜", "生菜", "青椒", "辣椒", "茄子", "豆角", "黄瓜", "西红柿", "洋葱", "大蒜", "土豆", "南瓜", "豆腐", "韭菜", "花菜", "西兰花", "蘑菇", "金针菇", "苹果", "香蕉", "橙子", "柠檬", "猕猴桃", "草莓", "葡萄", "桃子", "杏子", "李子", "石榴", "西瓜", "哈密瓜", "蜜瓜", "樱桃", "蓝莓", "柿子", "橄榄", "柚子", "火龙果"];
