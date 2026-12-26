import assert from 'node:assert/strict';
import { checkWithCleanup } from '../check-with-cleanup.mjs';
import { checkWorkspaceNotice } from './workspace-notice.mjs';
import { checkDashboardPreview } from './dashboard-preview.mjs';
import { checkLegacyRecovery } from './legacy-recovery.mjs';
import { checkMediaPickerPreview } from './media-picker-preview.mjs';
import { checkMediaDisclosureRace } from './media-disclosure-race.mjs';
import { checkSelectionField } from './selection-field.mjs';
import { checkAppLocaleScope } from './app-locale-scope.mjs';
import { checkAppLocaleEditors } from './app-locale-editors.mjs';
import { checkSettingsRelationsOwnership } from './settings-relations-ownership.mjs';
import { checkLocalizedContentOwnership } from './localized-content-ownership.mjs';
import { existsSync } from 'node:fs';
import { build } from 'esbuild';
import puppeteer from 'puppeteer-core';
import { fileURLToPath } from 'node:url';

const started = performance.now();
process.once('exit', code => {
  console.log(`React lifecycle process exited with ${code} after ${Math.round(performance.now() - started)} ms`);
});
const studio = fileURLToPath(new URL('../../', import.meta.url));
const fixture = await build({
  stdin: {
    resolveDir: studio, loader: 'tsx', sourcefile: 'react-lifecycle-fixture.tsx', contents: `
import React, { Suspense, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { useLayoutEffect, useRef, useState, useImperativeHandle, useSyncExternalStore } from 'react';
let count=0;
const events: number[] = [], labels: string[] = [];
const listeners = new Set<()=>void>();
let setups = 0, cleanups = 0, mounted = 0, aliveCallbacks = 0;
function increment(){ count++; for (const listener of listeners) listener(); }
function subscribe(listener:()=>void){
  setups++;
  const notify = ()=>{ events.push(count); listener(); };
  listeners.add(notify);
  return ()=>{listeners.delete(notify);cleanups++;};
}
function Counter({label}:{label:string}) {
  const value = useSyncExternalStore(subscribe,()=>count);
  const last = useRef(label);
  useLayoutEffect(()=>{ if(last.current!==label)labels.push(label); last.current=label; },[label]);
  useLayoutEffect(()=>{
    let alive=true;
    mounted++;
    queueMicrotask(()=>{if(alive)aliveCallbacks++;});
    return ()=>{alive=false;};
  },[]);
  return <button id="counter" onClick={increment}>{label}:{value}</button>;
}
function ChildHandle({ref}) {
  useImperativeHandle(ref,()=>({ready:true}),[]);
  return <span>Child</span>;
}
function RefParent() {
  const [child,attach] = useState<{ready:boolean}|null>(null);
  const [clicks,setClicks]=useState(0);
  return <><ChildHandle ref={attach}/><button id="ref-parent" onClick={()=>setClicks(n=>n+1)}>{String(child?.ready)}:{clicks}</button></>;
}
const pending = new Promise<never>(() => {});
function Suspended() { throw pending; }
const root = createRoot(document.getElementById('root')!);
Object.assign(window, {
  fixture: {
    show(key = 'first', label = 'Count') { root.render(<StrictMode><Counter key={key} label={label} /></StrictMode>); },
    suspend() { root.render(<Suspense fallback={<p id="pending">Waiting</p>}><Counter label="Never committed" /><Suspended /></Suspense>); },
    clear() { root.render(null); },
    handles() { root.render(<StrictMode><RefParent /></StrictMode>); },
    increment,
    stats() { return { events, labels, setups, cleanups, mounted, aliveCallbacks }; },
  },
});
` },
  bundle: true, platform: 'browser', format: 'iife', write: false,
  define: { 'process.env.NODE_ENV': '"development"' },
});
const executablePath = process.env.STUDIO_TEST_BROWSER || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync);
if (!executablePath) throw new Error('Set STUDIO_TEST_BROWSER to Chrome/Chromium.');
const browser = await puppeteer.launch({ headless: true, executablePath });
await checkWithCleanup(async () => {
  await checkWorkspaceNotice(browser);
  await checkDashboardPreview(browser);
  await checkLegacyRecovery(browser);
  await checkMediaDisclosureRace(browser);
  await checkMediaPickerPreview(browser);
  await checkSelectionField(browser);
  await checkAppLocaleScope(browser);
  await checkAppLocaleEditors(browser);
  // Keep each suite's scenarios in order, with independent storage and pages.
  // Wait for both cleanups before closing Chrome, even if a scenario fails.
  const suites = [checkSettingsRelationsOwnership, checkLocalizedContentOwnership];
  const results = await Promise.allSettled(suites.map(async check => {
    const context = await browser.createBrowserContext();
    console.time(check.name);
    await checkWithCleanup(
      () => check(context),
      () => context.close(),
      () => console.timeEnd(check.name),
    );
  }));
  const failures = results.filter(result => result.status === 'rejected').map(result => result.reason);
  if (failures.length) throw new AggregateError(failures, 'Studio settings or translation checks failed');

  const page = await browser.newPage(), errors = [], warnings = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') warnings.push(message.text()); });
  await page.setContent('<!doctype html><div id="root"></div>');
  await page.addScriptTag({ content: fixture.outputFiles[0].text });
  await page.evaluate(() => window.fixture.show());
  await page.waitForFunction(() => document.querySelector('#counter')?.textContent === 'Count:0');
  await page.click('#counter');
  await page.waitForFunction(() => document.querySelector('#counter')?.textContent === 'Count:1');
  let stats = await page.evaluate(() => window.fixture.stats());
  assert.deepEqual(stats.events, [1], 'StrictMode replay must retain one active subscription');
  assert.equal(stats.setups - stats.cleanups, 1);
  assert.ok(stats.aliveCallbacks > 0, 'async guards must be fresh after replay');

  await page.evaluate(() => window.fixture.show('first', 'Updated'));
  await page.waitForFunction(() => document.querySelector('#counter')?.textContent === 'Updated:1');
  stats = await page.evaluate(() => window.fixture.stats());
  assert.deepEqual(stats.labels, ['Updated']);
  const beforeRemount = stats.setups;
  await page.evaluate(() => window.fixture.show('second'));
  await page.waitForFunction(() => document.querySelector('#counter')?.textContent === 'Count:1');
  await page.click('#counter');
  await page.waitForFunction(() => document.querySelector('#counter')?.textContent === 'Count:2');
  stats = await page.evaluate(() => window.fixture.stats());
  assert.ok(stats.setups > beforeRemount);
  assert.equal(stats.setups - stats.cleanups, 1);
  assert.deepEqual(stats.events, [1, 2], 'remount must not leave duplicate subscriptions');

  await page.evaluate(() => window.fixture.clear());
  await page.waitForFunction(() => !document.querySelector('#counter'));
  stats = await page.evaluate(() => window.fixture.stats());
  assert.equal(stats.setups, stats.cleanups, 'unmount must dispose every subscription');
  await page.evaluate(() => window.fixture.increment());
  assert.deepEqual((await page.evaluate(() => window.fixture.stats())).events, [1, 2]);

  const setupBeforeSuspense = stats.setups;
  await page.evaluate(() => window.fixture.suspend());
  await page.waitForSelector('#pending');
  await page.evaluate(() => window.fixture.increment());
  stats = await page.evaluate(() => window.fixture.stats());
  assert.equal(stats.setups, setupBeforeSuspense, 'abandoned renders must not create subscriptions or perform setup');
  assert.deepEqual(stats.events, [1, 2]);
  await page.evaluate(() => window.fixture.handles());
  await page.waitForFunction(() => document.querySelector('#ref-parent')?.textContent === 'true:0');
  for (let i=1; i<=5; i++) { await page.click('#ref-parent'); await page.waitForFunction(i=>document.querySelector('#ref-parent')?.textContent === 'true:'+i,{},i); }
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
}, async () => {
  console.time('Closing Chrome');
  await browser.close();
  console.timeEnd('Closing Chrome');
});
console.log('PASS: React StrictMode replay, prop updates, async guards, real unmount/remount and abandoned Suspense renders.');
