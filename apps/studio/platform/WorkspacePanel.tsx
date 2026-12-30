import { Dialog } from '../src/components/glass/dialog';
import { Action } from '../src/components/design/Controls';
import {useTranslation} from '../src/i18n';
import {useApiState} from '../src/api';
import { Toast } from "../src/components/Toast";
import { DocumentComparison, PendingCommitFiles, WorkspaceFiles } from "../src/components/WorkspaceFiles";
import { ContentGroupSummary } from "../src/components/ContentGroup";
import { containModalFocus } from '../src/modal-layer';
import { ErrorNotice } from "../src/components/ErrorNotice";
import LoadingState from '../src/components/LoadingState';
import { useEffect, useRef, useState } from 'react';
import { workspaceCommitNotice } from './workspace-notice';
import type { DocumentChange, MergeChoices, MergeFile, WorkspaceStatus } from '../shared/workspace';
import { GitFailure } from './GitFailure';
import { isGitAuthFailure, nativeGitCredential } from './git-credential';
import { api, errorMessage, session } from '../src/api';
import { t, type Message } from '../src/i18n';
import { NavigationRefresh } from "../src/navigation-refresh";
import { notifyWorkspaceChanged, remoteChecked, subscribeWorkspaceChanged } from '../src/workspace-events';

type Operation = 'commit' | 'sync' | 'publish' | 'discard' | 'uncommit' | 'merge';

interface WorkspacePanelProps {
  publishPath?: string;
  publishWorkspace?: boolean;
  beforeThread?: boolean;
  onClose?: (pushed: boolean) => void;
  onEditDocument?: (path: string) => void;
  connectionError?: Message;
}

export function WorkspacePanel({
  publishPath, publishWorkspace = false, beforeThread = false, onClose, onEditDocument, connectionError,
}: WorkspacePanelProps = {}) {
  useTranslation();
  useApiState();
  const publishing = publishWorkspace || !!publishPath;
  const [status, setStatus] = useState<WorkspaceStatus | null>(null);
  const [message, setMessage] = useState('docs(content): update content');
  const [stage, setStage] = useState('正在检查工作区…');
  const busy = !!stage;
  const [error, setError] = useState<Message>('');
  const [notice, setNotice] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const reviewTrigger = useRef<HTMLElement | null>(null);
  const syncButton = useRef<HTMLButtonElement>(null);
  const retryStatus = useRef<HTMLButtonElement>(null);
  const resolveConflict = useRef<HTMLButtonElement>(null);
  const firstMergedDocument = useRef<HTMLButtonElement>(null);
  const followUp = useRef<'resolve' | 'edit' | null>(null);
  const commitMessage = useRef<HTMLInputElement>(null);
  const workspaceHeading = useRef<HTMLHeadingElement>(null);
  const tokenInput = useRef<HTMLInputElement>(null);
  const [authFailed, setAuthFailed] = useState(false);
  const retryOperation = useRef<'publish' | 'sync'>('sync');
  const [choices, setChoices] = useState<MergeChoices>({});
  const [mergedDocuments, setMergedDocuments] = useState<{
    file: MergeFile;
    kept: 'local' | 'remote';
    change?: DocumentChange;
    head: string | null;
  }[]>([]);
  const [pushed, setPushed] = useState(false);
  const requestSequence = useRef(0);
  const operationInProgress = useRef(false);
  const missingStatus = useRef(false);
  useEffect(() => {
    if (publishing) {
      const node = dialog.current!;
      node.showModal();
      const releaseFocus = containModalFocus(node);
      node.querySelector<HTMLElement>('#publish-heading')?.focus();
      void review('publish');
      return () => { requestSequence.current++; releaseFocus(); node.close(); };
    }
    let active = true;
    async function readStatus() {
      if (operationInProgress.current || dialog.current?.open) return;
      const sequence = ++requestSequence.current;
      try {
        const value = await api<WorkspaceStatus>('/workspace');
        if (!active || sequence !== requestSequence.current) return;
        setStatus(value);
        if (missingStatus.current) {
          missingStatus.current = false;
          setError('');
        }
      } catch (reason) {
        if (!active || sequence !== requestSequence.current) return;
        missingStatus.current = true;
        setStatus(null);
        setError(errorMessage(reason));
      } finally {
        if (active && sequence === requestSequence.current) setStage('');
      }
    }
    void readStatus();
    const stopFetch = remoteChecked.subscribe(readStatus);
    const stopSync = subscribeWorkspaceChanged(readStatus);
    return () => {
      active = false;
      stopFetch();
      stopSync();
    };
  }, [publishPath, publishing]);
  const [pending, setPending] = useState<Operation | null>(null);
  useEffect(() => {
    if (publishing || pending || busy || !reviewTrigger.current) return;
    if (document.activeElement === document.body) {
      const target = retryStatus.current ?? reviewTrigger.current;
      if (target.isConnected && !target.matches(':disabled')) target.focus();
      else workspaceHeading.current?.focus();
    }
    reviewTrigger.current = null;
  }, [pending, busy, publishing]);
  useEffect(() => {
    if (publishing || !pending) return;
    const node = dialog.current!;
    node.showModal();
    const releaseFocus = containModalFocus(node);
    node.querySelector('h2')?.focus();
    return () => {
      releaseFocus();
      node.close();
      // Completing the operation can remove or disable the control that
      // opened the dialog. Keep keyboard users on the next available action.
      const next = pending === 'uncommit' ? commitMessage.current : syncButton.current;
      const followUpButton = followUp.current === 'edit' ? firstMergedDocument.current
        : followUp.current === 'resolve' ? resolveConflict.current : null;
      followUp.current = null;
      const target = [retryStatus.current, followUpButton, reviewTrigger.current, next, workspaceHeading.current].find(element =>
        element?.isConnected && element !== document.body && !element.matches(':disabled') && element.getClientRects().length,
      );
      target?.focus();
    };
  }, [pending, publishing]);
  async function review(kind: Operation) {
    operationInProgress.current = true;
    if (!publishing && document.activeElement instanceof HTMLElement) reviewTrigger.current = document.activeElement;
    const sequence = ++requestSequence.current;
    setStage('正在检查工作区…'); setError(''); setNotice('');
    try {
      const endpoint = kind === 'discard' || kind === 'uncommit' || kind === 'merge' ? '/workspace/' + kind + '/review' : '/workspace/review';
      const reviewed = await api<WorkspaceStatus>(endpoint, 'POST');
      if (sequence !== requestSequence.current) return;
      if (!reviewed.confirmation) throw new Error('工作区已变化，请刷新并重新确认提交范围');
      setStatus(reviewed);
      if (kind === 'merge') {
        setChoices({});
        if (reviewed.mergeFiles?.length) setPending('merge');
        else setNotice('没有需要手动处理的文件，可以同步 Git。');
      } else if (kind === 'discard' && !reviewed.discardPaths?.length) {
        setPending(null); setNotice('工作区没有未提交的修改');
      } else if (kind !== 'publish') setPending(kind);
      else if (!reviewed.dirty) setPending('sync');
      else setPending('publish');
    } catch (reason) {
      if (sequence !== requestSequence.current) return;
      const failure = errorMessage(reason);
      if (typeof failure === 'object' && failure.diagnostic?.status === 408) {
        missingStatus.current = true;
        setStatus(null);
      }
      setError(failure);
      setPending(null);
    } finally {
      if (sequence === requestSequence.current) {
        operationInProgress.current = false;
        setStage('');
      }
    }
  }
  async function action(kind: 'refresh' | Operation) {
    if (busy) return;
    if (kind === 'refresh' && document.activeElement instanceof HTMLButtonElement) {
      reviewTrigger.current = document.activeElement;
    }
    operationInProgress.current = true;
    requestSequence.current++;
    const stages = {
      uncommit: '正在清空待推送记录…',
      merge: '正在合并冲突文件…',
      discard: '正在还原工作区…',
      publish: publishing ? '正在发布…' : '正在同步仓库…',
      sync: '正在同步仓库…',
      refresh: '正在检查工作区…',
      commit: '正在保存版本…',
    };
    setStage(stages[kind]);
    setError('');
    setNotice('');
    let syncing = false;
    let current = status;
    try {
      if (kind === 'refresh') {
        let checkedRemote = false;
        if (status?.canSync !== false) {
          try {
            await api('/workspace/check', 'POST');
            checkedRemote = true;
          } catch (reason) {
            // Keep local commit and recovery actions available offline.
            setError(errorMessage(reason));
          }
        }
        current = await api<WorkspaceStatus>('/workspace');
        if (checkedRemote) setNotice('已更新远端状态，没有提交或推送。');
      }
      else {
        if (!current?.confirmation) throw new Error('工作区已变化，请刷新并重新确认提交范围');
        if (kind === 'merge') {
          const comparisons = current.documentChanges;
          const documents = (current.mergeFiles ?? []).filter(file =>
            file.path.startsWith('content/') && file.path.endsWith('.md') && file[choices[file.path]],
          );
          current = await api<WorkspaceStatus>('/workspace/merge', 'POST', { confirmation: current.confirmation, choices });
          const head = current.head;
          setMergedDocuments(documents.map(file => ({
            file,
            kept: choices[file.path],
            change: comparisons?.find(change => change.path === file.path),
            head,
          })));
          if (documents.length) followUp.current = 'edit';
          setNotice(documents.length ? '冲突已合并到本地。请核对文稿后再同步。' : '冲突已合并到本地。请点「同步 Git」推送。');
        }
        if (kind === 'discard') {
          current = await api<WorkspaceStatus>('/workspace/discard', 'POST', { confirmation: current.confirmation });
          setNotice('已还原工作区');
        }
        if (kind === 'uncommit') {
          current = await api<WorkspaceStatus>('/workspace/uncommit', 'POST', { confirmation: current.confirmation });
          setNotice('待推送记录已清空，文件内容已保留。');
        }
        if (kind === 'commit') {
          current = await api<WorkspaceStatus>('/workspace/commit', 'POST', { message, confirmation: current.confirmation });
        }
        if (kind === 'sync' || kind === 'publish') {
          const credential = nativeGitCredential.current;
          if (credential && credential.id === session.value?.identity.id && tokenInput.current?.value) {
            await credential.set(tokenInput.current.value.trim());
            tokenInput.current.value = '';
          }
          syncing = true;
          if (kind === 'publish') {
            await api('/workspace/publish', 'POST', { message, confirmation: current.confirmation });
            current = null;
            if (!publishing) {
              try { current = await api<WorkspaceStatus>('/workspace'); }
              catch (reason) { setError(errorMessage(reason)); }
            }
          } else current = await api<WorkspaceStatus>('/workspace/sync', 'POST', { confirmation: current.confirmation });
          setAuthFailed(false);
          setPushed(true);
          setMergedDocuments([]);
        }
      }
      missingStatus.current = false;
      setStatus(current);
      // A failed sync can also leave the dashboard in a disconnected state.
      // Re-read it after a manual status refresh without replaying any writes.
      if (kind === 'refresh') void notifyWorkspaceChanged(current);
      if (kind === 'commit') setNotice('已提交到工作区，尚未推送到远端。');
      if (kind === 'sync' || kind === 'publish') setNotice('已与 Git 远端同步；网站上线状态请以部署平台为准。');
    } catch (reason) {
      const failure = errorMessage(reason);
      if (typeof failure === 'object' && failure.key.startsWith('文件存在合并冲突')) {
        followUp.current = 'resolve';
        setNotice('');
      } else if (kind === 'publish') setNotice('内容已保存在工作区。请核对远端状态后再重试。');
      else if (syncing) setNotice(workspaceCommitNotice('unconfirmed'));
      setError(failure);
      if (syncing) {
        retryOperation.current = kind === 'publish' ? 'publish' : 'sync';
        setAuthFailed(isGitAuthFailure(failure));
      }
      current = kind === 'refresh' ? null : await api<WorkspaceStatus>('/workspace').catch(() => null);
      missingStatus.current = !current;
      setStatus(current);
    }
    finally {
      if (syncing || kind === 'uncommit' || kind === 'discard' || kind === 'merge') {
        void notifyWorkspaceChanged(current);
      }
      operationInProgress.current = false;
      setStage(''); setPending(null);
    }
  }
  const manualMerge = status?.diverged && !status.canMerge;
  const mergeNotice = '同步时会合并远端更新。如有冲突，双方提交都会保留。';
  const credential = nativeGitCredential.current?.id === session.value?.identity.id ? nativeGitCredential.current : undefined;
  const failureMessage = error || connectionError;
  const failure = failureMessage && <GitFailure source={error ? 'WorkspacePanel' : 'App'} message={failureMessage} disabled={busy}
    onToken={() => void review(publishing ? 'publish' : retryOperation.current)}
    onAuthorized={() => { setAuthFailed(false); void review(publishing ? 'publish' : retryOperation.current); }} />;
  const credentialField = credential && (pending === 'sync' || pending === 'publish') &&
    <details className="publish-credential" open={authFailed || !credential.hasToken()}>
      <ContentGroupSummary>{t('仓库登录')}</ContentGroupSummary>
      {credential.hasToken() && <Action tone="quiet" type="button" className="text-button" disabled={busy} onClick={async () => {
        setStage('处理中…');
        try { await credential.set(''); setNotice('已移除仓库授权'); setAuthFailed(true); }
        catch (reason) { setError(errorMessage(reason)); }
        finally { setStage(''); }
      }}>{t('忘记仓库授权')}</Action>}
      <label className="field">{t('访问令牌')}<input ref={tokenInput} type="password" disabled={busy} autoComplete="off" placeholder={t('保存到系统凭据存储')} /></label>
    </details>;
  const latestCommit = status?.ahead && status.head ? (
    <p className="muted small">
      {t('最新待推送提交')} <code>{status.head.slice(0, 10)}</code> {status.latestCommit}
    </p>
  ) : null;
  const blocked = status?.canSync === false ? 'App 同步需要 HTTPS 远端；本地保存和提交仍可使用'
    : publishing && pending === 'sync' && status?.ahead === 0 ? '没有待发布的更改'
    : manualMerge ? '双方都有新提交。请先在 Git 工具中合并，本地内容会保留。'
    : status && status.changes !== status.managedChanges?.length ? '存在托管范围以外的修改，请先在 Git 工具中处理再同步。'
    : (pending === 'sync' && status?.dirty) || (pending === 'publish' && !status?.canPublish) ? '工作区已变化，请刷新并重新确认提交范围' : '';
  const operationNotice = notice && <Toast key={notice} severity={error ? "info" : "success"}>{t(notice)}</Toast>;
  const progress = busy && <LoadingState layout="operation" label={stage} />;
  if (publishing) {
    return <Dialog ref={dialog} className="publish-dialog" aria-labelledby="publish-heading"
      onCancel={event => { if (event.target === event.currentTarget) { event.preventDefault(); if (!busy) onClose?.(pushed); } }}>
      <h2 id="publish-heading" tabIndex={-1}>{t(publishWorkspace ? (pushed ? '更改已发送到仓库' : '发布更改') : (pushed ? '动态已发送到仓库' : '发布动态'))}</h2>
      {status && pending && !pushed && <>
        {pending === 'publish' ? <p>{t('将 {count} 个文件发布到 {branch}。', { count: status.changes, branch: status.branch })}
          {status.ahead > 0 && ' ' + t('同时发送此前保存的 {count} 个版本。', { count: status.ahead })}</p> : <p>{t('将 {count} 个已保存版本发送到 {branch}。', { count: status.ahead, branch: status.branch })}</p>}
        {latestCommit}
        <PendingCommitFiles review={status} />
        {beforeThread && <p>{t('先同步工作区，再确认发布动态。新选照片仍保留在本机。')}</p>}
        {publishWorkspace && <p className="muted small">{t('会发送工作区中全部已保存的更改，不能单选文件。草稿会保留草稿状态。')}</p>}
        <p>{t('请确认仓库可见性。推送会发送历史提交、草稿和图片，公开仓库的读者也能查看。')}</p>
        {status.diverged && status.canMerge && <p>{t(mergeNotice)}</p>}
        {!!status.managedChanges?.length && <details open={status.managedChanges.some(path => path !== publishPath)}>
          <ContentGroupSummary>{t('查看文件')}</ContentGroupSummary>
          <WorkspaceFiles paths={status.managedChanges} changes={status.documentChanges} />
        </details>}
      </>}
      {notice && (pushed || pending !== 'sync') && <Toast key={notice} severity={error ? "info" : "success"}>{t(pushed ? '网站部署后即可查看。' : notice)}</Toast>}
      {failure}
      {blocked && !pushed && <ErrorNotice source="WorkspacePanel" message={blocked} />}
      {credentialField}
      {progress}
      <div className="publish-actions">
        {!pushed && <Action className="secondary" disabled={busy} onClick={() => onClose?.(false)}>{t('稍后')}</Action>}
        {pushed ? <Action tone="primary" className="primary" onClick={() => onClose?.(true)}>{t('完成')}</Action>
          : <Action tone="primary" className="primary" disabled={busy} onClick={() => pending && !blocked ? void action(pending) : void review('publish')}>
            {t(busy ? '处理中…' : blocked ? '刷新状态' : !pending ? '重试' : '确认发布')}</Action>}
      </div>
    </Dialog>;
  }
  return <section className="settings-page workspace-panel">
    <div className="page-heading">
      <div><h1 ref={workspaceHeading} tabIndex={-1}>{t('工作区同步')}</h1></div>
      <NavigationRefresh label="刷新状态" busy={busy} blocked={!!pending || !status} onRefresh={() => action('refresh')} />
    </div>
    {status && failure}
    {status && !pending && operationNotice}
    {!pending && busy && (status ? progress : <LoadingState label={stage} layout="workspace" />)}
    {!busy && !status && (
      <div className="card workspace-sync-card">
        {failure}
        {notice && <p role="status">{t(notice)}</p>}
        <p>{t('暂时无法确认工作区状态。恢复连接后请重新检查，检查不会提交或推送。')}</p>
        <Action ref={retryStatus} tone="primary" onClick={() => void action('refresh')}>{t('刷新状态')}</Action>
      </div>
    )}
    {status && <div className="card workspace-sync-card"><h2>{status.branch}</h2>
      <dl className="workspace-status-grid"><div><dt>{t('本地修改')}</dt><dd>{status.changes}</dd></div><div><dt>{t('待推送提交')}</dt><dd>{status.ahead}</dd></div><div><dt>{t('远端新提交（上次获取）')}</dt><dd>{status.behind}</dd></div></dl>
        {status.canSync !== false && (
          <Action className="secondary" disabled={busy || !!pending} onClick={() => void action('refresh')}>
            {t('仅检查远端')}
          </Action>
        )}
        {status.diverged && status.canMerge && <p>{t(mergeNotice)}</p>}
        {status.ahead > 0 && onEditDocument && mergedDocuments[0]?.head === status.head && (
          <div className="workspace-file-list">
            {status.diverged && <p className="notice">
              {t('远端已有新提交。下方是上次合并时的两份内容，不含之后的修改。')}
            </p>}
            <p>{t('刚才保留的是整份文件。如需两边的文字，请打开文稿，补回另一版本的段落并保存，再同步。')}</p>
            <ul className="workspace-files" role="list">
              {mergedDocuments.map(({ file, change, kept }, index) => (
                <li key={file.path}>
                  <strong dir="ltr">{file.path}</strong>
                  <small>{t(kept === 'local' ? '合并时保留了本地版本' : '合并时保留了远端版本')}</small>
                  {change && <DocumentComparison change={change} file={file} merged />}
                  <Action ref={index === 0 ? firstMergedDocument : undefined}
                    aria-label={t('打开文稿 {path}', { path: file.path })} disabled={busy || !!pending}
                    onClick={() => onEditDocument(file.path)}>{t('打开文稿')}</Action>
                </li>
              ))}
            </ul>
          </div>
        )}
        {status.canResolveMerge && status.diverged && !status.dirty &&
          <Action ref={resolveConflict} type="button" className="secondary" disabled={busy || !!pending} onClick={() => void review('merge')}>{t('处理合并冲突')}</Action>}
        {manualMerge && <ErrorNotice source="WorkspacePanel" message="双方都有新提交。请先在 Git 工具中合并，本地内容会保留。" />}
        <label className="field">
          <span>{t('提交说明')}</span>
          <input ref={commitMessage} disabled={busy || !!pending} value={message} maxLength={500} onChange={event => setMessage(event.target.value)} />
        </label>
        {status.canSync === false && <p className="muted small">{t('App 同步需要 HTTPS 远端；本地保存和提交仍可使用')}</p>}
        {!!status.managedChanges?.length && <details className="workspace-file-list">
          <ContentGroupSummary>{t('托管文件（{count}）', { count: status.managedChanges.length })}</ContentGroupSummary>
          <WorkspaceFiles paths={status.managedChanges} />
        </details>}
        {status.managedChanges?.length === 0 && <p className="muted small">{t('没有待提交的托管文件。')}</p>}
        {status.changes !== status.managedChanges?.length && <ErrorNotice source="WorkspacePanel" message="存在托管范围以外的修改，请先在 Git 工具中处理再同步。" />}
        {status.dirty && !blocked && !!status.managedChanges?.length && (
          <p className="muted small">
            {status.managedChanges.length === 1
              ? t('「本地提交」会保存这份文件的修改。「保存并同步」还会推送当前分支的所有待推送提交。')
              : t('「本地提交」包含全部 {count} 个托管文件的修改，不能单选。「保存并同步」还会推送当前分支的所有待推送提交。', { count: status.managedChanges.length })}
          </p>
        )}
        <div className="row workspace-sync-actions">
          <Action tone={status.dirty ? "primary" : "secondary"} className={status.dirty ? "primary" : "secondary"}
            disabled={busy || !!pending || !status.managedChanges?.length || !message.trim()} onClick={() => void review('commit')}>
            {t('本地提交')}
          </Action>
          <Action ref={syncButton} tone={status.dirty ? "secondary" : "primary"} className={status.dirty ? "secondary" : "primary"}
            disabled={busy || !!pending || status.dirty || manualMerge || status.canSync === false} onClick={() => void review('sync')}>
            {t('同步 Git')}
          </Action>
          <Action className="secondary"
            disabled={busy || !!pending || !status.managedChanges?.length || status.changes !== status.managedChanges.length || !message.trim() || manualMerge || status.canSync === false}
            onClick={() => void review('publish')}>
            {t('保存并同步')}
          </Action>
        </div>
        <p className="muted small">{t('工作区可能包含其他文章、草稿和另存过分支的文件。同步只推送当前分支的提交。网站上线时间取决于部署平台。')}</p>
        <div className="row">
        {status.canUncommit && <Action type="button" className="secondary danger workspace-discard" disabled={busy || !!pending || !status.ahead || !status.remoteHead} onClick={() => void review('uncommit')}>{t('清空待推送记录')}</Action>}
        {status.canDiscard && <Action type="button" className="secondary danger workspace-discard" disabled={busy || !!pending} onClick={() => void review('discard')}>{t('还原工作区')}</Action>}
        </div>
        {pending && <Dialog ref={dialog} className="publish-dialog workspace-confirm" aria-labelledby="workspace-confirm-heading"
          onCancel={event => { if (event.target === event.currentTarget) { event.preventDefault(); if (!busy) setPending(null); } }}>
          <h2 id="workspace-confirm-heading" tabIndex={-1}>{t(pending === 'uncommit' ? '清空待推送记录' : pending === 'merge' ? '处理合并冲突' : pending === 'discard' ? '还原工作区' : pending === 'commit' ? '本地提交' : pending === 'sync' ? '同步 Git' : '保存并同步')}</h2>
          <p><strong>{status.branch}</strong></p>
          {pending === 'commit' && <p>{t('将创建一个本地提交，暂不推送。')}</p>}
          {pending === 'publish' && <p>{status.ahead
            ? t('将新建一个提交并推送，此前还有 {count} 个提交待推送。', { count: status.ahead })
            : t('将新建一个提交并推送。')}</p>}
          {pending === 'sync' && <p>{status.ahead
            ? t('将 {count} 个已保存版本发送到 {branch}。', { count: status.ahead, branch: status.branch })
            : t('将检查并接收远端更新。当前没有待推送的提交。')}</p>}
          {(pending === 'sync' || pending === 'publish' || pending === 'uncommit') && latestCommit}
          {(pending === 'sync' || pending === 'publish' || pending === 'uncommit') && <PendingCommitFiles review={status} />}
          {(pending === 'commit' || pending === 'publish') && <p>{t('提交说明')} {message}</p>}
          {(pending === 'commit' || pending === 'publish') && <p>{t('下列文件都会提交到 {branch}，包括另存到本地分支后仍在工作区的修改。', { branch: status.branch })}</p>}
          {pending === 'merge' && <>
            <p>{t('逐个选择要保留的整份文件。双方提交都会保留在历史中。本次只在本地合并，随后需点「同步 Git」推送。')}</p>
            <p>{t('要保留两边的文字，请先复制另一版本需要的段落。合并后打开文稿，补入段落并本地保存，再回到工作区选择「保存并同步」。')}</p>
            <WorkspaceFiles changes={status.documentChanges}
              merge={{ files: status.mergeFiles ?? [], choices, onChange: setChoices, disabled: busy }} />
          </>}
          {pending === 'uncommit' && <p>{t('将清空此分支的 {count} 条待推送记录。文件内容会保留为本地修改，远程仓库不会改变。', { count: status.ahead })}</p>}
          {pending === 'discard' && <p>{t('以下修改将被撤销，新增文件将被移除。已提交的版本会保留。')}</p>}
          {(pending === 'discard' || (pending !== 'uncommit' && !!status.managedChanges?.length)) && <details open>
            <ContentGroupSummary>{t('查看文件')}</ContentGroupSummary>
            <WorkspaceFiles paths={pending === 'discard' ? status.discardPaths : status.managedChanges}
              discard={pending === 'discard'}
              changes={pending === 'commit' || pending === 'publish' || pending === 'discard' ? status.documentChanges : undefined} />
          </details>}
          {(pending === 'publish' || pending === 'sync') && status.diverged && status.canMerge && <p>{t(mergeNotice)}</p>}
          {(pending === 'publish' || (pending === 'sync' && status.ahead > 0)) && <p>{t('请确认仓库可见性。推送会发送历史提交、草稿和图片，公开仓库的读者也能查看。')}</p>}
          {pending !== 'discard' && pending !== 'uncommit' && pending !== 'merge' && <p>{t('请核对以上文件范围与待推送提交。未保存的编辑不会包含在内；失败时本地文件和提交会保留。')}</p>}
          {(pending === 'sync' || pending === 'publish') && blocked && <ErrorNotice source="WorkspacePanel" message={blocked} />}
          {operationNotice}
          {credentialField}
          {progress}
          <div className="publish-actions"><Action tone={pending === "discard" || pending === "uncommit" ? "danger" : "primary"} className={pending === 'discard' || pending === 'uncommit' ? "primary destructive" : "primary"} disabled={busy || (pending === 'merge' && Object.keys(choices).length !== status.mergeFiles?.length) || (!!blocked && (pending === 'sync' || pending === 'publish'))} onClick={() => void action(pending)}>{busy ? t('处理中…') : t(pending === 'merge' ? '提交本地合并' : '确认执行')}</Action>
          <Action className="secondary" disabled={busy} onClick={() => setPending(null)}>{t('取消')}</Action></div>
        </Dialog>}
    </div>}
  </section>;
}
