import { acceptStudioConfirmations, discardEditorChangesAndLeave } from './studio-prompts.mjs';
import { checkWithCleanup } from '../check-with-cleanup.mjs';
import assert from 'node:assert/strict';
import { prepareUxVariants, captureUxVariants } from './ux-variants.mjs';
import { captureKeyboard } from './ux-keyboard.mjs';
import { captureSessionStates } from './ux-session-states.mjs';
import { captureWorkspace } from './ux-workspace.mjs';
import { uxViewports, prepareCapture, captureEvidence } from './ux-capture.mjs';
import { openMobileMenu } from './navigation-accessibility.mjs';
import { auditViewports } from './audit-viewports.mjs';
import { prepareBrowserFixture } from './site-fixture.mjs';
import { hashPassword } from '../../server/password.ts';
import { settingsSchemas } from '../../shared/settings.ts';
import { requireStudioPage } from '../../scripts/review-page.ts';
import { pageProfile } from '../../shared/page-settings.ts';
import puppeteer from 'puppeteer-core';
import { mkdtemp, rm, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
const studio = fileURLToPath(new URL('../../', import.meta.url));
const base = await mkdtemp(join(tmpdir(), 'studio-form-audit-'));
const uxCapture = process.env.STUDIO_UX_CAPTURE === '1';
const templates = uxCapture ? new Set(JSON.parse(await readFile(new URL('./fixtures/ui-ux/templates.json', import.meta.url), 'utf8'))) : new Set();
const screenshots = join(studio, 'test-results', uxCapture ? 'ux-capture' : 'form-audit');
await mkdir(screenshots, { recursive: true });
await prepareBrowserFixture(join(base, 'site'));
if (uxCapture) await prepareUxVariants(join(base, 'site'));
await rm(join(base, 'site/content/articles/welcome/index.zh-CN.md')); // Exercise creation of a missing language version.
const reserve = createServer(); await new Promise(r => reserve.listen(0, '127.0.0.1', r));
const port = reserve.address().port; await new Promise(r => reserve.close(r));
const origin = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['dist/server.mjs'], {cwd: studio, env:{...process.env, STUDIO_ORIGIN: origin, STUDIO_HOST:'127.0.0.1', PORT:String(port), STUDIO_SITE_ROOT:join(base,'site'), STUDIO_STATE:'file', STUDIO_STATE_DIR:join(base,'state'), STUDIO_GIT_URL:'', STUDIO_GIT_WORKSPACE:'', STUDIO_ADMIN_USER:'owner', STUDIO_ADMIN_PASSWORD_HASH:await hashPassword('studio-form-test-2026'), STUDIO_SESSION_SECRET:randomBytes(32).toString('hex')},stdio:['ignore','pipe','pipe']});
let logs='', browser; server.stderr.on('data',c=>logs+=c);
const records=[], errors=[];
async function auditForms() {
 for(let i=0;i<100;i++){try{if((await fetch(origin+'/api/auth/config')).ok)break;}catch{} if(i===99)throw new Error(logs);await new Promise(r=>setTimeout(r,100));}
 browser=await puppeteer.launch({headless:true,...(uxCapture ? {args:['--lang=zh-CN']} : {}),executablePath:process.env.STUDIO_TEST_BROWSER||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 const page=await browser.newPage(); page.setDefaultTimeout(15000);
 if (uxCapture) await prepareCapture(page);
 page.on('pageerror',e=>{errors.push(e.message);console.error('PAGE ERROR:',e.message)}); page.on('dialog',d=>d.accept());
 await acceptStudioConfirmations(page);
 await page.evaluateOnNewDocument(()=>Object.defineProperty(navigator,'languages',{get:()=>['zh-CN']}));
 let captureAuthConfig = uxCapture ? 'hold' : '', heldAuth;
 await page.setRequestInterception(true);
 page.on('request', request => {
   if (request.url() === origin + '/api/auth/config' && captureAuthConfig === 'hold') {
     heldAuth = request;
     return;
   }
   if (request.url() === origin + '/api/auth/config' && ['oidc', 'combined'].includes(captureAuthConfig)) {
     return request.respond({contentType:'application/json', body:JSON.stringify({password:captureAuthConfig === 'combined',oidc:{label:'统一身份登录'}})});
   }
   return request.url().startsWith(origin + '/') || request.url().startsWith('data:') || request.url().startsWith('blob:') ? request.continue() : request.abort();
 });
 const click=async text=>{await page.waitForFunction(text=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim().replace(/^✦\s*/, '')===text&&!b.disabled),{},text);await page.evaluate(text=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim().replace(/^✦\s*/, '')===text&&!b.disabled).click(),text);};
 const closeDialog=async()=>{await page.evaluate(()=>{const dialog=[...document.querySelectorAll('dialog[open]')].at(-1);const cancel=[...dialog.querySelectorAll('button')].find(button=>button.textContent.trim()==='取消');if(!cancel)throw new Error('Dialog has no cancel action');cancel.click();});await page.waitForSelector('dialog[open]:not(.creation-dialog)',{hidden:true});};
 const settle=()=>page.waitForFunction(()=>!document.querySelector('[aria-busy=true]'));
 const primaryPage = page;
 const tabletTouch = new Set(['dashboard','more','article-editor','workspace','create-article','library-article-empty','library-article-recovered',
   'thread-filter-empty','topic-filter-empty','media-read-recovered','article-manual-translation','ai-summary-generation-error','editor-save-error-retains-draft']);
 const capture=async(name,{page=primaryPage,expand=false,beforeEvidence}={})=>{
  if(expand)await page.evaluate(()=>{document.querySelectorAll('.main-content details').forEach(e=>e.open=true);document.querySelectorAll('.structured-toggle[aria-expanded=false]').forEach(e=>e.click());});
  const viewports = uxCapture ? [...uxViewports] : await auditViewports(page);
  if (uxCapture && tabletTouch.has(name)) viewports.splice(2, 0, {...uxViewports[1], touch:true});
  const cdp = uxCapture ? await page.createCDPSession() : null;
  try {
  for (const { width, height, screenshot, touch = width === 390 } of viewports) {
   await page.setViewport({width,height,deviceScaleFactor:1});
   if (cdp) {
     await cdp.send('Emulation.setTouchEmulationEnabled', {enabled:touch, ...(touch ? {maxTouchPoints:5} : {})});
     await page.waitForFunction(touch => matchMedia('(pointer: coarse)').matches === touch, {}, touch);
   }
   await page.evaluate(async () => {
     window.scrollTo(0, 0);
     await document.fonts.ready;
     // Match native-ui: a transition inside a closed disclosure can stay
     // suspended indefinitely. Measure the final layout at each viewport.
     for (const animation of document.getAnimations()) {
       if (animation.timeline === document.timeline && animation.playbackRate !== 0 &&
           Number.isFinite(animation.effect?.getComputedTiming().endTime)) {
         animation.finish();
       }
     }
     await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
   });
   if (name !== 'login' && !name.startsWith('login-')) {
     await page.evaluate(requireStudioPage);
   }
   const issues=await page.evaluate(()=>{
    const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
    const bad=[];
    const header = document.querySelector('.topbar');
    const title = header?.querySelector('.topbar-title');
    if (title) {
      const bounds = header.getBoundingClientRect();
      const text = title.getBoundingClientRect();
      const search = header.querySelector('.search-box:not(.collapsed-search)');
      if (search && matchMedia('(max-width: 1024px)').matches) {
        // The open search field takes the title's space on compact headers.
        const field = search.getBoundingClientRect();
        if (getComputedStyle(title).clipPath === 'none' || !field.width ||
            field.left < bounds.left - 1 || field.right > bounds.right + 1) {
          bad.push({ type: 'header-search-overlap', left: field.left, right: field.right });
        }
      } else if (document.querySelector('.mobile-tabbar')?.hidden) {
        const leading = header.querySelector('.topbar-back').getBoundingClientRect();
        const trailing = header.querySelector('.topbar-actions').getBoundingClientRect();
        const gap = parseFloat(getComputedStyle(header).columnGap);
        if (Math.abs(text.left - leading.right - gap) > 1 || text.right > trailing.left + 1) {
          bad.push({ type: 'desktop-title-misaligned', left: text.left, right: text.right });
        }
      } else {
        const offset = (text.left + text.right - bounds.left - bounds.right) / 2;
        if (Math.abs(offset) > 1) bad.push({ type: 'header-title-off-center', offset });
      }
    }
    if(document.documentElement.scrollWidth>innerWidth+1)bad.push({type:'page-overflow',width:document.documentElement.scrollWidth});
    // Measure the segmented field once. React Aria also renders a clipped
    // validation input and Studio has a transparent native picker input.
    const controls = document.querySelectorAll(
      'input:not([type=hidden], [type=file], .date-time-input input), .date-time-input, select, textarea, dialog[open]'
    );
    for (const e of controls) {
     if(!visible(e)||e.closest('[inert]')||document.querySelector('dialog[open]')&&!e.closest('dialog[open]')||getComputedStyle(e).position==='absolute')continue;
     const r=e.getBoundingClientRect();if(r.width<1||r.height<1)continue;
     if (e.matches('input:not([type=checkbox], [type=radio], [type=color]), .date-time-input, select, textarea') && !e.closest('.composer-initial-language')) {
       const name = e.name || e.getAttribute('aria-label') || e.closest('label')?.textContent.trim() || e.className;
       if (r.width < 72 || (e.matches('.date-time-input') && e.scrollWidth > e.clientWidth + 1)) {
         bad.push({type: 'control-squeezed', name, width: Math.round(r.width)});
       }
     }
     if(r.left< -1||r.right>innerWidth+1)bad.push({type:'control-overflow',name:e.name||e.className,width:Math.round(r.width),left:Math.round(r.left)});
     if (e.matches('.publication-date-dialog[open]')) {
       const middle = visualViewport.offsetTop + visualViewport.height / 2;
       if (Math.abs((r.top + r.bottom) / 2 - middle) > 2 || e.scrollWidth > e.clientWidth + 1)
         bad.push({type:'publication-date-bounds', top:r.top, bottom:r.bottom, middle, contentWidth:e.scrollWidth, width:e.clientWidth});
     }
     if(e.matches('dialog')&&(r.top< -1||r.bottom>innerHeight+1))bad.push({type:'dialog-height',height:Math.round(r.height),top:Math.round(r.top)});
    }
    const modal = [...document.querySelectorAll('dialog:modal')].at(-1);
    for (const group of (modal || document).querySelectorAll('.radio-options')) {
      const tiles = [...group.querySelectorAll(':scope > .choice-tile, :scope > [role=radio]')].filter(visible);
      if (!tiles.length || !visible(group)) continue;
      const groupStyle = getComputedStyle(group);
      const width = group.clientWidth - parseFloat(groupStyle.paddingLeft) - parseFloat(groupStyle.paddingRight);
      const gap = parseFloat(groupStyle.columnGap) || 0;
      const boxes = tiles.map(tile => tile.getBoundingClientRect());
      if (boxes.every(box => box.width > 0) && boxes.reduce((sum, box) => sum + box.width, gap * (tiles.length - 1)) <= width - 1
        && boxes.some(box => Math.abs(box.top - boxes[0].top) > 1))
        bad.push({type:'radio-unnecessary-wrap', name:tiles[0].textContent.trim()});
      for (const tile of tiles) {
        const input = tile.querySelector('input[type=radio]');
        if (input && (tile.classList.contains('selected') !== input.checked || getComputedStyle(input).opacity !== '0'))
          bad.push({type:'radio-state', name:input.name, value:input.value});
      }
    }
    for(const field of document.querySelectorAll('.field-inline')){
     const [label,control]=field.children;if(!label||!control||!visible(label)||!visible(control)||document.querySelector('dialog[open]')&&!field.closest('dialog[open]'))continue;
     const a=label.getBoundingClientRect(),b=control.getBoundingClientRect();
     if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)bad.push({type:'label-control-overlap',name:label.textContent.trim()});
    }return bad;
   });
   if (width === 1024) {
     const titleWidth = await page.evaluate(() => {
       const heading = document.querySelector('.editor-page > .page-heading > div:first-child');
       if (!heading) return null;
       // The compact save bar places the title and status on separate lines.
       // Its display: contents wrapper has no layout box of its own.
       const title = getComputedStyle(heading).display === 'contents' ? heading.querySelector('h1') : heading;
       return title?.getBoundingClientRect().width ?? 0;
     });
     if (titleWidth !== null && titleWidth < 240) {
       issues.push({ type: 'editor-title-squeezed', width: titleWidth });
     }
   }
   const sidebar=await page.$eval('.sidebar', e=>e.getBoundingClientRect().right).catch(()=>0);if(width===390&&sidebar>1)issues.push({type:'sidebar-obscures-content',right:sidebar});
   if (uxCapture) {
     if (beforeEvidence) await beforeEvidence();
     const sample = touch && width === 768 ? name + '-tablet-touch' : name;
     const evidence = await captureEvidence(page, screenshots, sample, width);
     assert.equal(evidence.pointer, touch ? 'coarse' : 'fine', name + ' primary pointer');
     if (templates.has(name)) {
       try {
         const {capturePageKeyboard} = await import('./ux-page-keyboard.mjs');
         evidence.keyboard = await capturePageKeyboard(page);
         for (const issue of evidence.keyboard.issues) {
           issues.push({ type: 'keyboard-navigation', message: issue });
         }
       } catch (error) { issues.push({type:'keyboard-navigation', message:error.message}); }
     }
     records.push({name, width, height, issues, ...evidence});
     if (issues.length) console.error(sample, width, JSON.stringify(issues));
     continue;
   }
   const file = screenshot || issues.length ? `${name}-${width}.png` : null;
   if (file) {
     const fullPage = (width === 390 || width === 1440) && !await page.$('dialog[open]');
     await page.screenshot({ path: join(screenshots, file), fullPage });
   }
   records.push({ name, width, height, file, issues });
  }
  } finally {
    if (cdp) {
      await cdp.send('Emulation.setTouchEmulationEnabled', {enabled:false});
      await cdp.detach();
    }
  }
  if (uxCapture && ['dashboard', 'new-article-editor', 'article-editor', 'settings-theme'].includes(name)) {
    try { await captureKeyboard(page, screenshots, name); }
    catch (error) { errors.push(name + ': ' + error.message); console.error(error); }
  }
  if (uxCapture) await writeFile(join(screenshots, 'report.json'), JSON.stringify({commit:process.env.GITHUB_SHA, fixture:'site-fixture', records, errors}, null, 2));
  await page.setViewport({width:1440,height:uxCapture ? 900 : 1000});console.log('Captured '+name);
 };
 if (process.env.STUDIO_UX_EXTRA === '1') {
   const context = {browser, base, studio, origin, capture, password:'studio-form-test-2026'};
   for (const [file, entry] of [
     ['ux-extra-content', 'captureExtraContent'], ['ux-extra-editor', 'captureExtraEditor'], ['ux-extra-settings', 'captureExtraSettings'],
     ['ux-extra-document', 'captureExtraDocument'], ['ux-extra-actions', 'captureExtraActions'],
   ]) {
     const group = process.env.STUDIO_UX_GROUP || 'all';
     if (group !== 'all' && file !== 'ux-extra-' + group) continue;
     try { await (await import('./' + file + '.mjs'))[entry](context); }
     catch (error) { errors.push(file + ': ' + error.message); console.error(error); }
   }
 } else {
 // Keep React unloaded while inspecting the actual production document and CSP-compatible startup script.
 const startup = await browser.newPage();
 await startup.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
 await startup.evaluateOnNewDocument(() => localStorage.setItem('studio-theme', 'dark'));
 await startup.setRequestInterception(true);
 startup.on('request', request => request.resourceType() === 'script' && !request.url().endsWith('/appearance.js') ? request.abort() : request.continue());
 await startup.goto(origin, { waitUntil: 'load' });
 const darkFirstPaint = await startup.evaluate(() => !!document.querySelector('#app > #studio-opening:only-child [role="status"]')
   && document.documentElement.dataset.theme === 'dark'
   && getComputedStyle(document.documentElement).backgroundColor === 'rgb(17, 17, 19)');
 if (!darkFirstPaint) throw new Error('Saved dark mode must paint the canvas before React starts');
 const migrated = await startup.evaluate(() => {
   const saved = JSON.parse(localStorage.getItem('studio-appearance'));
   localStorage.removeItem('studio-appearance');
   return saved?.['extra.style.color_scheme'] === 'dark' && localStorage.getItem('studio-theme') === null;
 });
 if (!migrated) throw new Error('Existing device theme was not migrated');
 await startup.close();
 if (uxCapture) {
   await page.goto(origin,{waitUntil:'domcontentloaded'});
   await page.waitForSelector('.login-panel .loading-panel');
   await page.waitForFunction(() => document.querySelector('.loading-panel')?.textContent.includes('加载比平时久一些'));
   await capture('login-loading');
   captureAuthConfig = '';
   await heldAuth.respond({status:503,contentType:'application/json',body:JSON.stringify({error:'请求失败，请稍后再试'})});
   await page.waitForSelector('.login-panel [role=alert]');
   await capture('login-error');
   await page.click('.login-panel .error-more');
   await page.waitForSelector('.error-dialog[open]');
   await capture('login-error-details');
   await page.keyboard.press('Escape');
   await page.waitForFunction(() => document.activeElement?.matches('.error-more'));
   await click('重试连接');
   await page.waitForSelector('[name=username]');
   for (const [mode, query] of [['oidc','denied'], ['combined','failed']]) {
     captureAuthConfig = mode;
     await page.goto(origin + '/?login=' + query, {waitUntil:'networkidle0'});
     await page.waitForSelector('a[href="/api/auth/oidc/start"]');
     await page.waitForSelector('.login-panel [role=alert]');
     await capture('login-' + mode + '-' + query);
   }
   captureAuthConfig = '';
 }
 await page.goto(origin,{waitUntil:'networkidle0'});await capture('login');
 await page.type('[name=username]','owner');await page.type('[name=password]','studio-form-test-2026');await click('进入创作中心');await page.waitForSelector('.thread-composer textarea');await capture('dashboard');
 if (uxCapture) {
   await openMobileMenu(page);
   await capture('more');
   await page.waitForSelector('.more-page [data-view=appearance]', {visible:true});
   await page.locator('.more-page [data-view=appearance]').click();
   await page.waitForSelector('.settings-page[data-settings-group="appearance"]');
   await capture('appearance');
 }
 if (uxCapture) {
   try { await captureWorkspace({browser, capture, base, studio}); }
   catch (error) { errors.push('Workspace: ' + error.message); console.error(error); }
 }
 await click('使用指南'); await page.waitForSelector('.guide-page'); await capture('guide', {expand:true});
 for(const schema of settingsSchemas){await click(schema.title);await page.waitForFunction(title=>document.querySelector('.settings-page h1')?.textContent===title,{},schema.title);await page.waitForSelector('.settings-grid');await capture('settings-'+schema.id,{expand:true});}
 for(const [kind,newLabel]of [['文章','新建文章'],['页面','新建页面'],['合集管理','新建内容']]){
  await click(kind);await page.waitForSelector('.content-library');await capture('library-'+({'文章':'article','页面':'page','合集管理':'collection'}[kind]));
  if (uxCapture && kind === '文章') {
    const search = '.topbar .search-box input';
    await page.click('.topbar .search-trigger');
    await page.type(search, 'fixture-no-matching-content');
    await page.waitForSelector('.content-library .empty-state');
    await capture('library-article-empty');
    await page.locator('.content-library .empty-state button').click();
    await page.waitForFunction(selector => document.activeElement?.matches(selector), {}, search);
    await page.waitForSelector('.content-library .content-row');
    assert.equal(await page.$eval(search, field => field.value), '');
    await capture('library-article-recovered');
  }
  await click(newLabel);
  if (kind === '文章') {
    await page.waitForSelector('.title-field textarea', { visible: true });
    await capture('create-article');
    await page.locator('.editor-aside [data-section="classify"]').click();
    await page.locator('button[name="article-collection"]').click();
    await page.waitForSelector('.anchored-choice-menu[open]');
    await capture('article-series-menu');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.anchored-choice-menu', { hidden: true });
    continue;
  }
  await page.waitForSelector('.modal');
  assert.equal(await page.$eval('.creation-dialog h2', node => node.textContent), kind === '合集管理' ? '新建分组' : newLabel);
  assert.equal(await page.$eval('.creation-dialog button.primary', button => button.disabled), true);
  await capture(kind === '页面' ? 'create-page' : 'create-collection');
  if(kind==='页面'){await page.click('button[name="page-template"]');await page.waitForSelector('.selection-dialog[open]');await capture('select-template');await closeDialog();}
  await click('取消');
 }
 await click('文章');
 await click('新建文章');
 await page.waitForSelector('.title-field textarea', { visible: true });
 await page.type('.title-field textarea', '新文章发布时间');
 await page.type('input[name="slug"]', 'publication-audit');
 await page.waitForSelector('.metadata-card input[name="date-time"]');
 if(!await page.$eval('.metadata-card input[name="date-time"]',e=>e.value))throw new Error('New articles need a complete publication timestamp');
 await capture('new-article-editor',{expand:true});
 await click('动态');
 await discardEditorChangesAndLeave(page);
 await page.waitForSelector('.thread-library .thread-composer textarea', { visible: true });
 await capture('threads', { expand: true });
 const saveThread = '.thread-composer .save-button-main';
 assert.equal(await page.$eval(saveThread, button => button.disabled), true);
 await page.click('.thread-composer button[name="extra.topics"]');await page.waitForSelector('dialog[open]');await capture('select-topics');await page.type('dialog[open] input[type=search]', '新话题');assert.equal(await page.$eval('.selection-dialog[open] .selection-footer button', button => button.disabled), true);await capture('create-topic-inline');await closeDialog();
 await page.click('.composer-tools > .composer-more[aria-expanded=false]');
 await click('添加引用');await page.waitForSelector('dialog[open]');await capture('reference-internal');await click('外部文章');
 const addExternal = '.reference-dialog .selection-footer button';
 assert.equal(await page.$eval(addExternal, button => button.disabled), true);
 await capture('reference-external');
 await page.type('.external-reference-fields input[type=url]', 'https://example.com/post');
 assert.equal(await page.$eval(addExternal, button => button.disabled), false);
 await page.click(addExternal);
 await page.waitForSelector('.reference-dialog', { hidden: true });
 assert.equal(await page.$eval(saveThread, button => button.disabled), false, 'A reference is sufficient to save a thread');
 await page.click('.thread-composer .reference-chips li button');
 await page.waitForSelector('.thread-properties-heading', {visible:true});await capture('thread-publishing');
 const threadTitle = '.thread-composer .thread-title-field input';
 await page.type(threadTitle, 'Title only');
 assert.equal(await page.$eval(saveThread, button => button.disabled), false);
 await page.$eval(threadTitle, input => input.select());
 await page.keyboard.press('Backspace');
 assert.equal(await page.$eval(threadTitle, input => input.value), '');
 assert.equal(await page.$eval(saveThread, button => button.disabled), true);
 await page.waitForSelector('.thread-date-trigger.date-missing');
 await page.click('.thread-composer .thread-date-trigger');await page.waitForSelector('.publication-date-dialog[open]');await capture('publication-date');
 const dateDialog = '.publication-date-dialog[open]';
 assert.equal(await page.$$eval(dateDialog + ' button', buttons => buttons.some(button => button.textContent === '移除时间')), false);
 await click('使用当前时间');await click('应用时间');
 await page.waitForSelector('.thread-date-value');
 await page.click('.thread-composer .thread-date-trigger');await page.waitForSelector(dateDialog);
 await click('移除时间');await page.waitForSelector('.thread-date-trigger.date-missing');
 await click('详情');await page.waitForSelector('.thread-detail-page');await capture('thread-detail');await click('编辑动态');await page.waitForSelector('.thread-editor');await capture('thread-editor',{expand:true});
 await click('话题管理');await page.waitForFunction(() => document.querySelector('.page-heading h1')?.textContent === '话题管理');await capture('topics');await click('新建话题');await page.waitForSelector('.editor-page');await capture('topic-editor',{expand:true});
 await click('文章');
 await discardEditorChangesAndLeave(page);
 await page.locator('.content-row[data-path="content/articles/welcome/index.md"]').click();
 await page.waitForSelector('.markdown-source');
 await capture('article-editor', { expand: true });
 const originalMarkdown = await page.$eval('.markdown-source', field => field.value);
 await click('预览');
 await page.waitForSelector('.markdown-preview');
 await capture('article-preview');
 await click('可视化编辑');
 await page.waitForSelector('.vditor-ir [contenteditable=true]');
 await capture('article-rich-editor');
 await click('Markdown');
 await page.waitForSelector('.markdown-source');
 if (await page.$eval('.markdown-source', field => field.value) !== originalMarkdown) {
   throw new Error('Opening the rich editor changed the source Markdown');
 }
 await page.click('.language-version-bar > button[aria-expanded]');await page.waitForSelector('.language-version-create');await capture('add-language');await page.click('.language-version-bar > button[aria-expanded]');
 await page.select('.language-switcher select','en');await capture('article-editor-en');if(await page.$eval('.autosave-control select', el=>el.selectedOptions[0].textContent)!=='Off')throw new Error('Autosave must follow the UI language');await page.select('.language-switcher select','zh-CN');
 await click('AI 摘要');await page.waitForSelector('dialog[open]');await capture('ai-summary');
 const summaryField = '.ai-assistant-dialog textarea';
 assert.equal(await page.$eval(summaryField, input => input.placeholder), '手动输入摘要');
 await page.type(summaryField, '手动摘要');
 assert.equal(await page.$eval('.ai-assistant-dialog .selection-footer button', button => button.disabled), false);
 await click('取消');
 await page.locator('.editor-aside [data-section="cover"]').click();
 await click('AI 生成封面');await page.waitForSelector('dialog[open]');await capture('ai-cover');await click('取消');
 await click('选择或上传');await page.waitForSelector('dialog[open]');await capture('image-picker');await closeDialog();
 await page.locator('.editor-aside [data-section="more"]').click();
 await click('删除内容');
 // The fixture removes the translation and retains two thread references.
 // Neither scope may delete the last version until those references are removed.
 const checkReferencedArticle = async scope => {
   const dialog = '.delete-content-dialog[open]';
   await page.waitForSelector(dialog + ' .delete-content-scope select:enabled');
   await page.waitForSelector(dialog + ' .delete-content-usage');
   assert.equal(await page.$eval(dialog + ' .delete-content-scope select', field => field.value), scope);
   assert.equal(await page.$$eval(dialog + ' .delete-content-usage li', items => items.length), 2);
   assert.equal(await page.$eval(dialog + ' .delete-content-confirm', button => button.disabled), true);
   assert.equal(await page.$(dialog + ' .notice.error'), null);
 };
 await checkReferencedArticle('current');
 if (!await page.evaluate(() => document.activeElement === document.querySelector('.delete-content-dialog h2'))) throw new Error('Deletion must open with the heading focused');
 await capture('delete-content');
 await page.select('.delete-content-scope select', 'all');
 await checkReferencedArticle('all');
 await capture('delete-all-languages');await click('取消');
 await click('合集管理');await page.waitForSelector('.section-edit');await page.click('.section-edit');await page.waitForSelector('.editor-page');await capture('collection-editor',{expand:true});
 await click('合集管理');
 for (const [path, name, ready] of [
   ['docs/_index.md', 'collection-column', '[data-path="content/collections/docs/user/_index.md"]'],
   ['docs/user/_index.md', 'collection-series', '[data-path="content/collections/docs/user/01 intro.md"]'],
   ['docs/user/01 intro.md', 'chapter-editor', '.markdown-source'],
 ]) {
   await page.locator(`.content-row[data-path="content/collections/${path}"]`).click();
   await page.waitForSelector(ready);
   await capture(name);
 }
 await click('页面');
 await page.locator('.content-row[data-path="content/pages/privacy.md"]').click();
 await page.waitForSelector('.markdown-source');
 await page.waitForFunction(() => document.querySelector('.editor-hint')?.innerText.includes('没有独立的模板配置'));
 assert.equal(await page.$('.page-editor-tabs'), null, 'Plain pages should not offer an empty settings tab');
 assert.equal(await page.$('.embedded-settings'), null);
 await capture('page-without-settings');
 for(const layout of ['about','equipment','friends','music','wechat','archives','subscribe']){
  console.log('Opening page template', layout);
  await click('页面');
  const pageRow = `.content-row[data-path="content/pages/${layout}.md"]`;
  await page.waitForSelector(pageRow);
  // Returning from an editor restores the previous scroll position. A partially
  // visible row can be underneath the sticky header even after layout settles.
  await page.$eval(pageRow, row => {
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: 'center', behavior: 'instant' });
  });
  await page.locator(pageRow).click();
  await page.waitForSelector('.page-editor-tabs');
  if (layout === 'about') {
   await page.waitForSelector('.markdown-source', { visible: true });
   await capture('page-body');
  }
  await click('页面设置');
  await page.waitForSelector('.embedded-settings .settings-grid');
  const groups = pageProfile(layout).groups;
  assert.equal(await page.$$eval('.settings-group-tabs button', buttons => buttons.length), groups.length > 1 ? groups.length : 0);
  for (const group of groups) {
   if (groups.length > 1) {
    const tab = `.settings-group-tabs button[data-section="${group.id}"]`;
    await page.locator(tab).click();
    const selected = await page.waitForSelector(tab + '[aria-current=true]', { visible: true });
    assert.equal(await selected.evaluate(button => button.innerText.trim()), group.label);
   }
   await page.waitForSelector(`.embedded-settings[data-settings-group="${group.id}"] .settings-grid`, { visible: true });
   await settle();await capture('page-'+layout+'-'+group.id,{expand:true});
  }
 }
 if (uxCapture) {
   try { await captureUxVariants({page,capture,click}); }
   catch (error) {
     errors.push('Variants: ' + error.message);
     console.error(error);
     await page.screenshot({path:join(screenshots,'variants-failure.png')});
   }
 }
 await click('媒体库');await page.waitForSelector('.media-browser');await capture('media-library',{expand:true});
 await page.locator('[data-media-path="public/img/logo.webp"]').click();
 await page.waitForSelector('.media-details dd');
 await capture('media-details');
 await page.locator('.media-details-close').click();
 await page.select('.language-switcher select','en');await capture('media-library-en');

 if (uxCapture) {
   try { await captureSessionStates({browser, origin, capture, password:'studio-form-test-2026'}); }
   catch (error) { errors.push('Session: ' + error.message); console.error(error); }
 }
 }
 await writeFile(join(screenshots,'report.json'),JSON.stringify({...(uxCapture ? {commit:process.env.GITHUB_SHA, fixture:'site-fixture'} : {}),records,errors},null,2));
 console.log(JSON.stringify({measurements:records.length,screenshots:records.filter(r=>r.file).length,issues:records.filter(r=>r.issues.length),errors},null,2));
 if(errors.length||records.some(r=>r.issues.length))throw new Error('Form audit detected layout or browser errors; see report.json');
}

async function reportFailure(error) {
  console.error(error);
  try {
    if (uxCapture) {
      await writeFile(join(screenshots, 'failure.txt'), String(error?.stack ?? error));
    }
    // A second screenshot cannot diagnose a stalled screenshot command.
    if (browser?.connected && !error?.message?.includes('Page.captureScreenshot')) {
      const page = (await browser.pages()).at(-1);
      if (page) {
        console.error(await page.evaluate(() => document.body.innerText.slice(-2000)));
        await page.screenshot({ path: join(screenshots, 'failure.png') });
      }
    }
  } catch (captureError) {
    console.warn('Could not capture the failed browser state', captureError);
  }
  throw error;
}

async function stopServer() {
  if (server.exitCode !== null || server.signalCode) return;
  const stopped = new Promise(resolve => server.once('exit', resolve));
  server.kill('SIGTERM');
  await stopped;
}

await checkWithCleanup(
  () => auditForms().catch(reportFailure),
  () => browser?.close(),
  stopServer,
  () => rm(base, { recursive: true, force: true }),
);
