export {};

function initHomeHighlights() {
  const panel=document.querySelector<HTMLElement>('[data-home-highlights]');
  if (!panel || panel.dataset.ready) return;
  panel.dataset.ready='true';
  const slides=Array.from(panel.querySelectorAll<HTMLAnchorElement>('.home-slide'));
  const controls=panel.querySelector<HTMLElement>('.home-slide-controls');
  const scope=panel.closest<HTMLElement>('#body-wrap');
  let current=0;
  function syncColor() {
    const color = slides[current]?.dataset.coverColor;
    if (color) scope?.style.setProperty('--home-cover-color', color);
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
  const bodies = Array.from(list.querySelectorAll<HTMLElement>('.home-thread'));
  const updateClip = () => {
    // Leave room for actions and references when three short posts share the panel.
    const compact = bodies.length >= 3 && bodies.every(body => {
      const lineHeight = parseFloat(getComputedStyle(body).lineHeight);
      return body.getBoundingClientRect().height <= 3 * lineHeight + 0.5;
    });
    list.toggleAttribute('data-compact', compact);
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
