import {useTranslation} from '../src/i18n';
import {useApiState} from '../src/api';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { version } from '../package.json';
import App from '../src/App';
import { session, reauthentication, pendingMutations } from '../src/api';
import { t } from '../src/i18n';
import { NativeConnection } from './NativeConnection';
import { NativeUpdates } from './NativeUpdates';
export default function NativeShell() {
  useTranslation();
  useApiState();
  const [createdSite, setCreatedSite] = useState(false);
  const [blogFolder, setBlogFolder] = useState<string>();
  const [connected, setConnected] = useState(false);
  const resumeOnLaunch = useRef(true);
  const dispose = useRef<() => void>(() => {});
  useEffect(() => () => dispose.current(), []);
  function disconnect() { resumeOnLaunch.current = false; dispose.current(); dispose.current = () => {}; session.value = null; reauthentication.value = false; setConnected(false); }
  function renderWorkspace(controls: ReactNode) {
    if (!connected) {
      return <NativeConnection
        updateControls={controls}
        resumeOnLaunch={resumeOnLaunch.current}
        onConnected={(cleanup, created, folder) => {
          setCreatedSite(created);
          setBlogFolder(folder);
          dispose.current = cleanup;
          setConnected(true);
        }}
        onDisconnect={disconnect}
      />;
    }
    return <>
      {!session.value && <button className="native-change-connection" disabled={pendingMutations.value > 0} onClick={disconnect}>{t('切换工作区')}</button>}
      <App workspaceSwitcher createdSite={createdSite} blogFolder={blogFolder} updateControls={controls} />
    </>;
  }
  return <div className={connected ? 'native-shell' : 'native-shell native-shell-connecting'}>
    {document.documentElement.dataset.nativePlatform === 'macos' && (
      <div className="native-window-drag" data-tauri-drag-region="" aria-hidden="true" />
    )}
    {import.meta.env.VITE_STUDIO_MAC_APP_STORE === 'true'
      ? renderWorkspace(<span className="native-version">Studio {version} (TestFlight)</span>)
      : <NativeUpdates>{renderWorkspace}</NativeUpdates>}
  </div>;
}
