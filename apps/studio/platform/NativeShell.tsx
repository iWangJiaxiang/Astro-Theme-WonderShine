import {useTranslation} from '../src/i18n';
import {useApiState} from '../src/api';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { version } from '../package.json';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { appPlatform } from './app-platform';
import App from '../src/App';
import { session, reauthentication, pendingMutations } from '../src/api';
import { t } from '../src/i18n';
import { NativeConnection } from './NativeConnection';
import { NativeUpdates } from './NativeUpdates';
export default function NativeShell() {
  const translate = useTranslation();
  const windowTitle = translate('奇光Studio');
  useEffect(() => {
    if (appPlatform() !== 'desktop') return;
    void getCurrentWindow().setTitle(windowTitle).catch(() => {
      // The native window keeps the English title if the platform declines the change.
    });
  }, [windowTitle]);
  useApiState();
  const [createdSite, setCreatedSite] = useState(false);
  const [blogFolder, setBlogFolder] = useState<string>();
  const [remote, setRemote] = useState<string>();
  const [connected, setConnected] = useState(false);
  const resumeOnLaunch = useRef(true);
  const dispose = useRef<() => void>(() => {});
  useEffect(() => () => dispose.current(), []);
  function disconnect() { resumeOnLaunch.current = false; dispose.current(); dispose.current = () => {}; session.value = null; reauthentication.value = false; setConnected(false); }
  async function reconnect(address?: string) {
    if (!blogFolder || pendingMutations.value) throw new Error('正在保存或生成译文，请稍候。');
    const owner = session.value;
    const { tauriFiles } = await import('./tauri-filesystem');
    const { connectOrigin } = await import('./local-workspace');
    if (owner !== session.value) throw new Error('连接已更换，请重试');
    await connectOrigin(tauriFiles(blogFolder), blogFolder, address);
    if (owner !== session.value || pendingMutations.value) return;
    disconnect();
    resumeOnLaunch.current = true;
  }
  function renderWorkspace(controls: ReactNode) {
    if (!connected) {
      return <NativeConnection
        updateControls={controls}
        resumeOnLaunch={resumeOnLaunch.current}
        onConnected={(cleanup, created, folder, url) => {
          setCreatedSite(created);
          setBlogFolder(folder);
          setRemote(url);
          dispose.current = cleanup;
          setConnected(true);
        }}
        onDisconnect={disconnect}
      />;
    }
    return <>
      {!session.value && <button className="native-change-connection" disabled={pendingMutations.value > 0} onClick={disconnect}>{t('切换工作区')}</button>}
      <App workspaceSwitcher createdSite={createdSite} blogFolder={blogFolder} remote={remote}
        onReconnect={blogFolder ? reconnect : undefined} updateControls={controls} />
    </>;
  }
  return <div className={connected ? 'native-shell' : 'native-shell native-shell-connecting'}>
    {document.documentElement.dataset.nativePlatform === 'macos' && (
      <div className="native-window-drag" data-tauri-drag-region="" aria-hidden="true" />
    )}
    {import.meta.env.VITE_STUDIO_MAC_APP_STORE === 'true'
      ? renderWorkspace(<span className="native-version">Studio {import.meta.env?.VITE_STUDIO_RELEASE_VERSION || version} (TestFlight)</span>)
      : <NativeUpdates>{renderWorkspace}</NativeUpdates>}
  </div>;
}
