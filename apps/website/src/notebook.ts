const playground = document.querySelector<HTMLElement>('#playground')!;
const writer = playground.querySelector<HTMLFormElement>('#writer')!;
const thread = writer.querySelector<HTMLTextAreaElement>('#thread-body')!;
const title = writer.querySelector<HTMLInputElement>('#story-title')!;
const article = writer.querySelector<HTMLTextAreaElement>('#story-body')!;
const reference = writer.querySelector<HTMLDetailsElement>('#reference')!;
const resetLabel = writer.querySelector<HTMLElement>('#reset span')!;
const fields = [thread, title, article];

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

function clearFeedback() {
  if (!feedback.textContent && !readerFeedback.textContent) return;
  for (const status of [feedback, readerFeedback]) {
    status.textContent = '';
    status.parentElement!.querySelector('a')!.hidden = true;
  }
  for (const field of fields) field.removeAttribute('aria-invalid');
}

export function validateDrafts() {
  clearFeedback();
  const empty = fields.find(field => !field.value.trim());
  if (!empty) return true;

  if (empty !== thread) reference.open = true;
  const label = empty === thread ? '动态正文' : empty.labels![0].textContent;
  feedback.textContent = '请先填写' + label + '。';
  empty.setAttribute('aria-invalid', 'true');
  empty.focus();
  return false;
}

function fillPages(source?: EventTarget | null) {
  if (!source || source === thread) {
    const message = thread.value.trim() ? thread.value : '还没写动态';
    journal.querySelector('#message')!.textContent = message;
    backlink.querySelector('strong')!.textContent = message;
  }
  if (!source || source === title) {
    const headline = title.value.trim() ? title.value : '未命名文章';
    writer.querySelector('#quoted-title')!.textContent = headline;
    journal.querySelector('#headline')!.textContent = headline;
    journal.querySelector('#reference-name')!.textContent = headline;
  }
  if (!source || source === article) {
    journal.querySelector('#excerpt')!.textContent = article.value;
    journal.querySelector('#reference-line')!.textContent = article.value;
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

function openWriter() {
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
  clearFeedback();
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
  for (const control of exportButtons) control.disabled = true;
  try {
    const { downloadDrafts } = await import('./drafts');
    downloadDrafts(drafts);
    status.textContent = '已生成两份 Markdown 草稿。';
    status.parentElement!.querySelector('a')!.hidden = false;
  } catch {
    status.textContent = '未能生成草稿。请先复制正文，再检查网络和 HTTPS 连接。';
  } finally {
    for (const control of exportButtons) control.disabled = false;
  }
}

export function setupNotebook() {
  writer.addEventListener('input', updatePreview);
  writer.addEventListener('compositionend', updatePreview);
  writer.addEventListener('reset', resetDrafts);
  writer.addEventListener('submit', previewUpdate);

  for (const view of views) {
    view.addEventListener('click', () => showPage(view.dataset.view === 'thread' ? 'thread' : 'reader'));
  }
  backlink.addEventListener('click', () => openJournal('thread'));
  threadPage.querySelector('.reference')!.addEventListener('click', () => openJournal('reader'));
  journal.querySelector('[data-view="writer"]')!.addEventListener('click', openWriter);

  for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-open-writer], [data-read]')) {
    link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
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
