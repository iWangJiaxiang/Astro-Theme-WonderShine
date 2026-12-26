const coast = document.querySelector<SVGSVGElement>('#coast')!;
const underline = document.querySelector<SVGSVGElement>('.ink svg')!;
const birds = coast.querySelector<SVGGElement>('#birds')!;
const control = document.querySelector<HTMLButtonElement>('#motion')!;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

// Map the underline to scene coordinates so the flight starts at its tip.
function placeLetter(bounds: DOMRect, left: number, top: number, width: number, height: number) {
  const line = underline.getBoundingClientRect();
  const scaleX = width / bounds.width;
  const scaleY = height / bounds.height;
  const lineX = left + (line.left - bounds.left) * scaleX;
  const lineY = top + (line.top - bounds.top) * scaleY;
  const unitX = line.width * scaleX / 240;
  const unitY = line.height * scaleY / 24;
  const signature = 'translate(' + lineX + ' ' + lineY + ') scale(' + unitX + ' ' + unitY + ')';
  coast.getElementById('signature').setAttribute('transform', signature);

  const startX = lineX + 227 * unitX;
  const startY = lineY + 9 * unitY;
  const right = left + width;
  let route = 'M' + startX + ' ' + startY;
  if (width < 960 || right - startX < 220) {
    // Keep the loop to the right of the copy and buttons on narrow screens.
    const edge = right - width * .049;
    const crest = Math.min(startY - 8, 306);
    route += ' C' + edge + ' ' + crest + ' ' + edge + ' 305 ' + edge + ' 369';
    route += ' C' + edge + ' 507 ' + (edge - 112) + ' 533 ' + (edge - 83) + ' 475';
    route += ' C' + (edge - 61) + ' 435 ' + edge + ' 499 1296 551';
  } else {
    route += ' C' + (startX + 103) + ' ' + startY + ' 1495 171 1496 310';
    route += ' C1496 445 1327 445 1364 343 C1392 265 1530 365 1419 461 Q1376 501 1296 551';
  }
  coast.getElementById('mail-route').setAttribute('d', route);
  coast.getElementById('trail').setAttribute('d', route);
  const planeSize = Math.min(1.05, Math.max(.746, width / 905));
  coast.getElementById('paper-plane').setAttribute('transform', 'scale(' + planeSize + ')');
}

// Keep the lantern at x=1296 in view. Shorten the cliff on phones to make room for the boat.
function frameCoast() {
  const bounds = coast.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  const ratio = bounds.width / bounds.height;
  const height = Math.max(870, Math.min(1190, 1600 / ratio));
  const width = Math.min(1600, height * ratio);
  const left = Math.max(0, Math.min(1600 - width, 1296 - width * .708));
  const top = 1000 - height;

  placeLetter(bounds, left, top, width, height);
  coast.setAttribute('viewBox', [left, top, width, height].join(' '));

  const compact = width < 950;
  const boatX = Math.max(481, left + width * .111);
  const boatY = compact ? 765 : 793;
  const boatScale = compact ? .64 : 1;
  const anchor = 'translate(' + boatX + ' ' + boatY + ') scale(' + boatScale + ') translate(-481 -793)';
  coast.getElementById('boat-anchor').setAttribute('transform', anchor);
  coast.getElementById('sail-trace').setAttribute('transform', anchor);

  const cliff = compact ? 'translate(1296 0) scale(.61 1) translate(-1296 0)' : '';
  for (const id of ['promontory', 'cliff-trace', 'rock-trees']) {
    coast.getElementById(id).setAttribute('transform', cliff);
  }
  // When the left pine falls out of frame, keep the sun and its reflection beside the sail.
  const sunX = left < 230 ? 337 : boatX + 128 * boatScale;
  const sunY = compact ? 581 : 617;
  const sunlight = `translate(${sunX} ${sunY}) scale(${boatScale})`;
  coast.getElementById('sunlight').setAttribute('transform', sunlight);
  coast.getElementById('glare').setAttribute('transform', sunlight);
  coast.getElementById('sun-track').setAttribute('transform', `translate(${sunX} 739) scale(${boatScale})`);
  if (ratio < 1.23) {
    birds.style.translate = '-78px 104px';
  } else if (ratio > 1.68 || bounds.height <= 560) {
    birds.style.translate = '100px 18px';
  } else {
    birds.style.translate = '0 0';
  }
}

// All movement shares the SVG clock. Visibility changes must preserve a manual pause.
let pausedByUser = reducedMotion.matches;
let inView = true;
const starter = document.querySelector<HTMLDialogElement>('#start')!;

function syncPlayback() {
  if (pausedByUser || !inView || document.hidden || starter.open) {
    coast.pauseAnimations();
  } else {
    coast.unpauseAnimations();
  }
  const label = pausedByUser ? '播放动画' : '暂停动画';
  control.toggleAttribute('data-paused', pausedByUser);
  control.setAttribute('aria-label', label);
  control.title = label;
}

function resetPlayback(still: boolean) {
  pausedByUser = still;
  coast.setCurrentTime(still ? 5.32 : 0);
  syncPlayback();
}

if (CSS.supports('color', 'light-dark(white, black)')) {
  const framing = new ResizeObserver(frameCoast);
  framing.observe(coast);
  framing.observe(underline);
  document.fonts.ready.then(frameCoast);
  frameCoast();

  control.addEventListener('click', () => {
    pausedByUser = !pausedByUser;
    syncPlayback();
  });
  document.getElementById('restart')!.addEventListener('click', () => resetPlayback(false));
  reducedMotion.addEventListener('change', () => resetPlayback(reducedMotion.matches));
  document.addEventListener('visibilitychange', syncPlayback);
  // Some mobile browsers support modal dialogs without dispatching a toggle event.
  new MutationObserver(syncPlayback).observe(starter, { attributes: true, attributeFilter: ['open'] });
  const visibleFraction = .35;
  new IntersectionObserver(([entry]) => {
    inView = entry.intersectionRatio >= visibleFraction;
    syncPlayback();
  }, { threshold: visibleFraction }).observe(coast);

  if (reducedMotion.matches) resetPlayback(true);
  coast.setAttribute('data-ready', '');
  document.getElementById('playback')!.hidden = false;
} else {
  coast.pauseAnimations();
}
