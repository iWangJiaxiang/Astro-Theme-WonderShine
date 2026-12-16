import { createElement, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { initializeDebugLog } from './debug-log';
import { StudioTheme } from './app/StudioTheme';
import { LoadingState } from './components';
import App from './App';
import { installMobileShell } from '../platform/mobile';
import '../platform/mobile.css';
import './studio.css';
const NativeShell = lazy(() => import('../platform/NativeShell'));
const native = '__TAURI_INTERNALS__' in window;
const disposeMobileShell = installMobileShell(native);
import.meta.hot?.dispose(disposeMobileShell);
const debugFile = native ? import('../platform/debug-file').then(module => module.debugFile) : undefined;
void initializeDebugLog(debugFile);

const workspace = native
  ? createElement(
      Suspense,
      { fallback: createElement(LoadingState, { layout: 'launch', label: '正在打开创作中心…' }) },
      createElement(NativeShell),
    )
  : createElement(App);

createRoot(document.getElementById('app')!).render(createElement(StudioTheme, { children: workspace }));
