import {createProvider, searchMatches, SearchSession, type SearchConfig, type SearchPage} from '../components/search/provider';

type SearchWindow = Window & {
  btf?: {
    uiText(text: string): string;
    toSimplified?(text: string): string;
    toTraditional?(text: string): string;
  };
  GLOBAL_CONFIG?: {search?: SearchConfig; translate?: {defaultEncoding?: number}};
  wjx?: {shiftShortcut?: (event: KeyboardEvent) => string | undefined};
  selectTextNow?: string;
  rm?: {hideRightMenu?: () => void};
};
const host = window as SearchWindow;
const displayText = (text: string) => host.btf?.uiText?.(text) ?? text;
let dispose: (() => void) | undefined;
let initializedDialog: HTMLDialogElement | null = null;
// Keep just the last results the reader left, in memory for this tab.
let lastResults: {from: string; query: string; page: number; scrollTop: number} | undefined;
document.addEventListener('astro:before-swap', () => {dispose?.(); dispose = undefined; initializedDialog = null;});
document.addEventListener('astro:page-load', () => {
  const dialog = document.querySelector<HTMLDialogElement>('#site-search');
  if (dialog === initializedDialog) return;
  dispose?.();
  initializedDialog = dialog;
  dispose = dialog ? initSearch(dialog) : undefined;
});

function initSearch(dialog: HTMLDialogElement) {
  const listeners = new AbortController();
  const get = <T extends HTMLElement>(selector: string) => dialog.querySelector<T>(selector)!;
  const input = get<HTMLInputElement>('#search-query');
  const form = get<HTMLFormElement>('.search-form');
  const feedback = get('.search-feedback'), results = get<HTMLOListElement>('#search-results');
  const resultPanel = get('.search-body');
  const title = get('.search-state-title'), detail = get('.search-state-detail'), status = get('.search-status');
  const retry = get<HTMLButtonElement>('.search-retry'), clear = get<HTMLButtonElement>('.search-clear'), browse = get<HTMLAnchorElement>('.search-browse');
  const pager = get('.search-pager'), previous = get<HTMLButtonElement>('.search-prev'), next = get<HTMLButtonElement>('.search-next');
  const labels = JSON.parse(dialog.dataset.labels || '{}') as Record<string, string>;
  const label = (key: string, values: Record<string, string | number> = {}) =>
    displayText(labels[key] || key).replace(/\{(\w+)\}/g, (match, key: string) => String(values[key] ?? match));
  const session = new SearchSession(createProvider(host.GLOBAL_CONFIG?.search || {engine:''}, dialog.dataset.siteUrl || location.origin));
  let timer: ReturnType<typeof setTimeout> | undefined, query = '', page = 0, opener: HTMLElement | null = null, oldOverflow = '';
  let composing = false;
  const cancel = () => { clearTimeout(timer); session.cancel(); };
  function state(value: 'initial' | 'loading' | 'results' | 'empty' | 'error') {
    dialog.dataset.state = value;
    results.hidden = value !== 'results';
    feedback.hidden = value === 'initial' || value === 'results';
    retry.hidden = browse.hidden = value !== 'error'; pager.hidden = true;
    results.replaceChildren();
    resultPanel.scrollTop = 0;
    clear.hidden = !input.value;
    get('.search-key-hint').hidden = value !== 'results';
    const key = {initial:'search_ready',loading:'loading',results:'search_matches',empty:'search_no_results',error:'search_error'}[value];
    title.textContent = status.textContent = label(key);
    detail.textContent = value === 'empty' ? label('search_no_results_detail', {query}) : value === 'error' ? label('search_error_detail') : '';
    get('.search-state-icon').textContent = value === 'error' ? '!' : '⌕';
  }
  // Never interpret search index strings as HTML, including highlighted fragments.
  function highlighted(element: HTMLElement, content: string, phrase: string) {
    let offset = 0;
    for (const match of searchMatches(content, phrase)) {
      element.append(document.createTextNode(content.slice(offset, match.index)));
      const mark = document.createElement('mark');
      mark.textContent = match[0];
      element.append(mark);
      offset = match.index + match[0].length;
    }
    element.append(document.createTextNode(content.slice(offset)));
  }
  // Markdown indexes can include literal paths and code. Keep them identical
  // to the article, including when the rest of the page changes script.
  function renderExcerpt(element: HTMLElement, text: string, matchedQuery: string) {
    let offset = 0;
    for (const match of text.matchAll(/`([^`]+)`/g)) {
      highlighted(element, displayText(text.slice(offset, match.index)), displayText(matchedQuery));
      const code = document.createElement('code');
      highlighted(code, match[1], matchedQuery);
      element.append(code);
      offset = match.index + match[0].length;
    }
    highlighted(element, displayText(text.slice(offset)), displayText(matchedQuery));
  }
  function render(response: SearchPage, matchedQuery: string) {
    state(response.items.length ? 'results' : 'empty');
    const phrase = displayText(matchedQuery);
    for (const item of response.items) {
      const li = document.createElement('li'), link = document.createElement('a');
      link.className = 'search-result'; link.href = item.url;
      for (const [kind, content] of [['title',item.title], ['section',item.section], ['excerpt',item.excerpt]]) {
        if (!content) continue;
        const span = document.createElement('span');
        span.className = `search-result-${kind}`;
        if (kind === 'excerpt') renderExcerpt(span, content, matchedQuery);
        else highlighted(span, displayText(content), phrase);
        link.append(span);
      }
      li.append(link); results.append(li);
    }
    if (response.items.length) status.textContent = label('search_matches', {count:response.total});
    pager.hidden = response.pages <= 1;
    previous.disabled = page === 0; next.disabled = page + 1 >= response.pages;
    get('.search-page').textContent = label('search_page', {current:page + 1,total:response.pages});
    if (lastResults?.from === location.href && lastResults.query === input.value && lastResults.page === page) {
      resultPanel.scrollTop = lastResults.scrollTop;
      lastResults = undefined;
    }
  }
  async function search(targetPage = 0) {
    cancel(); query = input.value.trim(); page = targetPage;
    if (!query) { state('initial'); return; }
    state('loading');
    try {
      // Keep literal matches first. Pasted titles may use a different script
      // from the original text in the index, regardless of the display setting.
      let matchedQuery = query;
      let response = await session.run(matchedQuery, page);
      if (response && !response.total && dialog.open && document.documentElement.lang.startsWith('zh')) {
        const originalScript = host.GLOBAL_CONFIG?.translate?.defaultEncoding === 1
          ? host.btf?.toTraditional?.(matchedQuery)
          : host.btf?.toSimplified?.(matchedQuery);
        if (originalScript && originalScript !== matchedQuery) {
          matchedQuery = originalScript;
          response = await session.run(matchedQuery, page);
        }
      }
      if (response && dialog.open) {
        render(response, matchedQuery);
        return response;
      }
    } catch {
      if (dialog.open) state('error');
    }
  }
  function changed() {
    lastResults = undefined;
    cancel(); query = input.value.trim(); page = 0;
    if (!query) { state('initial'); return; }
    state('loading');
    if (!composing) timer = setTimeout(() => { void search(); }, 300);
  }
  function showDialog() {
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    input.focus();
  }
  function open(selected = '') {
    if (dialog.open) return;
    showDialog();
    if (selected) { input.value = selected.slice(0,512); void search(); }
    else if (input.value.trim()) { void search(page); }
    else if (lastResults?.from === location.href) {
      input.value = lastResults.query;
      void search(lastResults.page);
    }
    else state('initial');
  }
  results.addEventListener('click', event => {
    if (event.target instanceof Element && event.target.closest('.search-result')) {
      lastResults = {from: location.href, query: input.value, page, scrollTop: resultPanel.scrollTop};
    }
  });
  document.querySelector('#search-button > .search')?.addEventListener('click', () => open());
  document.querySelector('#menu-search')?.addEventListener('click', () => { const selection = host.selectTextNow || window.getSelection()?.toString() || ''; host.rm?.hideRightMenu?.(); open(selection); });
  get('.search-dismiss').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if (event.target === dialog) { const rect = dialog.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close(); } });
  dialog.addEventListener('close', () => { cancel(); document.body.style.overflow = oldOverflow; opener?.focus(); });
  input.addEventListener('input', changed);
  input.addEventListener('compositionstart', () => { composing = true; cancel(); });
  input.addEventListener('compositionend', () => { composing = false; changed(); });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (event.agentInvoked) {
      // A tool can submit the form while the dialog is closed. Share the
      // visible search's cancellation and same-site result filtering.
      if (!dialog.open) showDialog();
      const results = search().then(response => response ?? { error: label('search_error') });
      event.respondWith?.(results);
    } else if (!composing) {
      void search();
    }
  });
  clear.addEventListener('click', () => { input.value = ''; changed(); input.focus(); });
  retry.addEventListener('click', () => { input.focus(); void search(page); });
  previous.addEventListener('click', () => { input.focus(); void search(page - 1); });
  next.addEventListener('click', () => { input.focus(); void search(page + 1); });
  dialog.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.isComposing) { event.preventDefault(); dialog.close(); return; }
    if (event.isComposing || !['ArrowDown','ArrowUp'].includes(event.key)) return;
    const selector = dialog.dataset.state === 'results' ? '.search-result' : '';
    if (!selector) return;
    const links = [...dialog.querySelectorAll<HTMLAnchorElement>(selector)];
    if (!links.length || (document.activeElement !== input && !links.includes(document.activeElement as HTMLAnchorElement))) return;
    event.preventDefault();
    const current = links.indexOf(document.activeElement as HTMLAnchorElement);
    const index = current < 0 ? (event.key === 'ArrowDown' ? 0 : links.length - 1) : (current + (event.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length;
    links[index].focus();
  });
  document.addEventListener('keydown', event => {
    if (host.wjx?.shiftShortcut?.(event) !== 's') return;
    event.preventDefault();
    open(window.getSelection()?.toString() || '');
  }, {signal: listeners.signal});
  return () => {cancel(); if (dialog.open) dialog.close(); listeners.abort();};
}
