// 初始化函数
var rm = {};

//禁止图片拖拽
rm.stopdragimg = $("img");
rm.stopdragimg.on("dragstart", function () {
    return false;
});

// 显示菜单
rm.showRightMenu = function (isTrue, x = 0, y = 0) {
    let $rightMenu = $('#rightMenu');
    $rightMenu.css('top', x + 'px').css('left', y + 'px');
    if (isTrue) {
        $rightMenu.show();
    } else {
        $rightMenu.hide();
    }
}

// 隐藏菜单
rm.hideRightMenu = function () {
    const menu = document.getElementById('rightMenu');
    const restoreFocus = menu?.contains(document.activeElement);
    rm.showRightMenu(false);
    $('#rightmenu-mask').attr('style', 'display: none');
    if (restoreFocus && rm.previousFocus?.isConnected) {
        rm.previousFocus.focus({ preventScroll: true });
    }
    rm.previousFocus = null;
}

function navigateRightMenu(event) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    if (event.key === 'Tab' || event.key === 'Escape') {
        if (event.key === 'Escape') event.preventDefault();
        rm.hideRightMenu();
        return;
    }

    const menu = event.currentTarget;
    const actions = Array.from(menu.querySelectorAll('.rightMenu-line [role="menuitem"]'));
    const shortcuts = Array.from(menu.querySelectorAll('.rightMenu-small [role="menuitem"]'));
    const items = [...actions, ...shortcuts].filter(item => item.getClientRects().length);
    if (!items.length) return;
    const current = items.indexOf(document.activeElement);
    let next;
    switch (event.key) {
        case 'Enter':
        case ' ':
            event.preventDefault();
            if (current >= 0 && !event.repeat) items[current].click();
            return;
        case 'Home': next = 0; break;
        case 'End': next = items.length - 1; break;
        case 'ArrowRight':
        case 'ArrowDown':
            next = (current + 1) % items.length;
            break;
        case 'ArrowLeft':
        case 'ArrowUp':
            next = current <= 0 ? items.length - 1 : current - 1;
            break;
        default: return;
    }
    event.preventDefault();
    items[next].focus({ preventScroll: true });
}

// 尺寸
var rmWidth = $('#rightMenu').width();
var rmHeight = $('#rightMenu').height();

// 重新定义尺寸
rm.reloadrmSize = function () {
    rmWidth = $('#rightMenu').width();
    rmHeight = $('#rightMenu').height();
}

// 获取点击的href
var domhref = '';
var domImgSrc = '';
var globalEvent = null;

// 监听右键初始化
window.oncontextmenu = function (event) {
    const menu = document.getElementById('rightMenu');
    if (menu && document.body.clientWidth > 768) {
        rememberSelectedText();
        if (!menu.contains(document.activeElement)) rm.previousFocus = document.activeElement;
        let pageX = event.clientX + 10;	//加10是为了防止显示时鼠标遮在菜单上
        let pageY = event.clientY;
        // console.log(event);

        //其他额外菜单
        let $rightMenuOther = $('.rightMenuOther');
        let $rightMenuPlugin = $('.rightMenuPlugin');
        let $rightMenuCopyText = $('#menu-copytext');
        let $rightMenuPasteText = $('#menu-pastetext');
        let $rightMenuCommentText = $('#menu-commenttext');
        let $rightMenuNewWindow = $('#menu-newwindow');
        let $rightMenuNewWindowImg = $('#menu-newwindowimg');
        let $rightMenuCopyLink = $('#menu-copylink');
        let $rightMenuCopyImg = $('#menu-copyimg');
        let $rightMenuDownloadImg = $('#menu-downloadimg');
        let $rightMenuSearch = $('#menu-search');
        let $rightMenuSearchBaidu = $('#menu-searchBaidu');
        let $rightMenuMusicToggle = $('#menu-music-toggle');
        let $rightMenuMusicBack = $('#menu-music-back');
        let $rightMenuMusicForward = $('#menu-music-forward');
        let $rightMenuMusicPlaylist = $('#menu-music-playlist');
        let $rightMenuMusicCopyMusicName = $('#menu-music-copyMusicName');
        const href = event.target.closest?.('a[href]')?.href;
        const imgsrc = event.target.currentSrc;

        // 判断模式 扩展模式为有事件
        let pluginMode = false;
        $rightMenuOther.show();
        globalEvent = event;

        // 检查是否需要复制 是否有选中文本
        if (selectTextNow && window.getSelection()) {
            pluginMode = true;
            $rightMenuCopyText.show();
            $rightMenuCommentText.toggle(Boolean(document.getElementsByClassName(GLOBAL_CONFIG.source.comments.textarea)[0]));
            $rightMenuSearch.toggle(Boolean(document.getElementById('site-search')));
            $rightMenuSearchBaidu.show();
        } else {
            $rightMenuCopyText.hide();
            $rightMenuCommentText.hide();
            $rightMenuSearchBaidu.hide();
            $rightMenuSearch.hide();
        }

        //检查是否右键点击了链接a标签
        if (href) {
            pluginMode = true;
            $rightMenuNewWindow.show();
            $rightMenuCopyLink.show();
            domhref = href;
        } else {
            $rightMenuNewWindow.hide();
            $rightMenuCopyLink.hide();
        }

        //检查是否需要复制图片
        if (imgsrc) {
            pluginMode = true;
            $rightMenuCopyImg.show();
            $rightMenuDownloadImg.show();
            $rightMenuNewWindowImg.show();
            domImgSrc = imgsrc;
        } else {
            $rightMenuCopyImg.hide();
            $rightMenuDownloadImg.hide();
            $rightMenuNewWindowImg.hide();
        }

        // 判断是否为输入框
        if (event.target.tagName.toLowerCase() === 'input' || event.target.tagName.toLowerCase() === 'textarea') {
            pluginMode = true;
            $rightMenuPasteText.show();
        } else {
            $rightMenuPasteText.hide();
        }

        //判断是否是音乐
        const navMusicEl = document.querySelector("#nav-music");
        if (navMusicEl && navMusicEl.contains(event.target)) {
            pluginMode = true;
            $rightMenuMusicToggle.show();
            $rightMenuMusicBack.show();
            $rightMenuMusicForward.show();
            $rightMenuMusicPlaylist.show();
            $rightMenuMusicCopyMusicName.show();
        } else {
            $rightMenuMusicToggle.hide();
            $rightMenuMusicBack.hide();
            $rightMenuMusicForward.hide();
            $rightMenuMusicPlaylist.hide();
            $rightMenuMusicCopyMusicName.hide()
        }

        // 如果不是扩展模式则隐藏扩展模块
        if (pluginMode) {
            $rightMenuOther.hide();
            $rightMenuPlugin.show();
        } else {
            $rightMenuPlugin.hide()
        }

        rm.reloadrmSize()

        // 鼠标默认显示在鼠标右下方，当鼠标靠右或考下时，将菜单显示在鼠标左方\上方
        if (pageX + rmWidth > window.innerWidth) {
            pageX -= rmWidth + 10;
        }
        if (pageY + rmHeight > window.innerHeight) {
            pageY -= pageY + rmHeight - window.innerHeight;
        }

        rm.showRightMenu(true, pageY, pageX);
        $('#rightmenu-mask').attr('style', 'display: flex');
        menu.focus({ preventScroll: true });
        return false;
    }
};

// 下载图片状态
rm.downloadimging = false;

// 复制图片到剪贴板
rm.writeClipImg = async function (imgsrc) {
    rm.hideRightMenu();
    if (rm.downloadimging) return;
    rm.downloadimging = true;
    try {
        await copyImage(imgsrc);
        btf.snackbarShow(GLOBAL_CONFIG.copy.success);
    } catch {
        btf.snackbarShow(GLOBAL_CONFIG.copy.failed);
    } finally {
        rm.downloadimging = false;
    }
}

function imageToBlob(imageURL) {
    return btf.imageToBlob(imageURL);
}

async function copyImage(imageURL) {
    const item = new ClipboardItem({'image/png': imageToBlob(imageURL)});
    await navigator.clipboard.write([item]);
}

rm.switchDarkMode = function () {
    navFn.switchDarkMode();
    rm.hideRightMenu();
}

rm.copyUrl = btf.copyText;

// 复制时加上版权信息
rm.rightmenuCopyText = async function (txt, successMessage) {
    let result = txt;
    if (GLOBAL_CONFIG.copyright.enable) {
        const copyright = GLOBAL_CONFIG.copyright
        if (txt.length > copyright.limitCount) {
            result = txt + '\n' + '\n' +
            copyright.languages.author + '\n' +
            copyright.languages.link + window.location.href + '\n' +
            copyright.languages.source + '\n' +
            copyright.languages.info
        }
    }
    const copied = await btf.copyText(result);
    rm.hideRightMenu();
    if (!copied) btf.snackbarShow(GLOBAL_CONFIG.copy.failed);
    else if (successMessage) btf.snackbarShow(successMessage);
    return copied;
}

rm.copyPageUrl = function () {
    rm.hideRightMenu();
    return btf.copyPageUrl();
}

rm.sharePage = rm.copyPageUrl;

// 复制当前选中文本
var selectTextNow = '';
document.onmouseup = document.ondbclick = rememberSelectedText;

function rememberSelectedText() {
    selectTextNow = window.getSelection()?.toString() || '';
}

// 读取剪切板
rm.readClipboard = async function () {
    const target = globalEvent?.target;
    if (!target) return;
    try {
        const text = await navigator.clipboard.readText();
        if (target.isConnected) rm.insertAtCaret(target, text);
    } catch {
        btf.snackbarShow(GLOBAL_CONFIG.i18n.paste_failed);
    }
}

// 粘贴文本到焦点
rm.insertAtCaret = function (elemt, value) {
    const startPos = elemt.selectionStart,
        endPos = elemt.selectionEnd;
    if (document.selection) {
        elemt.focus();
        var sel = document.selection.createRange();
        sel.text = value;
        elemt.focus();
    } else {
        if (startPos || startPos == '0') {
            var scrollTop = elemt.scrollTop;
            elemt.value = elemt.value.substring(0, startPos) + value + elemt.value.substring(endPos, elemt.value.length);
            elemt.focus();
            elemt.selectionStart = startPos + value.length;
            elemt.selectionEnd = startPos + value.length;
            elemt.scrollTop = scrollTop;
        } else {
            elemt.value += value;
            elemt.focus();
        }
    }
    elemt.dispatchEvent(new Event('input', { bubbles: true }));
}

//粘贴文本
rm.pasteText = function () {
    rm.hideRightMenu();
    return rm.readClipboard();
}

//引用到评论
rm.rightMenuCommentText = function (txt) {
    rm.hideRightMenu();
    const input = document.getElementsByClassName(GLOBAL_CONFIG.source.comments.textarea)[0];
    const comments = document.getElementById('post-comment');
    if (!input || !comments) return;
    let evt = document.createEvent('HTMLEvents');
    evt.initEvent('input', true, true);
    let inputValue = replaceAll(txt, '\n', '\n> ')
    input.value = '> ' + inputValue + '\n\n';
    input.dispatchEvent(evt);
    var domTop = comments.offsetTop;
    window.scrollTo(0, domTop - 80);
    input.focus();
    input.setSelectionRange(-1, -1);
    if (document.getElementById("comment-tips")) {
        document.getElementById("comment-tips").classList.add("show");
    }
}

//替换所有内容
function replaceAll(string, search, replace) {
    return string.split(search).join(replace);
}

// 百度搜索
rm.searchBaidu = function () {
    window.open('https://www.baidu.com/s?wd=' + encodeURIComponent(selectTextNow), '_blank', 'noopener');
    rm.hideRightMenu();
}

//分享链接
rm.copyLink = function () {
    return rm.rightmenuCopyText(domhref, GLOBAL_CONFIG.copy.success);
}

function addRightMenuClickEvent() {
    const menu = document.getElementById('rightMenu');
    if (menu) menu.onkeydown = navigateRightMenu;
    document.getElementById('rightmenu-mask')?.addEventListener('wheel', rm.hideRightMenu);
    document.getElementById('rightMenu')?.addEventListener('wheel', rm.hideRightMenu);
    // 添加点击事件
    $('#menu-backward').on('click', function () {
        window.history.back();
        rm.hideRightMenu();
    });
    $('#menu-forward').on('click', function () {
        window.history.forward();
        rm.hideRightMenu();
    });
    $('#menu-refresh').on('click', function () {
        window.location.reload();
    });
    $('#menu-top').on('click', function () {
        btf.scrollToDest(0, 500);
        rm.hideRightMenu();
    });
    $('.menu-link').on('click', rm.hideRightMenu);
    $('#menu-darkmode').on('click', rm.switchDarkMode);
    $('#menu-home').on('click', function () {
        window.location.href = window.location.origin;
    });
    $('#menu-randomPost').on('click', function () {
        toRandomPost()
    });
    $('#menu-commentBarrage').on('click', wjx.switchCommentBarrage);
    $('#rightmenu-mask').on('click', rm.hideRightMenu);
    $('#rightmenu-mask').contextmenu(function () {
        rm.hideRightMenu();
        return false;
    });
    $('#menu-translate').on('click', function () {
        rm.hideRightMenu();
    });
    $('#menu-copy').on('click', rm.copyPageUrl);
    $('#menu-pastetext').on('click', rm.pasteText);
    $('#menu-copytext').on('click', function () {
        rm.rightmenuCopyText(selectTextNow, GLOBAL_CONFIG.copy.success);
    });
    $('#menu-commenttext').on('click', function () {
        rm.rightMenuCommentText(selectTextNow);
    });
    $('#menu-newwindow').on('click', function () {
        window.open(domhref);
        rm.hideRightMenu();
    });
    $('#menu-copylink').on('click', rm.copyLink);
    $('#menu-downloadimg').on('click', function () {
        wjx.downloadImage(domImgSrc, 'img-from-wondershine');
    });
    $('#menu-newwindowimg').on('click', function () {
        window.open(domImgSrc, "_blank");
        rm.hideRightMenu();
    });
    $('#menu-copyimg').on('click', function () {
        rm.writeClipImg(domImgSrc);
    });
    $('#menu-searchBaidu').on('click', rm.searchBaidu);
    //音乐
    $('#menu-music-toggle').on('click', wjx.musicToggle);
    $('#menu-music-back').on('click', wjx.musicSkipBack);
    $('#menu-music-forward').on('click', wjx.musicSkipForward);
    $('#menu-music-copyMusicName').on('click', function () {
        rm.rightmenuCopyText(wjx.musicGetName(), GLOBAL_CONFIG.copy.success);
    });
}
