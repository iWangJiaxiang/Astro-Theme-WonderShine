import type { DocumentChange, MergeChoices, MergeFile, WorkspaceStatus } from '../../shared/workspace';
import { useState } from 'react';
import { useTranslation } from '../i18n';
import { ContentGroupSummary } from './ContentGroup';
import { Action } from './design/Controls';

type WorkspaceFilesProps = {
  paths?: readonly string[];
  discard?: boolean;
  changes?: DocumentChange[];
  merge?: {
    files: MergeFile[];
    choices: MergeChoices;
    onChange(choices: MergeChoices): void;
    disabled?: boolean;
  };
};

// All Studio transports sync the current branch with the same name on origin.
export function WorkspaceBranches({ status, direction }: {
  status: WorkspaceStatus;
  direction?: 'sync' | 'publish';
}) {
  const t = useTranslation();
  const sending = direction === 'publish' || status.ahead > 0;
  const arrow = sending ? (status.behind ? '↔' : '→') : '←';
  return (
    <p className="workspace-branches" data-direction={direction}>
      <span>{t('本地分支')} <strong dir="ltr">{status.branch}</strong></span>
      {status.canSync !== false && <>
        {direction && <span aria-hidden="true">{arrow}</span>}
        <span>{t('远端分支')} <strong dir="ltr">origin/{status.branch}</strong></span>
      </>}
    </p>
  );
}

export function PendingCommitFiles({ review }: { review: WorkspaceStatus }) {
  const t = useTranslation();
  if (!review.ahead) return null;
  if (!review.pendingPaths) return <p>{t('无法完整列出待推送文件，请先在 Git 工具中核对历史。')}</p>;
  return (
    <>
      {review.pendingCommits && review.pendingCommits.length > 1 && (
        <details open={review.pendingCommits.length <= 5}>
          <ContentGroupSummary>{t('待推送提交')} ({review.pendingCommits.length})</ContentGroupSummary>
          <ul className="workspace-files" role="list">
            {review.pendingCommits.map(commit => (
              <li key={commit.oid}><code>{commit.oid.slice(0, 10)}</code> <span dir="auto">{commit.subject}</span></li>
            ))}
          </ul>
        </details>
      )}
      <details open={review.pendingPaths.length <= 5}>
        <ContentGroupSummary>{t('待推送历史涉及的文件（{count}）', { count: review.pendingPaths.length })}</ContentGroupSummary>
        <WorkspaceFiles paths={review.pendingPaths} />
      </details>
    </>
  );
}

function revealMergedFile(element: HTMLElement | null) {
  // Include the open button while keeping the start of long comparisons in view.
  element?.closest('li')?.scrollIntoView({ block: 'nearest' });
}

export function DocumentComparison({ change, file, expanded, merged, discard }: {
  change: DocumentChange;
  discard?: boolean;
  file?: MergeFile;
  expanded?: boolean;
  merged?: boolean;
}) {
  const t = useTranslation();
  let localLabel = discard ? '还原后将保留的内容' : '上次提交';
  let remoteLabel = discard ? '还原时将撤销的内容' : '本次提交';
  if (file) {
    localLabel = merged ? '合并时的本地版本' : '本地版本';
    remoteLabel = merged ? '合并时的远端版本' : '远端版本（上次获取）';
    if (!file.local) localLabel = merged ? '合并时本地已删除' : '本地已删除';
    if (!file.remote) remoteLabel = merged ? '合并时远端已删除' : '远端已删除';
  }
  const [notice, setNotice] = useState('');
  async function copyPassage(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(t('{label}已复制', { label }));
    } catch {
      setNotice(t('请选择需要的文字手动复制。'));
    }
  }
  return (
    <details className="workspace-change" open={expanded} onToggle={event => {
      if (merged && event.currentTarget.open) revealMergedFile(event.currentTarget);
    }}>
      <ContentGroupSummary>
        {t('查看改动，从第 {line} 行开始', { line: change.line })}
      </ContentGroupSummary>
      <p>{t(localLabel)}</p>
      {file?.local !== false && <pre dir="auto">{change.before || t('此处无内容')}</pre>}
      {file?.local && change.before && (
        <Action type="button" tone="quiet" onClick={() => copyPassage(change.before, t('本地片段'))}>
          {t('复制本地片段')}
        </Action>
      )}
      <p>{t(remoteLabel)}</p>
      {file?.remote !== false && <pre dir="auto">{change.after || t('此处无内容')}</pre>}
      {file?.remote && change.after && (
        <Action type="button" tone="quiet" onClick={() => copyPassage(change.after, t('远端片段'))}>
          {t('复制远端片段')}
        </Action>
      )}
      {notice && <p role="status" ref={merged ? revealMergedFile : undefined}>{notice}</p>}
    </details>
  );
}

export function WorkspaceFiles({ paths = [], changes, merge, discard }: WorkspaceFilesProps) {
  const t = useTranslation();
  const listedPaths = merge ? merge.files.map(file => file.path) : paths;
  return (
    <ul className="workspace-files" role="list">
      {listedPaths.map((path, index) => {
        const file = merge?.files[index];
        const change = changes?.find(item => item.path === path);
        // Keep the parent with index.md so sibling documents stay distinguishable.
        const fileStart = path.lastIndexOf("/") + 1;
        const isIndex = /^_?index\./i.test(path.slice(fileStart));
        const split = isIndex && fileStart > 1
          ? path.lastIndexOf("/", fileStart - 2) + 1
          : fileStart;

        return (
          <li key={path} dir="ltr">
            {split > 0 && <span>{path.slice(0, split)}</span>}
            <strong>{path.slice(split)}</strong>
            {change ? (
              <DocumentComparison change={change} file={file} discard={discard}
                expanded={(!!file || discard) && listedPaths.length === 1} />
            ) : changes && (
              <small>{t('仅列出路径，请在 Git 工具中核对内容。')}</small>
            )}
            {merge && file && (
              <div className="merge-file">
                <select
                  aria-label={t('选择版本') + ' ' + path}
                  disabled={merge.disabled}
                  value={Object.hasOwn(merge.choices, path) ? merge.choices[path] : ''}
                  onChange={event => {
                    const choice = event.currentTarget.value;
                    if (choice === 'local' || choice === 'remote') merge.onChange({ ...merge.choices, [path]: choice });
                  }}
                >
                  <option value="" disabled>{t('选择版本')}</option>
                  <option value="local">{t(file.local ? '保留本地版本' : '采用本地删除')}</option>
                  <option value="remote">{t(file.remote ? '保留远端版本' : '采用远端删除')}</option>
                </select>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
