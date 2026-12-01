export {};

interface CoverSampler {
  getColor(source:HTMLCanvasElement, options:{algorithm:'dominant'; ignoredColor:number[]}):{hex:string; value:number[]};
}
const browser = window as Window & {
  getScript?:(url:string)=>Promise<unknown>;
  FastAverageColor?: new () => CoverSampler;
};

function initHomeHighlights() {
  const panel=document.querySelector<HTMLElement>('[data-home-highlights]');
  if (!panel || panel.dataset.ready) return;
  panel.dataset.ready='true';
  const slides=Array.from(panel.querySelectorAll<HTMLAnchorElement>('.home-slide'));
  const controls=panel.querySelector<HTMLElement>('.home-slide-controls');
  const scope=panel.closest<HTMLElement>('#body-wrap');
  const colors=new WeakMap<HTMLImageElement,string>();
  let current=0;
  async function syncColor() {
    const slide=slides[current];
    const image=slide?.querySelector('img');
    const apply=(color?:string)=>{
      if (!scope || !panel?.isConnected || slides[current]!==slide) return;
      if (color) scope.style.setProperty('--home-cover-color',color);
      else scope.style.removeProperty('--home-cover-color');
    };
    if (!image || colors.has(image)) {
      apply(image ? colors.get(image) : undefined);
      return;
    }
    try {
      if (!browser.FastAverageColor) await browser.getScript?.('/libs/fast-average-color/index.browser.min.js');
      if (!panel?.isConnected || slides[current]!==slide) return;
      if (!browser.FastAverageColor) return apply();
      await image.decode();
      const url = new URL(image.currentSrc || image.src, location.href);
      let source = image;
      if (url.origin !== location.origin) {
        source = new Image();
        source.crossOrigin = 'anonymous';
        source.src = url.href;
        await source.decode();
      }
      // The full-image draw also gives viewBox-only SVGs a concrete raster viewport.
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 48;
      const context = canvas.getContext('2d');
      if (!context) return apply();
      context.drawImage(source, 0, 0, canvas.width, canvas.height);
      const sample = new browser.FastAverageColor().getColor(canvas, {algorithm:'dominant', ignoredColor:[0,0,0,0]});
      if (!sample.value[3]) return apply();
      colors.set(image,sample.hex);
      apply(sample.hex);
    } catch {
      apply();
    }
  }
  syncColor();
  if (controls) {
    controls.hidden=false;
    const counter=controls.querySelector('span')!;
    const carousel=controls.parentElement!;
    const dots=controls.querySelectorAll<HTMLButtonElement>('[data-page]');
    function advance(step:number) {
      if (!step) return;
      carousel.dataset.step=String(Math.sign(step));
      dots[current].setAttribute('aria-pressed','false');
      slides[current].inert=true;
      slides[current].hidden=true;
      current=(current+step+slides.length)%slides.length;
      dots[current].setAttribute('aria-pressed','true');
      slides[current].hidden=false;
      slides[current].inert=false;
      counter.textContent=`${current+1} / ${slides.length}`;
      syncColor();
    }
    dots.forEach((dot,i)=>dot.addEventListener('click',()=>advance(i-current)));
    controls.querySelectorAll<HTMLButtonElement>('[data-step]').forEach(button=>{
      button.addEventListener('click',()=>advance(Number(button.dataset.step)));
    });
    let start:Touch|undefined;
    let suppressClickUntil=0;
    carousel.addEventListener('touchstart',event=>{
      start=event.touches.length===1 ? event.touches[0] : undefined;
    },{passive:true});
    carousel.addEventListener('touchcancel',()=>{start=undefined});
    carousel.addEventListener('touchend',event=>{
      if (!start) return;
      const touch=event.changedTouches[0];
      const dx=touch.clientX-start.clientX, dy=touch.clientY-start.clientY;
      start=undefined;
      if (Math.abs(dx)>48 && Math.abs(dx)>1.5*Math.abs(dy)) {
        suppressClickUntil=performance.now()+350;
        advance(dx<0?1:-1);
      }
    },{passive:true});
    carousel.addEventListener('click',event=>{
      if (performance.now()<suppressClickUntil) {event.preventDefault();event.stopPropagation();}
    },true);
    carousel.addEventListener('keydown',event=>{
      if (event.key!=='ArrowLeft' && event.key!=='ArrowRight') return;
      event.preventDefault();
      const focusedSlide=slides[current]===document.activeElement;
      advance(event.key==='ArrowRight'?1:-1);
      if (focusedSlide) slides[current].focus();
      else if (document.activeElement?.hasAttribute('data-page')) dots[current].focus();
    });
  }

  const clip=panel.querySelector<HTMLElement>('.home-feed-clip');
  const list=clip?.querySelector('ol');
  if (!clip || !list) return;
  const updateClip=()=>{
    const bounds=clip.getBoundingClientRect();
    const overflow=list.getBoundingClientRect().bottom>bounds.bottom+1;
    clip.toggleAttribute('data-overflow',overflow);
    for (const link of list.querySelectorAll('a')) {
      link.inert=overflow && link.getBoundingClientRect().top>=bounds.bottom-1;
    }
  };
  const observer=new ResizeObserver(updateClip);
  observer.observe(clip);
  observer.observe(list);
  updateClip();
  document.addEventListener('astro:before-swap',()=>observer.disconnect(),{once:true});
}
initHomeHighlights();
document.addEventListener('astro:page-load',initHomeHighlights);
