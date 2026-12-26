import { Dialog } from '../src/components/glass/dialog';
import { Action } from '../src/components/design/Controls';
import {useTranslation} from '../src/i18n';
import {useApiState} from '../src/api';
import { Toast } from "../src/components/Toast";
import { WorkspaceFiles } from "../src/components/WorkspaceFiles";
import { ContentGroupSummary } from "../src/components/ContentGroup";
import { containModalFocus } from '../src/modal-layer';
import { ErrorNotice } from "../src/components/ErrorNotice";
import LoadingState from '../src/components/LoadingState';
import { useEffect, useRef, useState } from 'react';
import { workspaceCommitNotice } from './workspace-notice';
import type { MergeChoices, WorkspaceStatus } from '../shared/workspace';
import { GitFailure } from './GitFailure';
import { isGitAuthFailure, nativeGitCredential } from './git-credential';
import { api, errorMessage, session } from '../src/api';
import { t, type Message } from '../src/i18n';
import { NavigationRefresh } from "../src/navigation-refresh";
import { notifyWorkspaceChanged } from '../src/workspace-events';

type Operation = 'commit' | 'sync' | 'publish' | 'discard' | 'uncommit' | 'merge';

export function WorkspacePanel({ publishPath, publishWorkspace = false, beforeThread = false, onClose }: { publishPath?: string; publishWorkspace?: boolean; beforeThread?: boolean; onClose?: (pushed: boolean) => void } = {}) {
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
  const tokenInput = useRef<HTMLInputElement>(null);
  const [authFailed, setAuthFailed] = useState(false);
  const retryOperation = useRef<'publish' | 'sync'>('sync');
  const [choices, setChoices] = useState<MergeChoices>({});
  const [pushed, setPushed] = useState(false);
  const requestSequence = useRef(0);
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
    const sequence = ++requestSequence.current;
    api<WorkspaceStatus>('/workspace').then(value => {
      if (active && sequence === requestSequence.current) setStatus(value);
    }).catch(reason => { if (active && sequence === requestSequence.current) setError(errorMessage(reason)); })
      .finally(() => { if (active && sequence === requestSequence.current) setStage(''); });
    return () => { active = false; };
  }, [publishPath, publishing]);
  const [pending, setPending] = useState<Operation | null>(null);
  useEffect(() => {
    if (publishing || !pending) return;
    const node = dialog.current!;
    node.showModal();
    const releaseFocus = containModalFocus(node);
    node.querySelector('h2')?.focus();
    return () => {
      releaseFocus();
      node.close();
      reviewTrigger.current?.focus();
    };
  }, [pending, publishing]);
  async function review(kind: Operation) {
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
    } catch (reason) { if (sequence === requestSequence.current) { setError(errorMessage(reason)); setPending(null); } }
    finally { if (sequence === requestSequence.current) setStage(''); }
  }
  async function action(kind: 'refresh' | Operation) {
    if (busy) return;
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
    try {
      let current = status;
      if (kind === 'refresh') current = await api<WorkspaceStatus>('/workspace');
      else {
        if (!current?.confirmation) throw new Error('工作区已变化，请刷新并重新确认提交范围');
        if (kind === 'merge') {
          current = await api<WorkspaceStatus>('/workspace/merge', 'POST', { confirmation: current.confirmation, choices });
          setNotice('冲突已合并到本地，等待同步。');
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
        }
      }
      setStatus(current);
      if (kind === 'commit') setNotice('已提交到工作区，尚未推送到远端。');
      if (kind === 'sync' || kind === 'publish') setNotice('已与 Git 远端同步；网站上线状态请以部署平台为准。');
    } catch (reason) {
      const failure = errorMessage(reason);
      if (typeof failure === 'object' && failure.key === '文件存在合并冲突，请在工作区同步中处理') setNotice('');
      else if (kind === 'publish') setNotice('内容已保存在工作区。请核对远端状态后再重试。');
      else if (syncing) setNotice(workspaceCommitNotice('unconfirmed'));
      setError(failure);
      if (syncing) {
        retryOperation.current = kind === 'publish' ? 'publish' : 'sync';
        setAuthFailed(isGitAuthFailure(failure));
      }
      if (kind !== 'refresh') {
        try { setStatus(await api<WorkspaceStatus>('/workspace')); }
        catch { setStatus(null); }
      } else setStatus(null);
    }
    finally {
      if (syncing || kind === 'uncommit' || kind === 'discard' || kind === 'merge') notifyWorkspaceChanged();
      setStage(''); setPending(null);
    }
  }
  const manualMerge = status?.diverged && !status.canMerge;
  const mergeNotice = '同步时会合并远端更新。如有冲突，双方提交都会保留。';
  const credential = nativeGitCredential.current?.id === session.value?.identity.id ? nativeGitCredential.current : undefined;
  const failure = error && <GitFailure source="WorkspacePanel" message={error} disabled={busy}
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
        {beforeThread && <p>{t('先同步工作区，再确认发布动态。新选照片仍保留在本机。')}</p>}
        {publishWorkspace && <p className="muted small">{t('只发布已保存的更改。草稿会保留草稿状态。')}</p>}
        <p>{t('请确认仓库可见性。推送会发送历史提交、草稿和图片，公开仓库的读者也能查看。')}</p>
        {status.diverged && status.canMerge && <p>{t(mergeNotice)}</p>}
        {!!status.managedChanges?.length && <details open={status.managedChanges.some(path => path !== publishPath)}>
          <ContentGroupSummary>{t('查看文件')}</ContentGroupSummary>
          <WorkspaceFiles paths={status.managedChanges} />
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
    <div className="page-heading"><div><h1>{t('工作区同步')}</h1></div><NavigationRefresh label="刷新状态" busy={busy} blocked={!!pending} onRefresh={() => void action('refresh')} /></div>
    {failure}
    {!pending && operationNotice}
    {!pending && busy && (status ? progress : <LoadingState label={stage} layout="workspace" />)}
    {status && <div className="card workspace-sync-card"><h2>{status.branch}</h2>
      <dl className="workspace-status-grid"><div><dt>{t('本地修改')}</dt><dd>{status.changes}</dd></div><div><dt>{t('待推送提交')}</dt><dd>{status.ahead}</dd></div><div><dt>{t('远端新提交（上次获取）')}</dt><dd>{status.behind}</dd></div></dl>
        {status.diverged && status.canMerge && <p>{t(mergeNotice)}</p>}
        {status.canResolveMerge && status.diverged && !status.dirty &&
          <Action type="button" className="secondary" disabled={busy || !!pending} onClick={() => void review('merge')}>{t('处理合并冲突')}</Action>}
        {manualMerge && <ErrorNotice source="WorkspacePanel" message="双方都有新提交。请先在 Git 工具中合并，本地内容会保留。" />}
        <label className="field"><span>{t('提交说明')}</span><input disabled={busy || !!pending} value={message} maxLength={500} onChange={event => setMessage(event.target.value)} /></label>
        {status.canSync === false && <p className="muted small">{t('App 同步需要 HTTPS 远端；本地保存和提交仍可使用')}</p>}
        {!!status.managedChanges?.length && <details className="workspace-file-list">
          <ContentGroupSummary>{t('托管文件（{count}）', { count: status.managedChanges.length })}</ContentGroupSummary>
          <WorkspaceFiles paths={status.managedChanges} />
        </details>}
        {status.managedChanges?.length === 0 && <p className="muted small">{t('没有待提交的托管文件。')}</p>}
        {status.changes !== status.managedChanges?.length && <ErrorNotice source="WorkspacePanel" message="存在托管范围以外的修改，请先在 Git 工具中处理再同步。" />}
        <div className="row workspace-sync-actions"><Action tone={status.dirty ? "primary" : "secondary"} className={status.dirty ? "primary" : "secondary"} disabled={busy || !!pending || !status.managedChanges?.length || !message.trim()} onClick={() => void review('commit')}>{t('本地保存')}</Action><Action tone={status.dirty ? "secondary" : "primary"} className={status.dirty ? "secondary" : "primary"} disabled={busy || !!pending || status.dirty || manualMerge || status.canSync === false} onClick={() => void review('sync')}>{t('同步 Git')}</Action><Action className="secondary" disabled={busy || !!pending || !status.managedChanges?.length || status.changes !== status.managedChanges.length || !message.trim() || manualMerge || status.canSync === false} onClick={() => void review('publish')}>{t('保存并同步')}</Action></div>
        <p className="muted small">{t('只包含已保存的托管文件，可能包含其他文章和草稿。同步会推送当前分支已有提交，不推送保存分支，也不代表网站已部署。')}</p>
        <div className="row">
        {status.canUncommit && <Action type="button" className="secondary danger workspace-discard" disabled={busy || !!pending || !status.ahead || !status.remoteHead} onClick={() => void review('uncommit')}>{t('清空待推送记录')}</Action>}
        {status.canDiscard && <Action type="button" className="secondary danger workspace-discard" disabled={busy || !!pending} onClick={() => void review('discard')}>{t('还原工作区')}</Action>}
        </div>
        {pending && <Dialog ref={dialog} className="publish-dialog workspace-confirm" aria-labelledby="workspace-confirm-heading"
          onCancel={event => { if (event.target === event.currentTarget) { event.preventDefault(); if (!busy) setPending(null); } }}>
          <h2 id="workspace-confirm-heading" tabIndex={-1}>{t(pending === 'uncommit' ? '清空待推送记录' : pending === 'merge' ? '处理合并冲突' : pending === 'discard' ? '还原工作区' : pending === 'commit' ? '本地保存' : pending === 'sync' ? '同步 Git' : '保存并同步')}</h2>
          <p><strong>{status.branch}</strong>{(pending === 'sync' || pending === 'publish') && <> {t('待推送提交')} {status.ahead}</>}</p>
          {(pending === 'commit' || pending === 'publish') && <p>{t('提交说明')} {message}</p>}
          {pending === 'merge' && <>
            <p>{t('为每个冲突文件选择要保留的版本。合并只提交到本地。')}</p>
            {status.mergeFiles?.map(file => <label className="merge-file" key={file.path}>
              <code>{file.path}</code><select disabled={busy} value={Object.hasOwn(choices, file.path) ? choices[file.path] : ''}
                onChange={event => setChoices({ ...choices, [file.path]: event.currentTarget.value as MergeChoices[string] })}>
                <option value="" disabled>{t('选择版本')}</option>
                <option value="local">{t(file.local ? '保留本地版本' : '采用本地删除')}</option>
                <option value="remote">{t(file.remote ? '保留远端版本' : '采用远端删除')}</option>
              </select></label>)}
          </>}
          {pending === 'uncommit' && <p>{t('将清空此分支的 {count} 条待推送记录。文件内容会保留为本地修改，远程仓库不会改变。', { count: status.ahead })}</p>}
          {pending === 'discard' && <p>{t('以下修改将被撤销，新增文件将被移除。已提交的版本会保留。')}</p>}
          {(pending === 'discard' || (pending !== 'uncommit' && !!status.managedChanges?.length)) && <details open>
            <ContentGroupSummary>{t('查看文件')}</ContentGroupSummary>
            <WorkspaceFiles paths={pending === 'discard' ? status.discardPaths : status.managedChanges} />
          </details>}
          {(pending === 'publish' || pending === 'sync') && status.diverged && status.canMerge && <p>{t(mergeNotice)}</p>}
          {(pending === 'publish' || pending === 'sync') && <p>{t('请确认仓库可见性。推送会发送历史提交、草稿和图片，公开仓库的读者也能查看。')}</p>}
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
