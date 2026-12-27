// Executed in the installed App's WebKit. Completion is sampled on render frames.
export function observe() {
  const frameGaps = [];
  const failedImages = [];
  const nativeRequests = {};
  const editorScripts = [];
  const run = { frameGaps, metrics: [], nativeRequests, failedImages, editorScripts, activeStep: 'connection-visible' };
  const thumbnails = run.thumbnails = [];
  function record(operation, start) {
    if (!run.activeStep.startsWith('media-') || thumbnails.length >= 160) return;
    thumbnails.push({ operation, at: performance.timeOrigin + start, ms: Math.round(performance.now() - start) });
  }
  if (window.createImageBitmap) {
    const decode = window.createImageBitmap.bind(window);
    window.createImageBitmap = (...args) => {
      const start = performance.now();
      return decode(...args).finally(() => record('bitmap', start));
    };
  }
  const canvas = HTMLCanvasElement.prototype;
  const encode = canvas.toBlob;
  canvas.toBlob = function (callback, ...args) {
    const start = performance.now();
    return encode.call(this, blob => {
      record(blob?.type || 'encoding failed', start);
      callback(blob);
    }, ...args);
  };
  for (const [prototype, name] of [[canvas, 'getContext'], [CanvasRenderingContext2D.prototype, 'drawImage']]) {
    const render = prototype[name];
    prototype[name] = function (...args) {
      const start = performance.now();
      try { return render.apply(this, args); }
      finally { record(name, start); }
    };
  }
  // Script load fires after execution and before Vditor's load callback mounts its editor.
  document.addEventListener('load', event => {
    const script = event.target;
    if (!(script instanceof HTMLScriptElement) || !script.src.includes('/vendor/vditor/')) return;
    editorScripts.push({ path: new URL(script.src).pathname, executedAt: performance.timeOrigin + performance.now() });
  }, true);
  const fetchOriginal = window.fetch.bind(window);
  window.fetch = (resource, options) => {
    const match = typeof resource === 'string' && /^(?:ipc:\/\/localhost|https?:\/\/ipc\.localhost)\/([\w%|-]+)$/.exec(resource);
    if (!match) return fetchOriginal(resource, options);
    const commands = nativeRequests[run.activeStep] ??= {};
    const command = decodeURIComponent(match[1]);
    const entry = commands[command] ??= { count: 0, totalMs: 0, rejected: 0 };
    const start = performance.now();
    entry.count++;
    return fetchOriginal(resource, options).then(response => {
      entry.totalMs += Math.round(performance.now() - start);
      return response;
    }, error => {
      entry.rejected++;
      throw error;
    });
  };
  window.addEventListener('error', event => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement) || !image.closest('.media-card')) return;
    const url = image.currentSrc || image.src;
    const entry = { path: image.closest('.media-card').dataset.mediaPath,
      at: performance.timeOrigin + performance.now(), source: new URL(url).protocol };
    failedImages.push(entry);
    if (entry.source === 'blob:') {
      void fetchOriginal(url).then(response => response.arrayBuffer()).then(
        bytes => { entry.blobBytes = bytes.byteLength; },
        error => { entry.blobReadError = error.name; },
      );
    }
  }, true);
  let previous = performance.now();
  function frame(at) {
    const interval = at - previous;
    if (interval >= 50) frameGaps.push({ at: performance.timeOrigin + previous, ms: Math.round(interval) });
    previous = at;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  window.studioPerformance = run;
  return {
    at: performance.timeOrigin + performance.now(),
    navigationAt: performance.timeOrigin,
    paints: performance.getEntriesByType('paint').map(entry => ({ name: entry.name, ms: Math.round(entry.startTime) })),
  };
}

export function measure({ name, timeout = 60_000, action, target, targetText, ready, readyText }, done) {
  const all = selector => [...document.querySelectorAll(selector)];
  const visible = node => {
    const bounds = node.getBoundingClientRect();
    return bounds.width > 0 && bounds.height > 0 && getComputedStyle(node).visibility === 'visible'
      && !node.closest('[inert], [hidden]');
  };
  const find = (selector, text) => all(selector).find(node => visible(node) && !node.disabled && (!text || node.textContent.trim() === text));
  const started = performance.now();
  window.studioPerformance.activeStep = name;
  const deadline = started + timeout;
  let clicked = !action;
  let trigger = started;
  function render() {
    try {
      if (!clicked) {
        const node = find(target, targetText);
        if (node) {
          trigger = performance.now();
          if (action === 'type') {
            node.focus();
            node.setSelectionRange(node.value.length, node.value.length);
            const edit = '\nCore Flow edit.\n';
            if (!document.execCommand('insertText', false, edit) && !node.value.includes(edit)) {
              Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(node, node.value + edit);
              node.dispatchEvent(new Event('input', { bubbles: true }));
            }
          } else if (action === 'scroll') {
            window.scrollBy({ top: node.clientHeight, behavior: 'smooth' });
          } else node.click();
          clicked = true;
        }
      }
      let complete;
      let failedPaths;
      if (ready === 'first-image') complete = all('.media-card img').some(image => image.complete && image.naturalWidth > 0);
      else if (ready === 'visible-images') {
        const tiles = all('.media-card').filter(tile => {
          const bounds = tile.getBoundingClientRect();
          return bounds.bottom > 0 && bounds.top < innerHeight;
        });
        failedPaths = tiles.filter(tile => tile.closest('.media-error-item')).map(tile => tile.dataset.mediaPath);
        complete = tiles.length > 0 && tiles.every(tile => {
          const image = tile.querySelector('img');
          return tile.closest('.media-error-item') || (image?.complete && image.naturalWidth > 0);
        });
      } else if (ready === 'original-image') {
        const image = document.querySelector('.media-details[open] img');
        complete = image?.complete && image.naturalWidth > 0;
      } else if (ready === 'dialog-closed') complete = !document.querySelector('.media-details[open]');
      else if (ready === 'typed') complete = document.querySelector(target)?.value.includes('Core Flow edit.');
      else if (ready === 'scrolled') complete = window.scrollY >= 120 && performance.now() - trigger >= 350;
      else complete = find(ready, readyText);
      if (clicked && complete) {
        requestAnimationFrame(() => {
          const at = performance.now();
          const result = { name, at: performance.timeOrigin + trigger, ms: Math.round(at - trigger),
            totalMs: Math.round(at - started), ...(failedPaths?.length && { failedPaths }) };
          if (name === 'media-list') {
            result.images = Number(document.querySelector('.media-library .directory-all small')?.textContent);
          }
          window.studioPerformance.metrics.push(result);
          done(result);
        });
        return;
      }
      const connectionFailed = name === 'workspace-open' && document.querySelector('.native-connect [role=alert]');
      const dashboardFailed = name === 'dashboard-articles' && document.querySelector('main .notice.error');
      if (connectionFailed || dashboardFailed || performance.now() > deadline) {
        done({ error: name + ': ' + document.body.innerText.trim().slice(0, 950) });
        return;
      }
      requestAnimationFrame(render);
    } catch (error) { done({ error: name + ': ' + error }); }
  }
  requestAnimationFrame(render);
}

export const firstRun = [
  ['dashboard-articles', { ready: 'main .content-row' }],
  ['article-list', { action: 'click', target: '#studio-navigation button', targetText: '文章', ready: '.content-library .content-row' }],
  ['article-open', { action: 'click', target: '.content-library .content-row', ready: '.markdown-source' }],
  ['rich-editor', { action: 'click', target: '.editor-tabs button', targetText: '可视化编辑', ready: '.vditor-ir [contenteditable=true]' }],
  ['source-editor', { action: 'click', target: '.editor-tabs button:first-child', ready: '.markdown-source' }],
  ['editor-input', { action: 'type', target: '.markdown-source', ready: 'typed' }],
  ['editor-save', { action: 'click', target: '.editor-save-actions button.save-button-main', ready: '.notice.success' }],
  ['thread-list', { action: 'click', target: '#studio-navigation button', targetText: '动态', ready: 'main .content-row' }],
  ['thread-detail', { action: 'click', target: 'main .content-row', ready: '.thread-reading-card' }],
  ['media-list', { action: 'click', target: '#studio-navigation button', targetText: '媒体库', ready: '.media-card' }],
  ['media-first-image', { ready: 'first-image' }],
  ['media-viewport', { ready: 'visible-images' }],
  ['media-preview', { action: 'click', target: '.media-card', ready: 'original-image' }],
  ['media-preview-close', { action: 'click', target: '.media-details[open] .media-details-close', ready: 'dialog-closed' }],
  ['media-scroll', { action: 'scroll', target: '.media-library', ready: 'scrolled' }],
  ['workspace-status', { action: 'click', target: '#studio-navigation button', targetText: '工作区同步', ready: '.workspace-status-grid' }],
];

// Use the same completion conditions in a phone's dock and a desktop sidebar.
export async function runFlow(kind) {
  if (!window.studioPerformance) observe();
  const result = window.studioPerformance;
  const step = async (name, input) => {
    const value = await new Promise(done => measure({ name, ...input, timeout: 150_000 }, done));
    if (value.error) throw new Error(value.error);
    if (name === 'dashboard-articles') {
      result.dashboardMs = Math.round(value.at + value.ms - performance.timeOrigin);
      result.dashboardRefractions = document.querySelectorAll('[data-glass-refracting]').length;
    }
  };
  try {
    await step('connection-visible', { ready: '.native-connect h1, .studio-shell main h1' });
    if (document.querySelector('.workspace-record')) {
      await step('select-workspace', {
        action: 'click', target: '.workspace-record button', targetText: '选择工作区', ready: '.native-connect button[type=submit]',
      });
      await step('workspace-open', { action: 'click', target: '.native-connect button[type=submit]', ready: '.studio-shell main h1' });
    }
    const destinations = { 'article-list': 'article', 'thread-list': 'thread', 'media-list': 'media', 'workspace-status': 'workspace' };
    for (const [name, input] of firstRun) {
      if (kind === 'warm' && name !== 'dashboard-articles' && !name.startsWith('media-')) continue;
      if (kind === 'warm' && name === 'media-scroll') continue;
      const destination = destinations[name];
      if (destination && document.querySelector('.mobile-tabbar:not([hidden])')) {
        const more = '.mobile-tabbar button[data-destination=more]';
        if (destination === 'workspace') {
          // Cancel any residual momentum before opening More. A second scroll
          // can otherwise collapse the dock between expansion and the tap.
          window.scrollTo({ top: 0, behavior: 'instant' });
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        }
        if (document.querySelector('.mobile-tabbar[data-collapsed]')) {
          await step('expand-menu', { action: 'click', target: more, ready: '.mobile-tabbar:not([data-collapsed])' });
        }
        if (destination === 'workspace') {
          const workspace = '.more-page .more-groups button[data-view=workspace]';
          await step('more-page', { action: 'click', target: more, ready: workspace });
          await step(name, { ...input, target: workspace, targetText: undefined });
        } else {
          await step(name, { ...input, target: '.mobile-tabbar button[data-destination=' + destination + ']', targetText: undefined });
        }
      } else {
        await step(name, input);
      }
    }
    result.counts = Array.from(document.querySelectorAll('.workspace-panel .workspace-status-grid dd'), item => Number(item.textContent));
    result.paths = Array.from(document.querySelectorAll('.workspace-panel .workspace-file-list li'), item => item.textContent);
  } catch (error) {
    result.error = String(error);
  }
  result.viewport = [innerWidth, innerHeight, devicePixelRatio];
  result.webview = navigator.userAgent;
  result.loadDiagnostics = JSON.parse(localStorage.getItem('wondershine.native.load-diagnostics.v1') || 'null');
  return result;
}
