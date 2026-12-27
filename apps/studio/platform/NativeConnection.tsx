import { useStudioPrompt } from '../src/components/design/Prompt';
import { Action, SwitchField } from '../src/components/design/Controls';
import { BrandMark } from '../src/components/design/BrandMark';
import { Glass } from '../src/components/glass/glass';
import {useTranslation} from '../src/i18n';
import { listenForMobileBack } from '../src/mobile-back';
import { appPlatform } from './app-platform';
import PageBackButton from '../src/components/PageBackButton';
import DebugSettings from '../src/components/DebugSettings';
import { ContentGroupSummary } from "../src/components/ContentGroup";
import { ErrorNotice } from "../src/components/ErrorNotice";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { GitProgressEvent } from 'isomorphic-git';
import { open } from '@tauri-apps/plugin-dialog';
import { NewSiteForm, StudioResources, WorkspaceChoices } from '../src/components';
import type { WorkspaceChoice } from '../src/components/WorkspaceChoices';
import type { SiteSetup } from '../shared/site-setup';
import { validateLocalPath, hostingProviders, type HostingKind, type WorkspaceProfile } from './hosting';
import { tauriFiles } from './tauri-filesystem';
import LoadingState from '../src/components/LoadingState';
import LanguageSwitcher from '../src/components/LanguageSwitcher';
import Icon from '../src/components/Icon';
import { t, type Message } from '../src/i18n';
import { errorMessage } from '../src/api';
import './native.css';
import { forgetRemoteAi, writeAiSecret } from './ai-vault';
import { forgetGitGrant, usesAccountLogin } from './git-vault';
import { isOAuthRemote, type AccountRepository, type GitGrant, type ProviderAccount } from './provider-auth';
import AccountLogin from './AccountLogin';
import { matchWorkspace, readWorkspaces, writeWorkspaces, serviceAddress, type SavedWorkspace, type ServiceWorkspace } from './workspace-registry';
function savedProfiles(): { records: SavedWorkspace[]; error: string } {
  try { return { records: readWorkspaces(localStorage), error: '' }; }
  catch { return { records: [], error: '无法读取工作区记录，请检查存储权限或恢复备份。' }; }
}
const blank = (): WorkspaceProfile => ({ id: crypto.randomUUID(), label: '', provider: 'generic', url: '', branch: '', username: '', authorName: '', authorEmail: '' });
type Connection = WorkspaceChoice | 'choose' | 'remote';
const progressLabels: Record<string, string> = {
  'Receiving objects': '接收仓库数据', 'Resolving deltas': '整理仓库数据',
  'Updating workdir': '写入本地文件', 'Analyzing workdir': '检查本地文件',
  'Counting objects': '统计仓库文件', 'Compressing objects': '准备仓库数据',
};
type Props = {
  updateControls?: ReactNode;
  resumeOnLaunch: boolean;
  onConnected(dispose: () => void, createdSite: boolean, blogFolder?: string, remote?: string): void;
  onDisconnect(): void;
};

export function NativeConnection({ onConnected, onDisconnect, resumeOnLaunch, updateControls }: Props) {
  useTranslation();
  const { prompt, showPrompt } = useStudioPrompt();
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const folderAvailable = appPlatform() === 'desktop';
  const [initial] = useState(savedProfiles);
  const [resumeTarget] = useState(() => {
    if (!resumeOnLaunch) return null;
    // Records are ordered by last successful open. Desktop can also reopen
    // user-selected folders through Tauri's persisted filesystem scope.
    if (folderAvailable) {
      return initial.records.find(item => !item.archived && item.source !== 'service') ?? null;
    }
    const recent = initial.records[0];
    return recent && !recent.archived && recent.source !== 'local' ? recent : null;
  });
  const [resuming, setResuming] = useState(!!resumeTarget);
  const attemptedResume = useRef(false);
  useEffect(() => {
    if (!resumeTarget || attemptedResume.current) return;
    attemptedResume.current = true;
    void openWorkspace({ ...resumeTarget }, '', 'resume');
  }, [resumeTarget]);
  const [records, setRecords] = useState(initial.records);
  const activeRecords = records.filter(item => !item.archived);
  const archivedRecords = records.filter(item => item.archived);
  const profiles = activeRecords.filter((item): item is WorkspaceProfile => item.source !== 'service');
  const [service, setService] = useState<ServiceWorkspace | null>(null);
  const [showForm, setShowForm] = useState(!initial.records.length);
  function persist(next: SavedWorkspace[]) {
    if (initial.error) throw new Error(initial.error);
    try { writeWorkspaces(localStorage, next); } catch { throw new Error('无法保存工作区记录，请检查存储权限。'); }
    setRecords(next);
  }
  const connectionHeading = useRef<HTMLHeadingElement>(null);
  const connectButton = useRef<HTMLButtonElement>(null);
  const [focusAfterChoice, setFocusAfterChoice] = useState<'heading' | 'connect' | null>(null);
  useLayoutEffect(() => {
    if (!focusAfterChoice) return;
    const target = focusAfterChoice === 'connect' ? connectButton.current : connectionHeading.current;
    target?.focus();
    setFocusAfterChoice(null);
  }, [focusAfterChoice]);
  function selectWorkspace(item: SavedWorkspace) {
    setToken('');
    setError('');
    setShowForm(true);
    setIncludeSubmodules(false);
    if (item.source === 'service') {
      rememberConnection();
      setService(item);
      setAddress(item.address);
      setConnection('remote');
    } else {
      setService(null);
      setProfile(item);
      setConnection(item.source === 'local' ? 'local' : 'clone');
    }
  }
  function renameWorkspace(item: SavedWorkspace) {
    showPrompt({
      title: t('重命名'),
      input: { label: t('工作区名称'), value: item.label },
      action: t('重命名'),
      onConfirm(label) {
        try {
          persist(records.map(record => record.id === item.id ? { ...record, label } : record));
        } catch (reason) {
          setError((reason as Error).message);
        }
      },
    });
  }
  function archiveWorkspace(item: SavedWorkspace) {
    showPrompt({
      title: t('归档记录'),
      message: t('归档仅隐藏记录，保留原编号、文件和草稿，可随时恢复。确定继续吗？'),
      action: t('归档记录'),
      onConfirm() {
        try {
          persist(records.map(record => record.id === item.id ? { ...record, archived: true } : record));
          setToken('');
          setShowForm(false);
        } catch (reason) {
          setError((reason as Error).message);
        }
      },
    });
  }
  function requestDeletion(item: SavedWorkspace) {
    showPrompt({
      title: t('删除记录'),
      message: t('删除「{name}」的连接记录？文件、草稿和本地提交会保留在设备上，重新添加时可能无法找回原草稿。', { name: item.label }),
      action: t('删除记录'),
      destructive: true,
      onConfirm: () => void deleteRecord(item),
    });
  }
  async function deleteRecord(item: SavedWorkspace) {
    setBusy(true);
    try {
      if (item.source === 'service') {
        await forgetRemoteAi(item.id);
      } else {
        if (item.url.startsWith('https://')) await forgetGitGrant(item);
        if (localStorage.getItem('wondershine.native.ai.v1:' + item.id)) {
          await writeAiSecret('ai-' + item.id, null);
          localStorage.removeItem('wondershine.native.ai.v1:' + item.id);
        }
      }
      const next = records.filter(record => record.id !== item.id);
      persist(next);
      if (profile.id === item.id || service?.id === item.id || !next.length) {
        setProfile(blank());
        setService(null);
        setAddress('');
        setToken('');
        setIncludeSubmodules(false);
        setConnection(folderAvailable ? 'choose' : 'clone');
        setShowForm(!next.length);
      }
      setError('');
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  const [profile, setProfile] = useState<WorkspaceProfile>(() => (folderAvailable ? profiles[0] : profiles.find(item => item.source !== 'local')) || blank());
  const [newDirectory, setNewDirectory] = useState('');
  const [connection, setConnection] = useState<Connection>(folderAvailable ? 'choose' : 'clone');
  const choosing = connection === 'choose';
  const parentConnection = useRef({ mode: connection, form: showForm });
  function rememberConnection() {
    if (connection !== 'remote') parentConnection.current = { mode: connection, form: showForm };
  }
  function returnToConnection() {
    if (connection === 'remote') {
      setConnection(parentConnection.current.mode);
      setShowForm(parentConnection.current.form);
    } else if (accountRepository && !records.length) {
      setProfile(blank());
    } else if (folderAvailable && !choosing && !records.length) {
      setConnection('choose');
    } else {
      setShowForm(false);
    }
    setToken('');
    setError('');
    setFocusAfterChoice('heading');
  }
  const [includeSubmodules, setIncludeSubmodules] = useState(false);
  const [address, setAddress] = useState('');
  const [token, updateToken] = useState('');
  const login = useRef<{ grant: GitGrant; url: string; provider: string; username: string } | null>(null);
  function setToken(value: string) { login.current = null; updateToken(value); }
  const [busy, setBusy] = useState(false), [error, setError] = useState<Message>('');
  useLayoutEffect(() => {
    if (!busy) return;
    const protect = (event: Event) => event.preventDefault();
    window.addEventListener('studio:before-install', protect);
    return () => window.removeEventListener('studio:before-install', protect);
  }, [busy]);
  const [progress, setProgress] = useState<GitProgressEvent | null>(null);
  const progressLabel = progress ? progressLabels[progress.phase] || '下载仓库' : '正在连接仓库';
  const progressValue = progress?.total && progress.total > 0 ? Math.min(100, Math.max(0, Math.floor(progress.loaded / progress.total * 100))) : undefined;
  const savedProfile = profiles.find(item => item.id === profile.id);
  const existing = !!savedProfile;
  const showNewAuthorHint = !folderAvailable && !existing;
  const local = connection === 'local';
  const [manualProfile, setManualProfile] = useState<WorkspaceProfile | null>(null);
  const savedAccount = connection === 'clone' && savedProfile?.username
    && isOAuthRemote(savedProfile.provider, savedProfile.url) ? savedProfile : null;
  // Keep the form read-only until the stored credential type is known.
  const accountRepository = savedAccount ? manualProfile !== savedAccount
    : connection === 'clone' && profile.authMode === 'oauth';
  useEffect(() => {
    if (!showForm || !savedAccount || resuming) return;
    let cancelled = false;
    void usesAccountLogin(savedAccount).then(authorized => {
      if (!cancelled) setManualProfile(authorized ? null : savedAccount);
    }).catch(reason => {
      if (!cancelled) setError(errorMessage(reason));
    });
    return () => { cancelled = true; };
  }, [showForm, savedAccount, resuming]);
  function field(key: keyof WorkspaceProfile, value: string) { if (key === 'url' || key === 'provider' || key === 'username') setToken(''); setProfile(current => ({ ...current, [key]: value })); }
  function switchConnection(value: Connection, adding = false) {
    if ((value === 'local' || value === 'create') && !folderAvailable) value = 'clone';
    if (!adding && value === connection && showForm) return;
    if (value === 'remote') rememberConnection();
    setConnection(value);
    setError('');
    setToken('');
    setService(null);
    setAddress('');
    setShowForm(true);
    setIncludeSubmodules(false);
    if (value === 'create' || value === 'choose') {
      setNewDirectory('');
      setProfile(blank());
    } else if (value !== 'remote') {
      const recent = profiles.find(item => value === 'local' ? item.source === 'local' : item.source !== 'local');
      setProfile(!adding && existing && recent ? recent : blank());
    }
  }
  async function chooseFolder() {
    setBusy(true); setError(''); setToken('');
    try {
      const creating = connection === 'create';
      const selected = await open({
        directory: true, multiple: false, recursive: true,
        title: creating ? t('选择空文件夹') : t('选择本地仓库'),
        defaultPath: creating ? newDirectory || undefined : profile.localPath,
      });
      if (typeof selected !== 'string') return;
      if (creating) {
        setNewDirectory('');
        if (selected.startsWith('/') && selected.includes('\\')) throw new Error('请选择有效的本地仓库文件夹');
        const root = validateLocalPath(selected);
        const { requireEmptyFolder } = await import('./initialize-site');
        await requireEmptyFolder(tauriFiles(root), root);
        if (records.some(record => record.source === 'local' && record.localPath === root)) {
          throw new Error('这个文件夹已有关联的工作区记录。请换一个空文件夹，避免混用草稿。');
        }
        setNewDirectory(root);
        return;
      }
      const { inspectLocalRepository } = await import('./local-workspace');
      const detected = await inspectLocalRepository(tauriFiles(selected), selected);
      const previous = profiles.find(item => item.localPath === detected.localPath);
      setProfile({ ...detected, ...(previous ? { id: previous.id, authorName: detected.authorName || previous.authorName, authorEmail: detected.authorEmail || previous.authorEmail, username: previous.username } : {}) });
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }
  async function createBlog(input: SiteSetup) {
    if (busy || !folderAvailable || !newDirectory || initial.error) return;
    setBusy(true);
    setError('');
    try {
      const { validateSiteSetup } = await import('../core/site-setup');
      const site = validateSiteSetup(input);
      const { initializeSite, studioAuthor } = await import('./initialize-site');
      const { inspectLocalRepository } = await import('./local-workspace');
      const files = tauriFiles(newDirectory);
      await initializeSite(files, newDirectory, __STUDIO_STARTER__, site);
      // Creation is complete. Any retry must open this folder, never initialize it again.
      setConnection('local');
      const detected = await inspectLocalRepository(files, newDirectory);
      const created = { ...detected, label: site.title, authorName: studioAuthor.name, authorEmail: studioAuthor.email };
      setProfile(created);
      await openWorkspace(created, '', 'created');
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  function openAccountRepository(account: ProviderAccount, repository: AccountRepository) {
    const selected: WorkspaceProfile = {
      ...blank(),
      authMode: 'oauth',
      provider: account.provider,
      url: repository.url,
      branch: repository.branch,
      label: repository.name,
      username: account.username,
      authorName: account.name,
      authorEmail: account.email,
    };
    const { token, refreshToken, expiresAt, refreshExpiresAt, clientId } = account;
    login.current = {
      grant: { token, refreshToken, expiresAt, refreshExpiresAt, clientId },
      url: selected.url,
      provider: selected.provider,
      username: selected.username,
    };
    setProfile(selected);
    updateToken('');
    // Git fills in the default branch during cloning. Keep the retry form independent.
    void openWorkspace({ ...selected }, token);
  }
  async function openWorkspace(item: SavedWorkspace, credential: string, action: 'open' | 'resume' | 'created' = 'open') {
    const resume = action === 'resume';
    setBusy(true); setError(''); setProgress(null);
    try {
      const match = matchWorkspace(records, item);
      if (match?.archived) throw new Error('此工作区已归档，请先从已归档工作区恢复记录。');
      if (match && match.id !== item.id) {
        if (match.source !== 'service' && item.source !== 'service') {
          // Adding a URL already bound to an account must never overwrite
          // the saved identity or replace its grant with a typed token.
          if (match.source !== 'local' && item.authMode !== 'oauth' && await usesAccountLogin(match)) {
            selectWorkspace({ ...match, authMode: 'oauth' });
            return;
          }
          item = {
            ...match,
            authMode: item.authMode,
            provider: item.provider,
            username: item.username || match.username,
            authorName: item.authorName || match.authorName,
            authorEmail: item.authorEmail || match.authorEmail,
          };
        } else item = match;
      }
      let dispose: () => void;
      if (item.source === 'service') {
        const { connectRemoteWorkspace } = await import('./remote-runtime');
        dispose = await connectRemoteWorkspace(item.address, onDisconnect, item.id);
      } else {
        if (item.source !== 'local' && !item.authorName && !item.authorEmail) {
          item = { ...item, authorName: 'WonderShine Studio', authorEmail: 'studio@localhost' };
        }
        const { connectNativeWorkspace } = await import('./native-runtime');
        const selected = login.current;
        const grant = selected && selected.url === item.url && selected.provider === item.provider && selected.username === item.username && selected.grant.token === credential ? selected.grant : undefined;
        const downloadSubmodules = !resume && !match && item.source !== 'local' && item.authMode !== 'oauth' && includeSubmodules;
        dispose = await connectNativeWorkspace(item, credential, onDisconnect, progress => { if (mounted.current) setProgress(progress); },
          undefined, !resume, grant, downloadSubmodules);
      }
      if (!mounted.current) { dispose(); return; }
      try { if (!resume) persist([item, ...records.filter(record => record.id !== item.id)]); }
      catch (reason) { dispose(); throw reason; }
      setToken('');
      onConnected(dispose, action === 'created', item.source === 'local' ? item.localPath : undefined,
        item.source === 'service' ? undefined : item.url);
    } catch (reason) {
      if (mounted.current) {
        if (resume) selectWorkspace(item);
        setError(reason instanceof Error && reason.name === 'TimeoutError' ? t('连接超时，请重试。') : reason instanceof Error ? errorMessage(reason) : '无法打开工作区');
      }
    } finally {
      if (mounted.current) { setBusy(false); setResuming(false); }
    }
  }
  function connect(event: React.FormEvent) {
    event.preventDefault();
    if (connection === 'remote') {
      try {
        const origin = serviceAddress(address.trim());
        void openWorkspace({ id: service?.id || crypto.randomUUID(), source: 'service', address: origin, label: service?.label || origin }, '');
      } catch (reason) { setError((reason as Error).message); }
    } else if (accountRepository) {
      void openWorkspace({ ...profile }, login.current?.grant.token ?? '');
    } else {
      const url = profile.url.trim();
      void openWorkspace({
        ...profile,
        authMode: local ? undefined : 'manual',
        url,
        branch: profile.branch.trim(),
        label: profile.label.trim() || url.split('/').at(-1)?.replace(/\.git$/, '') || 'Blog',
      }, token);
    }
  }
  function addWorkspace() {
    setFocusAfterChoice('heading');
    switchConnection(folderAvailable ? 'choose' : 'clone', true);
  }

  function restoreWorkspace(item: SavedWorkspace) {
    try {
      persist(records.map(record => record.id === item.id ? { ...record, archived: false } : record));
      setError('');
    } catch (reason) {
      setError((reason as Error).message);
    }
  }

  function renderRecord(item: SavedWorkspace) {
    const location = item.source === 'service' ? item.address : item.source === 'local' ? item.localPath : item.url;
    const icon = item.source === 'service' ? 'globe' : item.source === 'local' ? 'folder' : 'link';
    return (
      <Glass className="workspace-record" data-workspace-id={item.id} key={item.id}>
        <Icon name={icon} />
        <div className="record-description">
          <strong>{item.label}</strong>
          <small>{location}</small>
        </div>
        {item.archived ? (
          <Action disabled={busy} onClick={() => restoreWorkspace(item)}>
            {t('恢复记录')}
          </Action>
        ) : (
          <Action
            tone={!showForm && item === activeRecords[0] ? 'primary' : 'secondary'}
            disabled={busy || (item.source === 'local' && !folderAvailable)}
            onClick={() => {
              setFocusAfterChoice('connect');
              selectWorkspace(item);
            }}
          >
            {t('选择工作区')}
          </Action>
        )}
        <details className="record-management">
          <ContentGroupSummary chevron>{t('管理记录')}</ContentGroupSummary>
          <div className="row">
            {!item.archived && (
              <>
                <Action tone="quiet" disabled={busy} onClick={() => renameWorkspace(item)}>
                  {t('重命名')}
                </Action>
                <Action tone="quiet" disabled={busy} onClick={() => archiveWorkspace(item)}>
                  {t('归档记录')}
                </Action>
              </>
            )}
            <Action tone="danger" disabled={busy} onClick={() => requestDeletion(item)}>
              {t('删除记录')}
            </Action>
          </div>
        </details>
      </Glass>
    );
  }

  const serviceSwitch = connection !== 'remote' && (
    <Action
      tone="quiet"
      className="connection-service"
      disabled={busy}
      onClick={() => {
        setFocusAfterChoice('heading');
        switchConnection('remote');
      }}
    >
      {t('连接自建创作中心')}
      <Icon name="arrow" size={16} />
    </Action>
  );
  useEffect(
    () =>
      listenForMobileBack(() => {
        if (busy || resuming) return true;
        if (!showForm || (connection !== 'remote' && !records.length && !accountRepository)) return false;
        returnToConnection();
        return true;
      }),
    [busy, resuming, connection, showForm, records.length, accountRepository],
  );
  if (resuming) {
    return (
      <main className="native-connect">
        <LoadingState label="正在打开工作区…" layout="launch" />
      </main>
    );
  }
  const connectionLabels = { choose: '连接方式', create: '新建博客', local: '本地文件夹', clone: '远程仓库', remote: '工作区' };
  const backLabel = connection === 'remote' && parentConnection.current.form
    ? connectionLabels[parentConnection.current.mode]
    : '工作区';
  const matchingProfiles = profiles.filter((item) => (local ? item.source === 'local' : item.source !== 'local'));

  return (
    <main className="native-connect">
      {prompt}
      <Glass asChild>
        <section className="connection-card">
          <div className="connection-brand">
            <BrandMark />
            <details className="connection-about">
              <ContentGroupSummary chevron>{t('奇光Studio')}</ContentGroupSummary>
              <Glass className="connection-settings">
                {updateControls}
                <DebugSettings inline />
              </Glass>
            </details>
            <LanguageSwitcher />
          </div>
          <header className="connection-titlebar">
            {showForm && (connection === 'remote' || records.length > 0 || accountRepository || (folderAvailable && !choosing)) && (
              <PageBackButton disabled={busy} onClick={returnToConnection} label={t(backLabel)} />
            )}
            <h1 ref={connectionHeading} tabIndex={-1}>
              {t('连接创作工作区')}
            </h1>
          </header>
          {showForm && choosing && (
            <WorkspaceChoices
              disabled={busy}
              canCreate={!initial.error}
              onChoose={choice => {
                setFocusAfterChoice('heading');
                switchConnection(choice, true);
              }}
            />
          )}
          {showForm && folderAvailable && !choosing && !accountRepository && (
            <Glass variant="liquid" className="connection-modes" role="group" aria-label={t('连接方式')}>
              <Action
                tone={connection === 'clone' ? 'secondary' : 'quiet'}
                disabled={busy}
                aria-pressed={connection === 'clone'}
                icon="git"
                onClick={() => switchConnection('clone')}
              >
                {t('远程仓库')}
              </Action>
              <Action
                tone={local ? 'secondary' : 'quiet'}
                disabled={busy}
                aria-pressed={local}
                icon="folder"
                onClick={() => switchConnection('local')}
              >
                {t('本地文件夹')}
              </Action>
              <Action
                className="new-site-mode"
                tone={connection === 'create' ? 'secondary' : 'quiet'}
                disabled={busy || !!initial.error}
                aria-pressed={connection === 'create'}
                icon="plus"
                onClick={() => switchConnection('create')}
              >
                {t('新建博客')}
              </Action>
            </Glass>
          )}
          {(error || initial.error) && <ErrorNotice source="NativeConnection" message={error || initial.error} />}
          {showForm && connection === 'create' && (
            <NewSiteForm
              directory={newDirectory}
              busy={busy}
              onChooseDirectory={chooseFolder}
              onCreate={createBlog}
            />
          )}
          {showForm && !choosing && connection !== 'create' && (
            <>
              {connection === 'clone' && (!accountRepository || error) && (
                <AccountLogin disabled={busy} onSelect={openAccountRepository} />
              )}
              <form onSubmit={connect}>
                <fieldset disabled={busy} className="connection-form-fields">
                  {connection === 'remote' ? (
                    <label className="field">
                      <span>{t('创作中心地址')}</span>
                      <input
                        type="url"
                        required
                        placeholder="https://studio.example.com"
                        value={address}
                        readOnly={!!service}
                        onChange={(event) => setAddress(event.target.value)}
                      />
                    </label>
                  ) : accountRepository ? (
                    <div className="connection-repository record-description">
                      <strong dir="auto">{profile.label}</strong>
                      <small dir="ltr">{profile.url}</small>
                    </div>
                  ) : (
                    <>
                      {matchingProfiles.length > 0 && (
                        <label className="field">
                          <span>{t('最近使用')}</span>
                          <select
                            value={existing ? profile.id : ''}
                            onChange={(event) => {
                              setProfile(matchingProfiles.find((item) => item.id === event.target.value) || blank());
                              setToken('');
                              setError('');
                              setIncludeSubmodules(false);
                            }}
                          >
                            <option value="">{t('添加仓库')}</option>
                            {matchingProfiles.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {local ? (
                        <div className="connection-folder">
                          <Action
                            className="folder-picker"
                            type="button"
                            disabled={!folderAvailable}
                            onClick={() => void chooseFolder()}
                          >
                            <Icon name="folder" size={28} />
                            <span>{profile.localPath ? profile.label : t('选择本地仓库')}</span>
                            <span className="folder-picker-action">
                              {profile.localPath ? t('更换文件夹') : t('浏览文件夹')}
                            </span>
                          </Action>
                          {profile.localPath && (
                            <div className="selected-repository">
                              <span className="repository-path">{profile.localPath}</span>
                              <span className="repository-branch">{profile.branch}</span>
                            </div>
                          )}
                          {!folderAvailable && (
                            <p className="muted small">{t('此设备请使用远程仓库，下载后可离线编辑。')}</p>
                          )}
                        </div>
                      ) : (
                        <div className="field connection-url">
                          <label htmlFor="repository-url">{t('仓库地址')}</label>
                          <input
                            id="repository-url"
                            aria-describedby={showNewAuthorHint ? 'repository-setup-hint' : undefined}
                            type="url"
                            required
                            readOnly={existing}
                            placeholder="https://github.com/owner/blog.git"
                            value={profile.url}
                            onChange={(event) => field('url', event.target.value)}
                            autoCapitalize="none"
                            spellCheck={false}
                          />
                          {showNewAuthorHint && (
                            <small className="muted" id="repository-setup-hint">
                              {t('还没有博客？先在桌面 App 或本地 Web 版建站并推送，再到这里下载。')}
                            </small>
                          )}
                        </div>
                      )}
                      {(!local || profile.localPath) && (
                        <details className="connection-options">
                          <ContentGroupSummary chevron>{t('连接与提交设置')}</ContentGroupSummary>
                          <div className="connection-option-fields">
                            {!local && !existing && (
                              <SwitchField
                                label={t('下载子模块')}
                                checked={includeSubmodules}
                                onChange={setIncludeSubmodules}
                              />
                            )}
                            <div className="connection-fields">
                              <label className="field">
                                <span>{t('工作区名称')}</span>
                                <input value={profile.label} onChange={(event) => field('label', event.target.value)} />
                              </label>
                              <label className="field">
                                <span>{t('分支')}</span>
                                <input
                                  required={existing || local}
                                  placeholder={t('自动识别默认分支')}
                                  readOnly={existing || local}
                                  value={profile.branch}
                                  onChange={(event) => field('branch', event.target.value)}
                                />
                              </label>
                            </div>
                            {!local && (
                              <label className="field">
                                <span>{t('Git 服务')}</span>
                                <select
                                  value={profile.provider}
                                  onChange={(event) => field('provider', event.target.value as HostingKind)}
                                >
                                  {hostingProviders.map((item) => (
                                    <option key={item.id} value={item.id}>
                                      {t(item.label)}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            )}
                            <div className="connection-fields">
                              <label className="field">
                                <span>{t('Git 用户名')}</span>
                                <input
                                  autoComplete="username"
                                  value={profile.username}
                                  onChange={(event) => field('username', event.target.value)}
                                />
                              </label>
                              <label className="field">
                                <span>{t('访问令牌')}</span>
                                <input
                                  type="password"
                                  autoComplete="off"
                                  placeholder={t('保存到系统凭据存储')}
                                  value={token}
                                  onChange={(event) => setToken(event.target.value)}
                                />
                              </label>
                            </div>
                            <div className="connection-fields">
                              <label className="field">
                                <span>{t('提交者名称')}</span>
                                <input
                                  value={profile.authorName}
                                  onChange={(event) => field('authorName', event.target.value)}
                                />
                              </label>
                              <label className="field">
                                <span>{t('提交者邮箱')}</span>
                                <input
                                  type="email"
                                  value={profile.authorEmail}
                                  onChange={(event) => field('authorEmail', event.target.value)}
                                />
                              </label>
                            </div>
                          </div>
                        </details>
                      )}
                    </>
                  )}
                  <Action
                    tone="primary"
                    ref={connectButton}
                    className="wide"
                    type="submit"
                    disabled={local && !profile.localPath}
                  >
                    {busy
                      ? t('正在打开工作区…')
                      : connection === 'remote'
                        ? t('连接并登录')
                        : local || existing
                          ? t('打开工作区')
                          : t('下载并开始创作')}
                  </Action>
                </fieldset>
                {busy && connection === 'clone' && !existing && (
                  <div className="connection-progress">
                    <div className="connection-progress-caption">
                      <span role="status">{t(progressLabel)}</span>
                      {progressValue !== undefined && <span>{progressValue}%</span>}
                    </div>
                    <progress aria-label={t(progressLabel)} max={100} value={progressValue} />
                  </div>
                )}
              </form>
            </>
          )}
          {showForm && !accountRepository && serviceSwitch && <div className="connection-footer">{serviceSwitch}</div>}
          {showForm && !accountRepository && <StudioResources />}
          {records.length > 0 && !(showForm && accountRepository) && (
            <section className="workspace-chooser" aria-label={t('工作区')}>
              {activeRecords.map(renderRecord)}
              {archivedRecords.length > 0 && (
                <details className="archived-workspaces">
                  <ContentGroupSummary chevron>{t('已归档工作区')}</ContentGroupSummary>
                  {archivedRecords.map(renderRecord)}
                </details>
              )}
              <div className="connection-footer">
                {!(showForm && choosing) && (
                  <Action icon="plus" disabled={busy} onClick={addWorkspace}>
                    {t('添加工作区')}
                  </Action>
                )}
                {!showForm && serviceSwitch}
              </div>
            </section>
          )}
        </section>
      </Glass>
    </main>
  );
}
