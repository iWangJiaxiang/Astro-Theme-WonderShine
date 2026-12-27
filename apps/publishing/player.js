import artwork from './artwork.html?raw';
import './artwork.css';

// Only bundled SVGs enter this template. No network requests are made while playing.
function installArtwork(figure) {
  const template = document.createElement('template');
  template.innerHTML = artwork;
  figure.append(template.content.querySelector('.ws-defs'));
  for (const drawing of template.content.querySelectorAll('[data-drawing]')) {
    const place = drawing.dataset.drawing;
    figure.querySelector('[data-place="' + place + '"] .ws-art').replaceChildren(drawing);
  }
  for (const route of figure.querySelectorAll('.ws-route')) {
    for (const kind of ['ws-direction', 'ws-parcel', 'ws-request']) {
      const packet = document.createElement('span');
      packet.className = kind;
      route.append(packet);
    }
  }
}

// The DOM shows the finished chapter. Temporary transforms and opacity animate into it.
// A route always runs left to right in its own coordinates, even in the two-row layout.
function animateScene(figure, scene, animations) {
  const routes = figure.querySelectorAll('.ws-route');
  function move(target, frames, delay, duration, easing = 'ease-in-out') {
    const element = typeof target === 'string' ? figure.querySelector(target) : target;
    const animation = element.animate(frames, { delay, duration, easing, fill: 'backwards' });
    animations.push(animation);
    return animation;
  }

  function transfer(route, start, request = false) {
    const wire = routes[route];
    if (request) {
      // Point back to the origin until the request has crossed this segment.
      move(wire.querySelector('.ws-direction'), { transform: ['rotate(180deg)', 'rotate(180deg)'] }, 0, start + 580);
    }
    const packet = wire.querySelector(request ? '.ws-request' : '.ws-parcel');
    const direction = request ? ['translateX(100%)', 'translateX(0)'] : ['translateX(0)', 'translateX(100%)'];
    move(packet, { transform: direction, opacity: [0, 1, 1, 1, 0] }, start, 580, 'linear');
  }

  function write() {
    move('.ws-paper-in-folder', { transform: ['translateY(8px)', 'translateY(-6px)', 'none'] }, 0, 920);
    move('.ws-edit-pencil', {
      transform: ['translate(-24px,-4px)', 'translate(-13px,6px)', 'translate(-6px,-3px)', 'translate(3px,4px)', 'none'],
    }, 300, 1150);
  }

  function build(start) {
    move('.ws-dial', { transform: ['rotate(-70deg)', 'rotate(105deg)', 'rotate(0deg)'] }, start, 880);
    move('.ws-scanner', { transform: ['none', 'translateY(44px)', 'none'], opacity: [0, 1, 0] }, start, 860);
    if (scene === 'build') {
      move('.ws-pages', { transform: ['translateY(58px)', 'none'] }, start, 760);
    } else {
      move('.ws-cloud', { transform: ['none', 'translateY(-8px)', 'none'] }, start, 820);
    }
  }

  function cache(start) {
    move('.ws-cache-file', { transform: ['translateY(8px)', 'translateY(-5px)', 'none'] }, start, 550);
    move('.ws-cache-check', { transform: ['scale(0)', 'scale(1.18)', 'none'] }, start + 100, 480);
  }

  function click() {
    move('.ws-pointer', { transform: ['translate(13px,13px)', 'scale(.88)', 'none'] }, 0, 510);
    move('.ws-click-ring', { transform: ['scale(.2)', 'scale(1.4)'], opacity: [0, 1, 0] }, 260, 540);
  }

  function reveal(selector, start, pending, placeholder) {
    const picture = figure.querySelector(selector);
    const status = picture.closest('.ws-stop').querySelector('.ws-legend span');
    const result = status.textContent;
    status.textContent = pending;
    if (placeholder) move(placeholder, { opacity: [1, 0] }, start, 350);
    const appearance = move(picture, { opacity: [0, 1] }, start, 350);
    appearance.onfinish = () => { status.textContent = result; };
  }

  if (scene === 'write') {
    write();
  } else if (scene === 'build') {
    transfer(0, 250);
    reveal('.ws-processor-running', 680, '正在构建', '.ws-processor-idle');
    build(720);
  } else if (scene === 'deploy') {
    transfer(1, 250);
    reveal('.ws-cache-picture', 750, '正在部署', '.ws-cache-globe');
    cache(750);
  } else if (scene === 'read' || scene === 'hit') {
    click();
    transfer(2, 320, true);
    cache(870);
    transfer(2, 1140);
    reveal('.ws-browser-art', 1650, '等待响应', '.ws-browser-empty');
  } else if (scene === 'edit') {
    write();
    reveal('[data-place="source"] .ws-evening', 770, '同步新封面');
    move('.ws-clock-hand', { transform: ['rotate(0deg)', 'rotate(320deg)'] }, 1100, 1800);
    transfer(2, 1600, true);
    transfer(2, 2250);
  } else if (scene === 'miss' || scene === 'purge') {
    click();
    transfer(2, 310, true);
    transfer(1, 860, true);
    transfer(0, 1410, true);
    transfer(0, 1960);
    build(2450);
    transfer(1, 3140);
    cache(3640);
    transfer(2, 3860);
    if (scene === 'miss') {
      reveal('.ws-processor-running', 2450, '读取正文', '.ws-processor-idle');
      reveal('.ws-cache-picture', 3640, '尚无缓存', '.ws-cache-globe');
      reveal('.ws-browser-art', 4380, '等待响应', '.ws-browser-empty');
    } else {
      reveal('[data-place="builder"] .ws-evening', 2450, '读取新正文');
      reveal('.ws-cache-picture', 3640, '缓存已清除', '.ws-cache-globe');
      reveal('[data-place="reader"] .ws-evening', 4380, '等待新版');
    }
  }
}

export function mount(figure, playNow = false) {
  const toggle = figure.querySelector('.ws-toggle');
  const chapters = [...figure.querySelectorAll('[data-chapter]')];
  const captions = figure.querySelector('.ws-captions');
  const states = figure.querySelectorAll('.ws-legend span');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const animations = [];
  let chapterIndex = -1;
  let autoplay = !reduceMotion.matches;
  let playing = false;
  let inView = false;
  let singleChapter = false;

  installArtwork(figure);
  if (!Element.prototype.animate) return;

  function cancelAnimations() {
    for (const animation of animations) {
      animation.onfinish = null;
      animation.cancel();
    }
    animations.length = 0;
  }

  function updatePlayback() {
    const run = playing && inView && !document.hidden && !document.querySelector('dialog[open]');
    for (const animation of animations) {
      if (animation.playState === 'finished') continue;
      if (run) animation.play();
      else animation.pause();
    }
    const atEnd = !animations.length && chapterIndex === chapters.length - 1;
    const label = playing ? '暂停演示' : atEnd ? '重播演示' : '播放演示';
    toggle.title = label;
    toggle.setAttribute('aria-label', label);
    if (playing) toggle.dataset.icon = 'pause';
    else if (atEnd) toggle.dataset.icon = 'replay';
    else delete toggle.dataset.icon;
  }

  function showChapter(index) {
    autoplay = false;
    cancelAnimations();
    chapterIndex = index;
    const button = chapters[index];
    const scene = button.dataset.chapter;
    figure.dataset.scene = scene;
    for (const chapter of chapters) chapter.removeAttribute('aria-current');
    button.setAttribute('aria-current', 'step');
    for (const caption of captions.children) caption.setAttribute('aria-hidden', 'true');
    captions.children[index + 1].removeAttribute('aria-hidden');
    const labels = button.dataset.states.split('|');
    states.forEach((state, position) => { state.textContent = labels[position]; });

    if (playing) {
      if (!reduceMotion.matches) animateScene(figure, scene, animations);
      // Use the progress line as a chapter clock instead of polling on every frame.
      const duration = scene === 'miss' || scene === 'purge' ? 6500 : 5000;
      const clock = button.querySelector('i').animate(
        { transform: ['scaleX(0)', 'scaleX(1)'] }, { duration }
      );
      animations.push(clock);
      clock.onfinish = () => {
        if (!singleChapter && index + 1 < chapters.length) {
          showChapter(index + 1);
        } else {
          cancelAnimations();
          playing = false;
          updatePlayback();
        }
      };
    }
    updatePlayback();
  }

  toggle.addEventListener('click', () => {
    playing = !playing;
    if (playing && !animations.length) {
      singleChapter = false;
      captions.setAttribute('aria-live', 'off');
      showChapter((chapterIndex + 1) % chapters.length);
    } else {
      updatePlayback();
    }
  });

  chapters.forEach((button, index) => {
    button.addEventListener('click', () => {
      singleChapter = true;
      playing = !reduceMotion.matches;
      captions.setAttribute('aria-live', 'polite');
      showChapter(index);
    });
  });

  reduceMotion.addEventListener('change', () => {
    if (!reduceMotion.matches) return;
    autoplay = false;
    playing = false;
    if (chapterIndex >= 0) showChapter(chapterIndex);
  });
  document.addEventListener('visibilitychange', updatePlayback);
  const modalObserver = new MutationObserver(updatePlayback);
  for (const dialog of document.querySelectorAll('dialog')) {
    modalObserver.observe(dialog, { attributes: true, attributeFilter: ['open'] });
  }
  const visibility = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    if (autoplay && entry.intersectionRatio >= .6) {
      playing = true;
      showChapter(0);
    } else {
      updatePlayback();
    }
  }, { threshold: [0, .6] });
  visibility.observe(figure);
  figure.setAttribute('data-ready', '');
  if (playNow) {
    playing = true;
    showChapter(0);
  } else {
    updatePlayback();
  }
}
