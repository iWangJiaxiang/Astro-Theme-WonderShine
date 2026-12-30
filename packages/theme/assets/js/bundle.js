// 博客全局js文件

// 定义区
(function() {
function getPeriod(day) {
    const today = new Intl.DateTimeFormat('sv-SE', {
        year: 'numeric', month: '2-digit', day: '2-digit', timeZone: GLOBAL_CONFIG.timeZone,
    }).format(new Date());
    return Math.round((Date.parse(today) - Date.parse(day)) / 86400000);
}

function setPostDateList() {
    const dateTag = document.getElementsByClassName("post-meta-date-publish");
    for (var i = 0; i < dateTag.length; i++) {
        var date = dateTag[i].dataset.calendarDate || dateTag[i].getAttribute('datetime');
        var days = getPeriod(date);
        var publish_date = date;
        var date_str = "";
        if (days > 30) {
            date_str = publish_date;
        } else if (days > 0) {
            date_str = new Intl.RelativeTimeFormat(GLOBAL_CONFIG.language, { numeric: "auto" }).format(-days, "day");
        } else {
            date_str = GLOBAL_CONFIG.i18n.today;
        }
        dateTag[i].textContent = date_str;
    }
}

function setPostDate() {
    if (GLOBAL_CONFIG.passageTip.enable) {
        const messageBox = document.getElementById("passage-tip");
        if (messageBox && messageBox.getAttribute('data-tip-enable')) {
            const date = messageBox.getAttribute('data-update-date');
            const days = getPeriod(date);
            if (days > GLOBAL_CONFIG.passageTip.day) {
                const message = document.createElement("p");
                message.textContent = GLOBAL_CONFIG.i18n.outdated.replace("{date}", date);
                messageBox.replaceChildren(message);
                messageBox.style.display = "block";
                setTimeout(function() {
                    messageBox.classList.add("fade-in");
                }, 10);
            }
        }
    }
}

// 复制按钮交互通知
function showcopy(event) {
    if (GLOBAL_CONFIG.Snackbar !== undefined) {
        btf.snackbarShow(GLOBAL_CONFIG.copy.success)
    } else {
        const prevEle = event.currentTarget.previousElementSibling
        if (!prevEle) return
        prevEle.innerText = btf.uiText(GLOBAL_CONFIG.copy.success)
        prevEle.style.opacity = 1
        setTimeout(() => {
            prevEle.style.opacity = 0
        }, 700)
    }
}

function initializeCopyButtons() {
    for (const container of document.querySelectorAll('[data-copy-page][hidden]')) {
        const button = container.querySelector('button');
        if (!button) continue;
        button.addEventListener('click', () => btf.copyPageUrl());
        container.hidden = false;
    }
    for (const button of document.querySelectorAll(".copybtn")) {
        button.addEventListener("click", showcopy);
    }
    wjx.initThemeColor();
}

// 友链随机传送
window.travelling = function (files, success) {
    const friends = document.getElementById('friend-links-in-footer')?.friends;
    if (!friends?.length) return;
    const [friend] = getArrayItems(friends, 1);
    const name = friend.display_name;
    const link = friend.url;
    var msg = "点击前往按钮进入随机一个友链，不保证跳转网站的安全性和可用性。本次随机到的是本站友链：「" + name + "」";
    const style = document.createElement('style');
    document.head.appendChild(style);
    const styleSheet = style.sheet;
    styleSheet.insertRule(`:root{--wjx-snackbar-time: 8000ms!important}`, styleSheet.cssRules.length);
    Snackbar.show({
        text: msg,
        duration: 8000,
        pos: 'top-center',
        actionText: '前往',
        onActionClick: function (element) {
            $(element).css('opacity', 0);
            window.open(link, '_blank', 'noopener,noreferrer');
        }
    });
}

//前往开往项目
window.totraveling = function (files, success) {
    btf.snackbarShow("即将跳转到「开往」项目的成员博客，不保证跳转网站的安全性和可用性", function (element) {
        element.style.opacity = 0,
            travellingsTimer && clearTimeout(travellingsTimer)
    }, 5000, "取消"),
        travellingsTimer = setTimeout(function () {
            window.open("https://www.travellings.cn/go.html", "_blank")
        }, "5000")
}

// 添加友链按钮
window.addFriendLink = function (files, success) {
    var input = document.getElementsByClassName(GLOBAL_CONFIG.source.comments.textarea)[0];
    if (!input) return;
    let evt = document.createEvent('HTMLEvents');
    evt.initEvent('input', true, true);
    input.value = document.documentElement.lang.startsWith('zh')
        ? '网站名称：\n网站地址：\n图标地址：\n简介：\n'
        : 'Site name: \nWebsite URL: \nIcon URL: \nDescription: \n';
    input.dispatchEvent(evt);
    wjx.scrollTo("post-comment");
    input.focus();
    input.setSelectionRange(-1, -1);
}

//封面纯色
function coverColor() {
    const page = document.getElementById("body-wrap");
    var path = document.getElementById("post-cover")?.src;
    if (path !== undefined) {

        // 获取颜色 https://github.com/fast-average-color/fast-average-color
        const fac = new FastAverageColor();

        fac.getColorAsync(path, {
            // 忽略白色
            ignoredColor: [255, 255, 255, 255]
        })
            .then(color => {
                if (!page?.isConnected) return;
                var value = color.hex;
                if (getContrastYIQ(value) === "light") {
                    value = LightenDarkenColor(colorHex(value), -40)
                }

                const style = document.createElement('style');
                document.head.appendChild(style);
                const styleSheet = style.sheet;
                styleSheet.insertRule(`:root{--wjx-main: ${value}!important}`, styleSheet.cssRules.length);
                styleSheet.insertRule(`:root{--wjx-main-op: ${value}23!important}`, styleSheet.cssRules.length);
                styleSheet.insertRule(`:root{--wjx-main-op-deep: ${value}dd!important}`, styleSheet.cssRules.length);
                styleSheet.insertRule(`:root{--wjx-main-none: ${value}00!important}`, styleSheet.cssRules.length);
                wjx.initThemeColor()
                document.getElementById("coverdiv")?.classList.add("loaded");
            })
            .catch(e => {
                console.log(e);
            });

    } else {
        const style = document.createElement('style');
        document.head.appendChild(style);
        const styleSheet = style.sheet;
        styleSheet.insertRule(`:root{--wjx-main: var(--wjx-theme)!important}`, styleSheet.cssRules.length);
        styleSheet.insertRule(`:root{--wjx-main-op: var(--wjx-theme-op)!important}`, styleSheet.cssRules.length);
        styleSheet.insertRule(`:root{--wjx-main-op-deep:var(--wjx-theme-op-deep)!important}`, styleSheet.cssRules.length);
        styleSheet.insertRule(`:root{--wjx-main-none: var(--wjx-theme-none)!important}`, styleSheet.cssRules.length);
        wjx.initThemeColor()
    }
}

// 标签侧边栏小组件
// 随机颜色生成器
function getRandomColor() {
    const r = Math.floor(Math.random() * 256);
    const g = Math.floor(Math.random() * 256);
    const b = Math.floor(Math.random() * 256);
    return { r, g, b };
}

function luminance(r, g, b) {
    const a = [r, g, b].map(v => {
        v /= 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722;
}

function contrastRatio(l1, l2) {
    return (l1 + 0.05) / (l2 + 0.05);
}

function generateTagsColor() {
    let color;
    let l1 = luminance(255, 255, 255); // Luminance of white

    for (const tag of document.getElementsByClassName('tag-item')) {
        do {
            color = getRandomColor();
            let l2 = luminance(color.r, color.g, color.b);
            var ratio = contrastRatio(l1, l2);
        } while (ratio < 4.5);
        const colorHex = `#${((1 << 24) + (color.r << 16) + (color.g << 8) + color.b).toString(16).slice(1)}`;
        tag.style.color = colorHex;
    }
}

//RGB颜色转化为16进制颜色
function colorHex(str) {
    var reg = /^#([0-9a-fA-f]{3}|[0-9a-fA-f]{6})$/;
    var that = str;
    if (/^(rgb|RGB)/.test(that)) {
        var aColor = that.replace(/(?:\(|\)|rgb|RGB)*/g, "").split(",");
        var strHex = "#";
        for (var i = 0; i < aColor.length; i++) {
            var hex = Number(aColor[i]).toString(16);
            if (hex === "0") {
                hex += hex;
            }
            strHex += hex;
        }
        if (strHex.length !== 7) {
            strHex = that;
        }
        return strHex;
    } else if (reg.test(that)) {
        var aNum = that.replace(/#/, "").split("");
        if (aNum.length === 6) {
            return that;
        } else if (aNum.length === 3) {
            var numHex = "#";
            for (var i = 0; i < aNum.length; i += 1) {
                numHex += (aNum[i] + aNum[i]);
            }
            return numHex;
        }
    } else {
        return that;
    }
}

//16进制颜色转化为RGB颜色
function colorRgb(str) {
    var reg = /^#([0-9a-fA-f]{3}|[0-9a-fA-f]{6})$/;
    var sColor = str.toLowerCase();
    if (sColor && reg.test(sColor)) {
        if (sColor.length === 4) {
            var sColorNew = "#";
            for (var i = 1; i < 4; i += 1) {
                sColorNew += sColor.slice(i, i + 1).concat(sColor.slice(i, i + 1));
            }
            sColor = sColorNew;
        }
        //处理六位的颜色值
        var sColorChange = [];
        for (var i = 1; i < 7; i += 2) {
            sColorChange.push(parseInt("0x" + sColor.slice(i, i + 2)));
        }
        return "rgb(" + sColorChange.join(",") + ")";
    } else {
        return sColor;
    }
}

//评论增加放大功能
function owoBig() {
    const observer = new MutationObserver((e => {
        for (let t of e)
            if ("childList" === t.type)
                for (let e of t.addedNodes)
                    if (e.classList && e.classList.contains("OwO-body")) {
                        let t = e
                            , o = ""
                            , n = !0
                            , a = document.createElement("div");
                        a.id = "owo-big",
                            document.querySelector("body").appendChild(a),
                            t.addEventListener("contextmenu", (e => e.preventDefault())),
                            t.addEventListener("mouseover", (e => {
                                "LI" === e.target.tagName && n && (n = !1,
                                    o = setTimeout((() => {
                                        let t = 3 * e.target.clientWidth
                                            , o = e.x - e.offsetX - (t - e.target.clientWidth) / 2
                                            , n = e.y - e.offsetY;
                                        a.style.height = 3 * e.target.clientHeight + "px",
                                            a.style.width = t + "px",
                                            a.style.left = o + "px",
                                            a.style.top = n + "px",
                                            a.style.display = "flex",
                                            a.innerHTML = `<img src="${e.target.querySelector("img").src}" loading="lazy">`
                                    }
                                    ), 300))
                            }
                            )),
                            t.addEventListener("mouseout", (e => {
                                a.style.display = "none",
                                    n = !0,
                                    clearTimeout(o)
                            }
                            ))
                    }
    }
    ));
    observer.observe(document.getElementById("post-comment"), {
        childList: !0,
        subtree: !0
    })
    document.addEventListener('pjax:send', () => observer.disconnect(), {once:true});
}

//变暗变亮主方法
function LightenDarkenColor(col, amt) {
    var usePound = false;

    if (col[0] == "#") {
        col = col.slice(1);
        usePound = true;
    }

    var num = parseInt(col, 16);

    var r = (num >> 16) + amt;

    if (r > 255) r = 255;
    else if (r < 0) r = 0;

    var b = ((num >> 8) & 0x00FF) + amt;

    if (b > 255) b = 255;
    else if (b < 0) b = 0;

    var g = (num & 0x0000FF) + amt;

    if (g > 255) g = 255;
    else if (g < 0) g = 0;


    return (usePound ? "#" : "") + String("000000" + (g | (b << 8) | (r << 16)).toString(16)).slice(-6);
}

//判断是否为亮色
function getContrastYIQ(hexcolor) {
    var colorrgb = colorRgb(hexcolor);
    var colors = colorrgb.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/);
    var red = colors[1];
    var green = colors[2];
    var blue = colors[3];
    var brightness;
    brightness = (red * 299) + (green * 587) + (blue * 114);
    brightness = brightness / 255000;
    if (brightness >= 0.5) {
        return "light";
    } else {
        return "dark";
    }
}

function closePostReward() {
    const panel = document.getElementById('post-reward-panel');
    const trigger = document.querySelector('.post-reward .reward-button');
    if (!panel || !trigger) return;
    if (panel.contains(document.activeElement)) trigger.focus({ preventScroll: true });
    trigger.setAttribute('aria-expanded', 'false');
    delete trigger.dataset.preview;
}

function togglePostReward(preview = false) {
    const trigger = document.querySelector('.post-reward .reward-button');
    if (!trigger) return;
    if (trigger.getAttribute('aria-expanded') === 'true') {
        if (preview) return;
        if (!trigger.dataset.preview) return closePostReward();
    }
    trigger.setAttribute('aria-expanded', 'true');
    if (preview) {
        trigger.dataset.preview = 'true';
        return;
    }
    delete trigger.dataset.preview;
}

// 阅读评论时收起悬浮弹幕。
function initObserver() {
    const comment = document.getElementById('post-comment');
    const barrage = document.querySelector('.comment-barrage');
    if (!barrage) return;
    const target = comment || document.getElementById('post-tools') || document.getElementById('footer');
    if (!target) return;
    const observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
            barrage.style.bottom = entry.isIntersecting ? '-200px' : '0px';
        }
    });
    observer.observe(target);
    document.addEventListener('pjax:send', () => observer.disconnect(), {once:true});
}

//从一个给定的数组arr中,随机返回num个不重复项
window.getArrayItems = function(arr, num) {
    //新建一个数组,将传入的数组复制过来,用于运算,而不要直接操作传入的数组;
    var temp_array = new Array();
    for (var index in arr) {
        temp_array.push(arr[index]);
    }
    //取出的数值项,保存在此数组
    var return_array = new Array();
    for (var i = 0; i < num; i++) {
        //判断如果数组还有可以取出的元素,以防下标越界
        if (temp_array.length > 0) {
            //在数组中产生一个随机索引
            var arrIndex = Math.floor(Math.random() * temp_array.length);
            //将此随机索引的对应的数组元素值复制出来
            return_array[i] = temp_array[arrIndex];
            //然后删掉此索引的数组元素,这时候temp_array变为新的数组
            temp_array.splice(arrIndex, 1);
        } else {
            //数组中数据项取完后,退出循环,比如数组本来只有10项,但要求取出20项.
            break;
        }
    }
    return return_array;
}

// Back and Forward restore the old scroll offset, but keyboard focus can stay
// on the heading we left. A migrated fragment can point to a hidden alias.
window.addEventListener('hashchange', () => {
    const article = document.getElementById('article-container')
    const active = document.activeElement
    if (!article || !location.hash || !article.contains(active)) return
    if (!active.matches('h1,h2,h3,h4,h5,h6')) return
    let id
    try { id = decodeURIComponent(location.hash.slice(1)) } catch { return }
    const heading = document.getElementById(id)?.closest('h1,h2,h3,h4,h5,h6')
    if (!heading || !article.contains(heading) || heading === active) return
    if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1
    heading.focus({ preventScroll: true })
})

// TOC
var tocFn = function () {
    const postContent = document.querySelector('.post-content');
    if (postContent == null) return;
    const tocCard = document.getElementById('card-toc');
    if (typeof tocbot === 'undefined' || !tocCard?.querySelector('.toc-content')) return;
    const titles = postContent.querySelectorAll('h1,h2,h3,h4,h5,h6');
    if (!titles.length) {
        tocCard.remove();
    } else {
        // Compare headings and scroll position in document coordinates. Cover
        // height and nested article offsets change with the viewport.
        const headingInset = parseFloat(getComputedStyle(titles[0]).scrollMarginTop) || 70;
        tocbot.init({
            tocSelector: '.toc-content',
            contentSelector: '.post-content',
            headingSelector: 'h1,h2,h3,h4,h5,h6',
            listItemClass: 'toc-item',
            activeLinkClass: 'active',
            activeListItemClass: 'active',
            hasInnerContainers: true,
            headingsOffset: headingInset,
            scrollSmooth: true,
            scrollSmoothOffset: -headingInset,
            tocScrollOffset: 50,
        });

        const button = document.getElementById('mobile-toc-button');
        if (!button || !tocCard.querySelector('a')) return;
        button.setAttribute('aria-controls', tocCard.id);
        button.setAttribute('aria-expanded', 'false');
        function setOpen(open) {
            tocCard.classList.toggle('open', open);
            button.setAttribute('aria-expanded', String(open));
            if (open) {
                const link = tocCard.querySelector('a.active') || tocCard.querySelector('a');
                link?.focus({ preventScroll: true });
                link?.scrollIntoView({ block: 'nearest' });
            }
        }
        button.addEventListener('click', () => setOpen(!tocCard.classList.contains('open')));
        // These handlers belong to the current article and leave with its body.
        document.body.addEventListener('click', event => {
            if (!tocCard.classList.contains('open') || button.contains(event.target)) return;
            if (!tocCard.contains(event.target) || event.target.closest('a')) setOpen(false);
        });
        document.body.addEventListener('keydown', event => {
            if (event.key === 'Escape' && tocCard.classList.contains('open')) {
                setOpen(false);
                button.focus({ preventScroll: true });
            }
        });
        const narrow = matchMedia('(max-width: 1200px)');
        const close = () => setOpen(false);
        narrow.addEventListener('change', close);
        document.addEventListener('pjax:send', () => narrow.removeEventListener('change', close), { once: true });
    }
}

// 分类展开
var toggleCardCategory = function () {
    const $cardCategory = document.querySelectorAll('#aside-cat-list .card-category-list-item.parent i')
    if ($cardCategory.length) {
        $cardCategory.forEach(function (item) {
            item.addEventListener('click', function (e) {
                e.preventDefault()
                const $this = this
                $this.classList.toggle('expand')
                const $parentEle = $this.parentNode.nextElementSibling
                if (btf.isHidden($parentEle)) {
                    $parentEle.style.display = 'block'
                } else {
                    $parentEle.style.display = 'none'
                }
            })
        })
    }
}

// 右下角悬浮操作按钮
var rightSideFn = {
    switchReadMode: () => { // read-mode
        const body = document.body
        const stylesheet = document.getElementById('read-mode-styles')
        const start = document.getElementById('readmode')
        const article = document.getElementById('article-container')
        // Reflow changes the height of everything above the sentence being read.
        // Preserve a visible reference or paragraph, not a distance from the article top.
        function readingPosition() {
            const visible = element => {
                const bounds = element.getBoundingClientRect()
                return bounds.height > 0 && bounds.bottom > 0 && bounds.top < innerHeight
            }
            const target = article?.querySelector(':target') || document.getElementById(location.hash.slice(1))
            const paragraph = target && article?.contains(target) && visible(target)
                ? target
                : Array.from(article?.children || []).find(visible)
            return { paragraph, top: paragraph?.getBoundingClientRect().top, scroll: window.scrollY }
        }
        function restorePosition(position) {
            if (position.paragraph) {
                const delta = position.paragraph.getBoundingClientRect().top - position.top
                window.scrollBy({ top: delta, behavior: 'instant' })
            } else {
                window.scrollTo({ top: position.scroll, behavior: 'instant' })
            }
        }
        function setReadingLayout(enabled) {
            body.classList.add('changing-read-mode')
            if (stylesheet) stylesheet.media = enabled ? 'all' : 'not all'
            body.classList.toggle('read-mode', enabled)
            if (!enabled) body.style.removeProperty('--reading-space')
            // Settle the new column width before restoring transitions and measuring the line.
            void body.offsetHeight
            body.classList.remove('changing-read-mode')
        }
        const original = readingPosition()
        setReadingLayout(true)
        const exit = document.createElement('button')
        exit.type = 'button'
        exit.className = 'icon-sign-out-alt exit-readmode'
        exit.title = btf.uiText(GLOBAL_CONFIG.i18n.ui_exit_reading_mode || GLOBAL_CONFIG.i18n.close)
        body.appendChild(exit)
        exit.focus({ preventScroll: true })
        if (original.paragraph && original.scroll > 0) {
            // Removing the footer can leave too little room to align a footnote.
            const paragraphTop = original.paragraph.getBoundingClientRect().top + window.scrollY
            const missing = paragraphTop - original.top + innerHeight - document.documentElement.scrollHeight
            if (missing > 0) body.style.setProperty('--reading-space', Math.ceil(missing) + 'px')
            restorePosition(original)
        }
        const readingScroll = window.scrollY
        function leave() {
            const current = Math.abs(window.scrollY - readingScroll) > 1 ? readingPosition() : null
            setReadingLayout(false)
            exit.remove()
            body.removeEventListener('keydown', onKey)
            if (current) restorePosition(current)
            else window.scrollTo({ top: original.scroll, behavior: 'instant' })
            start?.focus({ preventScroll: true })
        }
        function onKey(event) {
            if (event.key === 'Escape' && !event.defaultPrevented) leave()
        }
        body.addEventListener('keydown', onKey)
        exit.addEventListener('click', leave)
    },
    showOrHideBtn: () => { // rightside 點擊設置 按鈕 展開
        document.getElementById('rightside-config-hide').classList.toggle('show')
    },
    scrollToTop: () => { // Back to top
        btf.scrollToDest(0, 500)
    },
    hideAsideBtn: () => { // Hide aside
        const $htmlDom = document.documentElement.classList
        $htmlDom.contains('hide-aside')
            ? saveToLocal.set('aside-status', 'show', 2)
            : saveToLocal.set('aside-status', 'hide', 2)
        $htmlDom.toggle('hide-aside')
    },
}

// justified-gallery 圖庫排版
// 需要 jQuery
var detectJgJsLoad = false
var runJustifiedGallery = function (ele) {

    if (detectJgJsLoad) btf.initJustifiedGallerys(ele)
    else {
        $('head').append(`<link rel="stylesheet" type="text/css" href="${GLOBAL_CONFIG.source.justifiedGallery.css}">`)
        $.getScript(`${GLOBAL_CONFIG.source.justifiedGallery.js}`, function () {

            btf.initJustifiedGallerys(ele)
        })
        detectJgJsLoad = true
    }
}

// fancybox
var addFancybox = function (ele) {
    const runFancybox = (ele) => {
        ele.each(function (i, o) {
            if (!o.isConnected || o.closest('a, button, .no-lightbox, .thread-card--listing')) return;
            const $this = $(o)
            const lazyloadSrc = $this.attr('data-original') || $this.attr('src') || $this.find('img').attr('src')
            if (!lazyloadSrc) return;
            const thread = o.closest('[data-thread-id]')
            const gallery = thread ? 'thread-' + thread.dataset.threadId : 'images'
            const dataCaption = ($this.attr('data-caption') || $this.attr('alt') || $this.find('img').attr('alt') || '') || ''
            $this.wrap($('<a>').attr({href:lazyloadSrc, 'data-fancybox':gallery, 'data-caption':dataCaption, class:'fancybox', 'data-srcset':lazyloadSrc}))

        })

        $().fancybox({
            selector: '[data-fancybox]',
            lang: GLOBAL_CONFIG.language.startsWith('zh') ? 'zh' : 'en',
            i18n: {
                zh: {
                    CLOSE: '关闭', NEXT: '下一张', PREV: '上一张',
                    ERROR: '图片加载失败，请稍后重试。',
                    PLAY_START: '播放幻灯片', PLAY_STOP: '暂停幻灯片',
                    FULL_SCREEN: '全屏', THUMBS: '缩略图', DOWNLOAD: '下载', SHARE: '分享', ZOOM: '缩放'
                }
            },
            onInit(instance) {
                // The reader can change Chinese script after the gallery was bound.
                if (document.documentElement.lang !== 'zh-TW') return;
                instance.$refs.container.find('button[title]').each(function () {
                    this.title = btf.uiText(this.title);
                });
            },
            caption() {
                return btf.uiText($(this).attr('data-caption') || '');
            },
            loop: true,
            transitionEffect: 'slide',
            protect: true,
            buttons: ['slideShow', 'fullScreen', 'thumbs', 'close'],
            hash: false
        })
    }

    if (typeof $.fancybox === 'undefined') {
        const style = document.getElementById('fancybox-style') ? Promise.resolve() : getCSS(GLOBAL_CONFIG.source.fancybox.css, 'fancybox-style');
        Promise.all([style, getScript(GLOBAL_CONFIG.source.fancybox.js)]).then(() => runFancybox($(ele))).catch(() => {});
    } else {
        runFancybox($(ele))
    }
}

// 图片加载
var jqLoadAndRun = () => {
    const $fancyboxEle = GLOBAL_CONFIG.lightbox === 'fancybox'
        ? document.querySelectorAll(':is(#article-container, .thread-body, .post-content) :is(img:not(.no-lightbox), picture)')
        : []
    const fbLengthNoZero = $fancyboxEle.length > 0
    const $jgEle = document.querySelectorAll('#article-container .gallery')
    const jgLengthNoZero = $jgEle.length > 0

    if (jgLengthNoZero || fbLengthNoZero) {
        btf.isJqueryLoad(() => {
            jgLengthNoZero && runJustifiedGallery($jgEle)
            fbLengthNoZero && addFancybox($fancyboxEle)
        })
    }
}

// 按需加载 js 或 css 文件，全部完成后调用 success 回调函数。 files: [{ path: '/js/file1.js', type: 'js' }, { path: '/css/file2.css', type: 'css' }]
window.loadFiles = function (files, success) {
    let loadedCount = 0;

    files.forEach(file => {
        let element;

        if (file.type === 'js') {
            element = document.createElement('script');
            element.src = file.path;
        } else if (file.type === 'css') {
            element = document.createElement('link');
            element.rel = 'stylesheet';
            element.href = file.path;
        }

        element.onload = () => {
            loadedCount++;
            // 所有文件加载完成后调用 success 函数
            if (loadedCount === files.length) {
                success(); 
            }
        };
        element.onerror = () => {
            // 加载失败仍然继续
            loadedCount++;
        };

        if (file.type === 'js') {
            document.body.appendChild(element);
        } else if (file.type === 'css') {
            document.head.appendChild(element);
        }
    });
}

// 側邊欄sub-menu 展開/收縮
// 解決menus在觸摸屏下，滑動屏幕menus_item_child不消失的問題（手機hover的bug)
var clickFnOfSubMenu = function () {
    document.querySelectorAll('#sidebar-menus .expand').forEach(function (e) {
        e.addEventListener('click', function () {
            this.classList.toggle('hide')
            const $dom = this.parentNode.nextElementSibling
            if (btf.isHidden($dom)) {
                $dom.style.display = 'block'
            } else {
                $dom.style.display = 'none'
            }
        })
    })


}


    window.addEventListener('touchmove', function (e) {
        const $menusChild = document.querySelectorAll('#nav .menus_item_child')
        $menusChild.forEach(item => {
            if (!btf.isHidden(item)) item.style.display = 'none'
        })
    })

// Embedded widgets can add tables outside the rendered document.
var addTableWrap = function () {
    for (const table of document.querySelectorAll('#article-container table')) {
        if (table.closest('.highlight, .table-wrap')) continue
        btf.wrap(table, 'div', '', 'table-wrap')
    }
}

// 隐藏内容
var clickFnOfTagHide = function () {
    const $hideInline = document.querySelectorAll('#article-container .hide-button')
    if ($hideInline.length) {
        $hideInline.forEach(function (item) {
            item.addEventListener('click', function (e) {
                const $this = this
                const $hideContent = $this.nextElementSibling
                $this.classList.toggle('open')
                if ($this.classList.contains('open')) {
                    if ($hideContent.querySelectorAll('.gallery').length > 0) {
                        btf.initJustifiedGallerys($hideContent.querySelectorAll('.gallery'))
                    }
                }
            })
        })
    }
}

// 文章页标签切换
var tabsFn = {
    clickFnOfTabs: function () {
        document.querySelectorAll('#article-container .tab > button').forEach(function (item) {
            item.addEventListener('click', function (e) {
                const $this = this
                const $tabItem = $this.parentNode

                if (!$tabItem.classList.contains('active')) {
                    const $tabContent = $tabItem.parentNode.nextElementSibling
                    const $siblings = btf.siblings($tabItem, '.active')[0]
                    $siblings && $siblings.classList.remove('active')
                    $tabItem.classList.add('active')
                    const tabId = $this.getAttribute('data-href').replace('#', '')
                    const childList = [...$tabContent.children]
                    childList.forEach(item => {
                        if (item.id === tabId) item.classList.add('active')
                        else item.classList.remove('active')
                    })
                    const $isTabJustifiedGallery = $tabContent.querySelectorAll(`#${tabId} .gallery`)
                    if ($isTabJustifiedGallery.length > 0) {
                        btf.initJustifiedGallerys($isTabJustifiedGallery)
                    }
                }
            })
        })
    },
    backToTop: () => {
        document.querySelectorAll('#article-container .tabs .tab-to-top').forEach(function (item) {
            item.addEventListener('click', function () {
                btf.scrollToDest(btf.getEleTop(btf.getParents(this, '.tabs')), 300)
            })
        })
    }
}

window.getTimeState = function() {
    const hour = Number(new Intl.DateTimeFormat('en-GB', {hour: '2-digit', hourCycle: 'h23', timeZone: GLOBAL_CONFIG.timeZone}).format(new Date()));
    if (!document.documentElement.lang.startsWith('zh')) {
        return hour < 6 ? 'Rest well' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    }
    if (hour < 6) return '晚安';
    if (hour < 11) return '早上好';
    if (hour < 15) return '中午好';
    if (hour < 19) return '下午好';
    return '晚上好';
},
    //深色模式切换
    switchDarkMode = () => {
        try { localStorage.removeItem("site-theme-system"); } catch {}
        "dark" === document.documentElement.getAttribute("data-theme") ? (activateLightMode(),
            saveToLocal.set("theme", "light", 2),
            void 0 !== GLOBAL_CONFIG.Snackbar && btf.snackbarShow(GLOBAL_CONFIG.Snackbar.night_to_day, false, 2000),
            $(".menu-darkmode-text").text("深色模式")) : (activateDarkMode(),
                saveToLocal.set("theme", "dark", 2),
                void 0 !== GLOBAL_CONFIG.Snackbar && btf.snackbarShow(GLOBAL_CONFIG.Snackbar.day_to_night, false, 2000),
                $(".menu-darkmode-text").text("浅色模式"));
        wjx.darkModeStatus();
    }
    , navFn = {
        switchDarkMode: switchDarkMode
    };

// The extra shortcuts remain opt-in for sites that provide a keyboard toggle.
const legacyShortcuts = new Map([
    ['k', () => wjx.keyboardToggle()],
    ['a', () => wjx.showConsole()],
    ['m', () => wjx.musicToggle()],
    ['r', () => window.toRandomPost?.()],
    ['d', () => navFn.switchDarkMode()],
]);
window.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.repeat) return;
    if (event.key === 'Escape') {
        closePostReward();
        wjx.hideLoading();
        wjx.hideConsole();
        window.rm?.hideRightMenu();
        return;
    }
    if (event.key === 'F12') {
        btf.snackbarShow('开发者模式已打开，请遵循GPL协议', false, 3000);
        return;
    }
    if (!wjx.isEditing || wjx.isEditing(event)) return;
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey &&
        event.key.toLowerCase() === 'c' && GLOBAL_CONFIG.rightMenuEnable &&
        window.rm?.rightmenuCopyText) {
        const selection = window.getSelection()?.toString();
        if (!selection) return;
        event.preventDefault();
        rm.rightmenuCopyText(selection, GLOBAL_CONFIG.copy.success);
        return;
    }
    if (!wjx_keyboard) return;
    const shortcut = wjx.shiftShortcut?.(event);
    const destination = GLOBAL_CONFIG.shortcuts?.[shortcut];
    if (destination) {
        event.preventDefault();
        pjax.loadUrl(destination);
        return;
    }
    if (shortcut === 'm' && !GLOBAL_CONFIG.navMusicEnable) return;
    if (shortcut === 'r' && !window.ASTRO_ARTICLES?.length) return;
    const action = legacyShortcuts.get(shortcut);
    if (!action) return;
    event.preventDefault();
    action();
});

//自动调整即刻短文尺寸
window.addEventListener("resize", (function () {
    document.querySelector("#waterfall") && wjx.reflashEssayWaterFall()
}
));

function dismissOutsideReward(event) {
    if (!event.target.closest?.('.post-reward') && document.querySelector('.reward-button[aria-expanded="true"]')) {
        closePostReward();
    }
}
document.addEventListener('focusin', dismissOutsideReward);
document.addEventListener('pointerdown', dismissOutsideReward);

function initializePageWidgets() {
    initializeCopyButtons();
    const reward = document.querySelector('.post-reward');
    if (reward && !reward.dataset.ready) {
        reward.dataset.ready = 'true';
        reward.querySelector('.reward-button')?.addEventListener('click', () => togglePostReward());
        reward.addEventListener('pointerenter', event => {
            if (event.pointerType === 'mouse') togglePostReward(true);
        });
        reward.addEventListener('pointerleave', () => {
            if (reward.querySelector('[data-preview]') && !reward.matches(':focus-within')) closePostReward();
        });
    }
    document.getElementById('console')?.addEventListener('wheel', e => e.preventDefault());
    initObserver();
    document.getElementById("post-comment") && owoBig();
    GLOBAL_CONFIG.source.post.dynamicBackground && coverColor();
    wjx.addPowerLinksInPostRightSide();
    if (typeof isTagsRandomColor !== 'undefined' && isTagsRandomColor) generateTagsColor();
    GLOBAL_CONFIG.isFriendLinksInFooter && wjx.addFriendLinksInFooter();
    if (GLOBAL_CONFIG.isMusic && GLOBAL_CONFIG.navMusicEnable) wjx.changeMusicBg(false);
}

const abstractHandlers = new Map();
async function initializePostAbstract(script) {
    const page = document.body;
    if (!abstractHandlers.has(script)) {
        // Legacy scripts export the same global. Capture it once for each URL,
        // before another mode can replace it or accidentally reuse it.
        const handler = window.getScript(script).then(() => {
            const initialize = window.runPostAbstract;
            window.runPostAbstract = undefined;
            return initialize;
        }, error => {
            abstractHandlers.delete(script);
            throw error;
        });
        abstractHandlers.set(script, handler);
    }
    const initialize = await abstractHandlers.get(script);
    if (page === document.body && typeof initialize === 'function') {
        return initialize.call(window);
    }
}

window.initBlogLazy = runOnce('initBlogLazy')(() => {
    initializePageWidgets();
    if (GLOBAL_CONFIG.isPost) {
        tocFn();
        const script = GLOBAL_CONFIG.source.postAi.script;
        if (script) {
            initializePostAbstract(script).catch(error => console.warn('Article summary unavailable', error));
        }
        setPostDate()
        wjx.qrcodeCreate()
    } else {
        toggleCardCategory()
        setPostDateList()
    }

    document.getElementById('rightside')?.addEventListener('click', function (e) {
        const $target = e.target.id || e.target.parentNode.id
        switch ($target) {
            case 'go-up':
                rightSideFn.scrollToTop()
                break
            case 'rightside-config':
                rightSideFn.showOrHideBtn()
                break
            case 'readmode':
                rightSideFn.switchReadMode()
                break
            case 'darkmode':
                navFn.switchDarkMode();
                break
            case 'hide-aside-btn':
                rightSideFn.hideAsideBtn()
                break
            default:
                break
        }
    })

    addTableWrap()
    clickFnOfTagHide()
    tabsFn.clickFnOfTabs()
    tabsFn.backToTop()
    jqLoadAndRun()

    clickFnOfSubMenu()
})

document.addEventListener('DOMContentLoaded', function () {
    initBlogLazy()
});

})();
