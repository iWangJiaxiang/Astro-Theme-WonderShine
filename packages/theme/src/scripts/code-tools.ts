export {};

type CodeOptions = {enable?: boolean; enable_copy?: boolean; enable_expander?: boolean; enable_line?: boolean; enable_title?: boolean; enable_height_limit?: boolean; prism_limit?: number};
const host = window as Window & {
  GLOBAL_CONFIG?: {prism?: CodeOptions};
  btf?: {
    copyText(text: string): Promise<boolean>;
    uiText(text: string): string;
  };
};

function syncCodeTheme() {
  const theme = document.documentElement.dataset.theme || 'light';
  document.querySelectorAll<HTMLLinkElement>('link[data-code-theme]').forEach(link => {link.media = link.dataset.codeTheme === theme ? 'all' : 'not all';});
}
new MutationObserver(syncCodeTheme).observe(document.documentElement, {attributes:true, attributeFilter:['data-theme']});
function initializeCodeTools() {
  syncCodeTheme();
  const options = host.GLOBAL_CONFIG?.prism;
  if (!options?.enable) return;
  function label(chinese: string, english: string) {
    if (!document.documentElement.lang.startsWith('zh')) return english;
    return host.btf?.uiText?.(chinese) ?? chinese;
  }
  for (const code of document.querySelectorAll<HTMLElement>('#article-container pre > code, .post-content pre > code, .thread-body pre > code')) {
    const pre = code.parentElement!;
    if (pre.dataset.codeReady) continue;
    pre.dataset.codeReady = 'true';
    const source = code.textContent || '';
    const wrapper = document.createElement('div'); wrapper.className = 'code-toolbar ws-code';
    pre.before(wrapper); wrapper.append(pre);
    pre.classList.add('language-' + (code.dataset.lang || 'plain'));
    const toolbar = document.createElement('div'); toolbar.className = 'ws-code-toolbar';
    const language = document.createElement('span'); language.className = 'ws-code-language';
    language.textContent = options.enable_title ? code.dataset.lang || 'text' : '';
    toolbar.append(language); wrapper.prepend(toolbar);
    const button = (text: string, action: () => void) => {
      const element = document.createElement('button');
      element.type = 'button'; element.textContent = text; element.addEventListener('click', action);
      toolbar.append(element); return element;
    };
    if (options.enable_copy) {
      let resetTimer: number | undefined;
      const copy = button(label('复制', 'Copy'), async () => {
        const copied = await host.btf?.copyText(source);
        const feedback = copied ? label('已复制', 'Copied') : label('复制失败', 'Copy failed');
        copy.textContent = feedback;
        copy.setAttribute('aria-label', feedback);
        window.clearTimeout(resetTimer);
        resetTimer = window.setTimeout(() => {
          if (!copy.isConnected) return;
          copy.textContent = label('复制', 'Copy');
          copy.setAttribute('aria-label', label('复制代码', 'Copy code'));
        }, 1600);
      });
      copy.dataset.codeCopy = '';
      copy.setAttribute('aria-label', label('复制代码', 'Copy code'));
    }
    if (options.enable_expander) {
      const limit = options.prism_limit || 300;
      const previewLongCode = options.enable_height_limit && pre.scrollHeight > limit;
      const fold = button('', () => {
        const expanded = !pre.hidden && !pre.classList.contains('ws-code-collapsed');
        setExpanded(!expanded);
      });
      fold.dataset.codeFold = '';
      function setExpanded(expanded: boolean) {
        // A height limit alone has no visible effect on a short snippet.
        const preview = !expanded && !!options?.enable_height_limit && pre.scrollHeight > limit;
        pre.classList.toggle('ws-code-collapsed', preview);
        pre.hidden = !expanded && !preview;
        fold.setAttribute('aria-expanded', String(expanded));
        fold.textContent = expanded ? label('折叠', 'Collapse') : label('展开', 'Expand');
      }
      setExpanded(!previewLongCode);
    }
    if (options.enable_line) {
      pre.classList.add('line-numbers');
      const rows = document.createElement('span'); rows.className = 'line-numbers-rows'; rows.setAttribute('aria-hidden', 'true');
      for (let line = 0; line < source.replace(/\n$/, '').split('\n').length; line++) rows.append(document.createElement('span'));
      code.append(rows);
    }
  }
}

document.addEventListener('astro:page-load', initializeCodeTools);
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initializeCodeTools, {once:true});
else initializeCodeTools();
