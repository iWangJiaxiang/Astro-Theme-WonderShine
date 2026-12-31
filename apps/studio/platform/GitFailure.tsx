import { useStudioPrompt } from '../src/components/design/Prompt';
import { Action } from '../src/components/design/Controls';
import { useRef, useState, type ReactNode } from 'react';
import { errorMessage, session } from '../src/api';
import { ErrorNotice } from '../src/components/ErrorNotice';
import Modal from '../src/components/Modal';
import { useTranslation, type Message } from '../src/i18n';
import AccountLogin, { providerClientId } from './AccountLogin';
import { isGitAuthFailure, nativeGitCredential } from './git-credential';

export function WorkspaceSettings({ disabled, onAuthorized, missingOnly }: {
  disabled?: boolean;
  onAuthorized?: () => void;
  missingOnly?: boolean;
}) {
  const t = useTranslation();
  const credential = nativeGitCredential.current;
  const input = useRef<HTMLInputElement>(null);
  const { prompt, showPrompt } = useStudioPrompt();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [hasInput, setHasInput] = useState(false);
  const [failure, setFailure] = useState<Message>('');
  const [notice, setNotice] = useState('');
  if (!credential || credential.id !== session.value?.identity.id) return null;
  if (missingOnly && credential.hasToken() && !open) return null;

  function authorized() {
    if (onAuthorized) {
      setOpen(false);
      onAuthorized();
    } else {
      setNotice('仓库授权已更新');
      setFailure('');
    }
  }
  async function updateToken(forget: boolean) {
    const token = forget ? '' : input.current?.value.trim();
    if (saving || !credential || nativeGitCredential.current !== credential) return;
    if (!forget && !token) return;
    setSaving(true);
    setFailure('');
    setNotice('');
    try {
      await credential.set(token ?? '');
      if (!input.current || nativeGitCredential.current !== credential) return;
      input.current.value = '';
      setHasInput(false);
      if (forget) setNotice('已移除仓库授权');
      else authorized();
    } catch (reason) {
      setFailure(errorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  return <>
    <Action type="button" disabled={disabled} className="secondary workspace-settings" aria-haspopup="dialog"
      onClick={() => {
        setFailure('');
        setNotice('');
        setHasInput(false);
        setOpen(true);
      }}>{t('工作区设置')}</Action>
    {prompt}
    {open && <Modal key={credential.id} className="publish-dialog workspace-credentials" label={t('工作区设置')}
      initialFocus="h2" preventCancel={saving} onCancel={() => setOpen(false)}>
      <h2 tabIndex={-1}>{t('工作区设置')}</h2>
      <p><strong>{t('仓库登录')}</strong></p>
      {credential.oauth && <AccountLogin disabled={saving} reauthorize={credential.oauth} onAuthorized={authorized} />}
      <label className="field">{t('访问令牌')}
        <input ref={input} type="password" autoComplete="off" disabled={saving} placeholder={t('保存到系统凭据存储')}
          onChange={event => {
            setHasInput(!!event.currentTarget.value.trim());
            setNotice('');
            setFailure('');
          }} />
      </label>
      {credential.hasToken() && <Action tone="quiet" type="button" disabled={saving}
        onClick={() => showPrompt({
          title: t('忘记仓库授权'),
          message: t('将移除本机保存的仓库授权。下次同步时可能需要重新登录。'),
          action: t('确认移除'),
          destructive: true,
          onConfirm: () => void updateToken(true),
        })}>{t('忘记仓库授权')}</Action>}
      {notice && <p role="status">{t(notice)}</p>}
      {failure && <ErrorNotice source="WorkspaceSettings" message={failure} />}
      <div className="publish-actions">
        <Action type="button" disabled={saving} onClick={() => setOpen(false)}>{t('关闭')}</Action>
        <Action tone="primary" className="primary" type="button" disabled={saving || !hasInput}
          onClick={() => void updateToken(false)}>{t('保存令牌')}</Action>
      </div>
    </Modal>}
  </>;
}

export function GitFailure({ message, source, disabled, onAuthorized, children }: {
  message: Message; source: string; disabled: boolean; onAuthorized: () => void; children?: ReactNode;
}) {
  const t = useTranslation();
  const credential = nativeGitCredential.current;
  if (!credential || credential.id !== session.value?.identity.id || !isGitAuthFailure(message)) {
    return <ErrorNotice source={source} message={message}>{children}</ErrorNotice>;
  }
  const expired = (typeof message === 'string' ? message : message.key) === '授权已过期，请重新登录';
  const oauth = credential.oauth;
  return <>
    {expired ? <p role="status" className="muted small">{t('仓库授权已过期')}</p> : <ErrorNotice source={source} message={message} />}
    {oauth && providerClientId(oauth.provider) && <AccountLogin disabled={disabled} reauthorize={oauth} onAuthorized={onAuthorized} />}
    <WorkspaceSettings disabled={disabled} onAuthorized={onAuthorized} />
  </>;
}
