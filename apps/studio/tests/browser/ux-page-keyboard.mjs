// Exercise native sequential navigation on the mounted template without activating any action.
export async function capturePageKeyboard(page) {
  const probe = await page.evaluateHandle(() => {
    const scope = [...document.querySelectorAll('dialog:modal')].at(-1) ||
      document.querySelector('main.main-content, .login-panel');
    if (!scope) throw new Error('No visible Studio main, login panel or modal for keyboard review');
    const original = document.activeElement;
    const scroll = [document.scrollingElement, ...document.querySelectorAll('*')].filter(node =>
      node && (node.scrollHeight > node.clientHeight || node.scrollWidth > node.clientWidth));
    const offsets = new Map(scroll.map(node => [node, [node.scrollLeft, node.scrollTop]]));
    const tabindex = scope.getAttribute('tabindex');
    scope.tabIndex = -1;
    scope.focus({ preventScroll:true });

    const selector = 'button,a[href],input:not([type=hidden]),select,textarea,summary';
    function presentation(node) {
      const css = getComputedStyle(node);
      return { outline:css.outline, outlineWidth:parseFloat(css.outlineWidth), outlineStyle:css.outlineStyle,
        outlineColor:css.outlineColor, shadow:css.boxShadow, border:css.borderColor, background:css.backgroundColor };
    }
    const before = new Map();
    for (const node of scope.querySelectorAll(selector)) {
      if (node.tabIndex < 0 || node.matches(':disabled') || node.closest('[hidden],[inert]') || !node.getClientRects().length) continue;
      before.set(node, presentation(node));
      if (node.labels) for (const label of node.labels) before.set(label, presentation(label));
    }
    function inspect() {
      const el = document.activeElement;
      const label = el?.labels?.[0];
      const target = label && (el.matches('[type=checkbox],[type=radio]') || Number(getComputedStyle(el).opacity) === 0) ? label : el;
      const state = presentation(target);
      const rect = target.getBoundingClientRect();
      const left = Math.max(0, rect.left), top = Math.max(0, rect.top);
      const right = Math.min(innerWidth, rect.right), bottom = Math.min(innerHeight, rect.bottom);
      const hit = right > left && bottom > top && [.25,.5,.75].some(p => {
        const reached = document.elementFromPoint(left + (right-left)*p, top + (bottom-top)*.5);
        return target.contains(reached) || el.contains(reached) || (reached instanceof HTMLLabelElement && reached.control === el);
      });
      const indicator = [...new Set([target,el])].some(node => {
        const style = node === target ? state : presentation(node);
        const initial = before.get(node);
        return (style.outlineWidth > 0 && style.outlineStyle !== 'none' && style.outlineColor !== 'rgba(0, 0, 0, 0)') ||
          !!initial && (style.shadow !== initial.shadow || style.border !== initial.border || style.background !== initial.background);
      });
      return { tag:el.tagName, name:el.getAttribute('aria-label') || el.getAttribute('name') || el.title ||
          (el.matches('button,summary,a') ? el.textContent.trim().slice(0,70) : ''),
        native:el.matches(selector), withinScope:scope.contains(el), inert:!!el.closest('[inert]'), keyboardVisible:el.matches(':focus-visible'),
        painted:indicator, unobscured:hit, rect:rect.toJSON(), style:state, documentFocused:document.hasFocus() };
    }
    return { scope, original, offsets, tabindex, before, inspect, first:null };
  });
  try {
    // A custom tabbable can precede the first native control. Traverse it in browser order.
    const limit = await probe.evaluate(p => 1 + p.scope.querySelectorAll('[tabindex],[contenteditable]').length);
    for (let index = 0; index < limit; index++) {
      await page.keyboard.press('Tab');
      const reached = await probe.evaluate(p => !p.scope.contains(document.activeElement) || p.before.has(document.activeElement));
      if (reached) break;
    }
    const first = await probe.evaluate(async p => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      p.first = document.activeElement;
      return p.inspect();
    });
    await page.keyboard.press('Tab');
    const next = await probe.evaluate(p => ({
      isFirst:document.activeElement === p.first, leftDocument:!document.hasFocus(), tag:document.activeElement.tagName,
    }));
    await page.keyboard.down('Shift');
    try { await page.keyboard.press('Tab'); } finally { await page.keyboard.up('Shift'); }
    const returned = await probe.evaluate(p => document.activeElement === p.first && document.hasFocus());
    const issues = [];
    if (!first.native || !first.withinScope || first.inert || !first.documentFocused) issues.push('first-tab-outside-native-control');
    if (!first.keyboardVisible || !first.painted) issues.push('focus-indicator');
    if (!first.unobscured) issues.push('focus-obscured');
    if (!returned) issues.push('reverse-tab-did-not-return');
    if (next.isFirst && !next.leftDocument) {
      // One focusable control in a modal legitimately wraps to itself.
      const single = await probe.evaluate(p => p.scope.matches(':modal') &&
        [...p.before.keys()].filter(el => !el.matches('label') && el.checkVisibility() &&
          !el.closest('details:not([open]) :not(summary)')).length === 1);
      if (!single) issues.push('tab-did-not-advance');
    }
    return { scope:await probe.evaluate(p => p.scope.tagName.toLowerCase() + '.' + p.scope.className),
      first, next, returned, issues, passed:issues.length === 0 };
  } finally {
    try {
      await probe.evaluate(p => {
        if (p.tabindex === null) p.scope.removeAttribute('tabindex'); else p.scope.setAttribute('tabindex', p.tabindex);
        if (p.original === document.body) document.activeElement?.blur();
        else if (p.original?.isConnected) p.original.focus({ preventScroll:true });
        for (const [node, [x,y]] of p.offsets) {
          if (node.scrollLeft !== x || node.scrollTop !== y) node.scrollTo({left:x,top:y,behavior:'instant'});
        }
      });
    } finally { await probe.dispose(); }
  }
}
