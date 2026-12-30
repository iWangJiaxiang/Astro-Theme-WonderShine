import MarkdownIt from 'markdown-it';

const playground = document.querySelector<HTMLElement>('#playground')!;
const writer = playground.querySelector<HTMLFormElement>('#writer')!;
const thread = writer.querySelector<HTMLTextAreaElement>('#thread-body')!;
const title = writer.querySelector<HTMLInputElement>('#story-title')!;
const article = writer.querySelector<HTMLTextAreaElement>('#story-body')!;
const reference = writer.querySelector<HTMLDetailsElement>('#reference')!;
const resetLabel = writer.querySelector<HTMLElement>('#reset span')!;
const fields = [thread, title, article];
const fieldErrors = new Map<HTMLInputElement | HTMLTextAreaElement, HTMLElement>([
  [thread, writer.querySelector<HTMLElement>('#thread-error')!],
  [title, writer.querySelector<HTMLElement>('#title-error')!],
  [article, writer.querySelector<HTMLElement>('#article-error')!],
]);

const journal = playground.querySelector<HTMLElement>('#journal')!;
const reader = journal.querySelector<HTMLElement>('#reader')!;
const threadPage = journal.querySelector<HTMLElement>('#thread')!;
const views = journal.querySelectorAll<HTMLButtonElement>('.views button');
const backlink = reader.querySelector<HTMLButtonElement>('.backlink')!;
const exportButtons = playground.querySelectorAll<HTMLButtonElement>('[data-export]');
const feedback = playground.querySelector<HTMLElement>('#feedback')!;
const readerFeedback = journal.querySelector<HTMLElement>('#reader-feedback')!;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const stacked = window.matchMedia('(max-width: 860px)');

export function readDrafts() {
  return { thread: thread.value, title: title.value, article: article.value };
}

export function changedDrafts() {
  return fields.some(field => field.value !== field.defaultValue);
}

// Native maxlength discards the end of a paste before an input handler can recover it.
export function lengthWarning(field: HTMLInputElement | HTMLTextAreaElement) {
  const limit = Number(field.dataset.limit);
  if (field.value.length <= limit) return '';
  const extra = Array.from(field.value).length - limit;
  return extra > 0 ? `已保留全部输入。最多 ${limit} 个字符，请删减 ${extra} 个字符。` : '';
}

function clearFeedback(reset = false) {
  for (const [field, error] of fieldErrors) {
    const warning = lengthWarning(field);
    if (warning) {
      if (error.textContent !== warning) error.textContent = warning;
      field.setAttribute('aria-invalid', 'true');
    } else if (error.textContent && !reset && !field.value.trim()) {
      const label = field === thread ? '动态正文' : field.labels![0].textContent;
      error.textContent = label + '不能为空。';
    } else if (error.textContent) {
      error.textContent = '';
      field.removeAttribute('aria-invalid');
    }
  }
  if (!feedback.textContent && !readerFeedback.textContent) return;
  for (const status of [feedback, readerFeedback]) {
    status.textContent = '';
    status.parentElement!.querySelector('a')!.hidden = true;
  }
}

export function validateDrafts(beforeFocus?: () => void) {
  clearFeedback();
  const invalid = fields.find(field => !field.value.trim() || lengthWarning(field));
  if (!invalid) return true;

  beforeFocus?.();
  fillPages(invalid);
  if (invalid !== thread) reference.open = true;
  const label = invalid === thread ? '动态正文' : invalid.labels![0].textContent;
  fieldErrors.get(invalid)!.textContent = lengthWarning(invalid) || label + '不能为空。';
  invalid.setAttribute('aria-invalid', 'true');
  invalid.focus();
  return false;
}

// The playground stays local. Do not fetch pasted images or navigate away from unsaved text.
const markdown = new MarkdownIt({ html: false, breaks: true });

export function localDraftImages() {
  const paths = new Set<string>();
  for (const field of [article, thread]) {
    if (lengthWarning(field)) continue;
    for (const block of markdown.parse(field.value, {})) {
      for (const token of block.children ?? []) {
        if (token.type !== 'image') continue;
        const path = token.attrGet('src');
        if (!path || /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(path)) continue;
        paths.add(markdown.normalizeLinkText(path));
      }
    }
  }
  return [...paths];
}

markdown.renderer.rules.image = (tokens, index) =>
  '[' + markdown.utils.escapeHtml(tokens[index].content || '图片') + ']';
markdown.renderer.rules.link_open = () => '<span class="preview-link">';
markdown.renderer.rules.link_close = () => '</span>';
markdown.renderer.rules.heading_open = () => '<h4>';
markdown.renderer.rules.heading_close = () => '</h4>\n';

function renderDraft(element: HTMLElement, text: string) {
  const tokens = markdown.parse(text, {});
  const formatted = tokens.some(token => {
    if (token.type === 'inline') {
      return token.children?.some(child => child.type !== 'text' && child.type !== 'softbreak');
    }
    return token.type !== 'paragraph_open' && token.type !== 'paragraph_close';
  });
  element.classList.toggle('formatted', formatted);
  if (!formatted) {
    element.textContent = text;
    return text;
  }
  element.innerHTML = markdown.renderer.render(tokens, markdown.options, {}).trim();
  return element.textContent?.trim() || '';
}

function fillPages(source?: EventTarget | null) {
  if (!source || source === thread) {
    const message = lengthWarning(thread) || (thread.value.trim() ? thread.value : '动态正文为空');
    const summary = renderDraft(journal.querySelector<HTMLElement>('#message')!, message);
    backlink.querySelector('strong')!.textContent = summary;
  }
  if (!source || source === title) {
    const headline = lengthWarning(title) || (title.value.trim() ? title.value : '未命名文章');
    writer.querySelector('#quoted-title')!.textContent = headline;
    journal.querySelector('#headline')!.textContent = headline;
    journal.querySelector('#reference-name')!.textContent = headline;
  }
  if (!source || source === article) {
    const summary = renderDraft(journal.querySelector<HTMLElement>('#excerpt')!, lengthWarning(article) || article.value);
    journal.querySelector('#reference-line')!.textContent = summary;
  }
}

let delivery: Animation[] = [];

function showPage(page: 'reader' | 'thread') {
  for (const animation of delivery) animation.cancel();
  delivery.length = 0;
  if ((page === 'reader' && !reader.hidden) || (page === 'thread' && !threadPage.hidden)) return;
  reader.hidden = page !== 'reader';
  threadPage.hidden = page !== 'thread';
  for (const view of views) {
    view.setAttribute('aria-pressed', String(view.dataset.view === page));
  }
}

function scrollToElement(element: HTMLElement) {
  element.scrollIntoView({
    behavior: reducedMotion.matches ? 'instant' : 'smooth',
    block: element.offsetHeight < window.innerHeight ? 'center' : 'start',
  });
}

function openJournal(page: 'reader' | 'thread') {
  showPage(page);
  journal.focus({ preventScroll: true });
  const bounds = journal.getBoundingClientRect();
  if (stacked.matches || bounds.top < 0 || bounds.bottom > window.innerHeight) {
    scrollToElement(journal);
  }
}

export function openWriter() {
  showPage('thread');
  thread.focus({ preventScroll: true });
  if (thread.value === thread.defaultValue) thread.select();
  if (stacked.matches) {
    // Leave room for the keyboard without showing the tail of the cover.
    const composer = writer.parentElement!;
    const target = composer.offsetHeight <= window.innerHeight ? playground : thread;
    target.scrollIntoView({
      block: target === thread ? 'center' : 'start',
      behavior: reducedMotion.matches ? 'instant' : 'smooth',
    });
  } else {
    scrollToElement(playground);
  }
}

let undoReset: ReturnType<typeof readDrafts> | undefined;

function updatePreview(event: Event) {
  if (event instanceof InputEvent && event.isComposing) return;
  clearFeedback();
  if (undoReset && changedDrafts()) {
    undoReset = undefined;
    resetLabel.textContent = '还原示例';
  }
  fillPages(event.target);
  showPage(event.target === thread ? 'thread' : 'reader');
}

function resetDrafts(event: Event) {
  event.preventDefault();
  if (undoReset) {
    thread.value = undoReset.thread;
    title.value = undoReset.title;
    article.value = undoReset.article;
    undoReset = undefined;
    resetLabel.textContent = '还原示例';
  } else if (changedDrafts()) {
    undoReset = readDrafts();
    for (const field of fields) field.value = field.defaultValue;
    resetLabel.textContent = '撤销还原';
  }
  clearFeedback(true);
  fillPages();
  showPage('reader');
}

// Measure after switching pages so the flight lands on the visible stamp.
// On narrow screens the editor scrolls away, so start at the edge of the paper.
function stampUpdate() {
  const plane = playground.querySelector<SVGSVGElement>('#delivery')!;
  const stamp = reader.querySelector<SVGSVGElement>('.postmark')!;
  const origin = plane.parentElement!.getBoundingClientRect();
  const start = (stacked.matches ? journal : thread).getBoundingClientRect();
  const end = stamp.getBoundingClientRect();
  const startX = (stacked.matches ? start.left + 12 : start.right - 27) - origin.left;
  const startY = start.top - origin.top + (stacked.matches ? 96 : 50);
  const endX = end.right - origin.left - end.width * .3;
  const endY = end.top - origin.top + end.height * .5;
  const lift = stacked.matches ? 90 : 184;
  const path = `M${startX} ${startY} C${startX + 96} ${startY - lift} ${endX - lift} ${endY - 36} ${endX} ${endY}`;
  const delay = stacked.matches ? 180 : 0;
  const duration = stacked.matches ? 540 : 740;
  const landing = delay + duration;

  plane.style.offsetPath = `path("${path}")`;
  delivery = [
    plane.animate([
      { offsetDistance: '0%', opacity: 0, transform: 'scale(.4)' },
      { offsetDistance: '15%', opacity: 1, transform: 'scale(1.15)', offset: .19 },
      { offsetDistance: '78%', opacity: 1, transform: 'scale(.88)', offset: .76 },
      { offsetDistance: '100%', opacity: 0, transform: 'scale(.25)' },
    ], { delay, duration, easing: 'ease-in-out' }),
    stamp.animate([
      { transform: 'rotate(-14deg) scale(1.4)', opacity: 0 },
      { transform: 'rotate(3deg) scale(.91)', opacity: 1, offset: .56 },
      { transform: 'rotate(0) scale(1)', opacity: 1 },
    ], { delay: landing - 70, duration: 360, easing: 'ease-out', fill: 'backwards' }),
    backlink.querySelector('strong')!.animate([
      { backgroundColor: 'transparent' },
      { backgroundColor: 'var(--highlight)', offset: .13 },
      { backgroundColor: 'transparent' },
    ], { delay: landing, duration: 1550, easing: 'ease-out' }),
  ];
}

function previewUpdate(event: SubmitEvent) {
  event.preventDefault();
  if (!validateDrafts()) return;
  showPage('reader');
  backlink.focus({ preventScroll: true });
  const bounds = backlink.getBoundingClientRect();
  if (stacked.matches || bounds.top < 10 || bounds.bottom > window.innerHeight - 10) {
    scrollToElement(journal.offsetHeight < window.innerHeight - 80 ? journal : backlink);
  }
  if (!reducedMotion.matches) stampUpdate();
}

async function exportDrafts(button: HTMLButtonElement) {
  if (!validateDrafts()) return;
  const drafts = readDrafts();
  const status = journal.contains(button) ? readerFeedback : feedback;
  const hadFocus = document.activeElement === button;
  for (const control of exportButtons) control.disabled = true;
  try {
    const { downloadDrafts } = await import('./drafts');
    downloadDrafts(drafts);
    if (thread.value !== drafts.thread || title.value !== drafts.title || article.value !== drafts.article) {
      status.textContent = '已打包点击下载时的草稿。请重新下载最新修改。';
      return;
    }
    status.textContent = '两份草稿使用已有博客的默认语言。每次下载会生成新路径，含稿建站包无需重复导入。';
    status.parentElement!.querySelector('a')!.hidden = false;
  } catch {
    status.textContent = '草稿下载失败。请先复制试写内容，再检查网络和 HTTPS 连接。';
  } finally {
    for (const control of exportButtons) control.disabled = false;
    if (hadFocus && document.activeElement === document.body) button.focus({ preventScroll: true });
    const bounds = button.getBoundingClientRect();
    if (bounds.bottom > 0 && bounds.top < window.innerHeight) {
      status.parentElement?.scrollIntoView({ block: 'nearest' });
    }
  }
}

export function setupNotebook() {
  // Enter in the single-line title should continue writing, not submit the preview.
  title.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    article.focus();
  });
  writer.addEventListener('input', updatePreview);
  writer.addEventListener('compositionend', updatePreview);
  writer.addEventListener('reset', resetDrafts);
  writer.addEventListener('submit', previewUpdate);

  for (const view of views) {
    view.addEventListener('click', () => showPage(view.dataset.view === 'thread' ? 'thread' : 'reader'));
  }
  backlink.addEventListener('click', () => openJournal('thread'));
  threadPage.querySelector('.reference')!.addEventListener('click', () => openJournal('reader'));
  journal.querySelector('[data-view="writer"]')!.addEventListener('click', () => {
    if (reader.hidden) {
      openWriter();
      return;
    }
    reference.open = true;
    article.focus({ preventScroll: true });
    scrollToElement(article);
  });

  for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-open-writer], [data-read]')) {
    link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
      if (link.hash && location.hash !== link.hash) history.pushState(null, '', link.hash);
      if (link.hasAttribute('data-read')) openJournal('reader');
      else openWriter();
    });
  }
  for (const button of exportButtons) {
    button.addEventListener('click', () => exportDrafts(button));
  }

  if (changedDrafts()) fillPages();
  writer.hidden = false;
  backlink.disabled = false;
  playground.querySelector<HTMLElement>('#privacy')!.hidden = false;
  journal.querySelector<HTMLElement>('.views')!.hidden = false;
  journal.querySelector<HTMLElement>('.paper-tools')!.hidden = false;
}
