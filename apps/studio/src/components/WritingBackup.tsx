import { useRef, useState } from 'react';
import { readDocumentHeader } from '../../../../packages/theme/src/lib/document-header';
import { appPlatform } from '../../platform/app-platform';
import { shortenLabel } from '../../shared/library';
import { contentLanguageSuffix } from '../../shared/translation';
import { api, identityEpoch, session } from '../api';
import { documentOwner, saveContext } from '../save-preferences';
import { useTranslation } from '../i18n';
import { Action } from './design/Controls';
import { ContentGroupSummary } from './ContentGroup';

type Writing = { path: string; text: string; local?: boolean; single?: boolean; values?: unknown };
const format = 'studio-writing-v1';

function writingPreview(file: Writing) {
  // Individual exports and browser drafts keep properties separate from the body.
  const document = file.local || file.single ? undefined : readDocumentHeader(file.text);
  const body = document?.body ?? file.text;
  const values = document ? document.metadata : file.values;
  const title = values && typeof values === 'object' && 'title' in values && typeof values.title === 'string'
    ? values.title.trim() : '';
  const firstLine = body.trim().split(/\r?\n/, 1)[0];
  const label = title || shortenLabel(firstLine, 80);
  return { ...file, label, body, header: document?.header, language: contentLanguageSuffix(file.path) };
}

function backupFiles(backup: unknown): Writing[] {
  if (backup && typeof backup === 'object') {
    if ('format' in backup) {
      if (backup.format === format && 'files' in backup && Array.isArray(backup.files) &&
        backup.files.every(item => typeof item?.path === 'string' && typeof item.text === 'string')) {
        return backup.files;
      }
    } else if ('path' in backup && typeof backup.path === 'string' &&
      'body' in backup && typeof backup.body === 'string' && 'metadata' in backup &&
      backup.metadata && typeof backup.metadata === 'object' && !Array.isArray(backup.metadata)) {
      return [{ path: backup.path, text: backup.body, single: true, values: backup.metadata }];
    }
  }
  throw new Error('Invalid writing backup');
}

// A Web login could have been used with several blogs before workspace scoping.
// Keep these drafts separate even when their paths match the current blog.
function legacyDraftPrefix() {
  const identity = session.value?.identity;
  if (!identity) return;
  const login = identity.method + ':' + identity.id;
  if (documentOwner(identity) === login) return;
  const prefix = 'studio-draft:' + login + ':';
  try {
    if (Object.keys(localStorage).some(key => key.startsWith(prefix + 'content/'))) return prefix;
  } catch {
    // Storage may be unavailable in private browsing.
  }
}

function localWriting(legacyPrefix?: string) {
  const identity = session.value?.identity;
  if (!identity) throw new Error('请先登录');
  const threadOwner = saveContext.value.threadOwner;
  const prefixes = legacyPrefix
    ? [legacyPrefix]
    : [documentOwner(identity), threadOwner].map(owner => 'studio-draft:' + owner + ':');
  const drafts: Writing[] = [];
  for (const key of Object.keys(localStorage)) {
    const prefix = prefixes.find(value => key.startsWith(value + 'content/'));
    if (!prefix) continue;
    const draft = JSON.parse(localStorage.getItem(key) || 'null');
    if (typeof draft?.body !== 'string') continue;
    drafts.push({ path: key.slice(prefix.length), local: true, text: draft.body, values: draft.values });
  }
  if (legacyPrefix) return drafts;
  const sessions = JSON.parse(localStorage.getItem('studio-thread-session:' + threadOwner + ':unsaved') || '[]');
  for (const draft of sessions) {
    if (typeof draft.path === 'string' && typeof draft.initialBody === 'string') {
      drafts.push({ path: draft.path, text: draft.initialBody, local: true, values: draft.initial });
    }
  }
  return drafts;
}

async function saveBackup(text: string) {
  const name = 'studio-writing-' + Date.now() + '.json';
  if ('__TAURI_INTERNALS__' in window && appPlatform() === 'desktop') {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const path = await save({ defaultPath: name, filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (!path) return false;
    const { writeFile } = await import('@tauri-apps/plugin-fs');
    await writeFile(path, new TextEncoder().encode(text), { createNew: true });
    return true;
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return true;
}

export default function WritingBackup() {
  const t = useTranslation();
  const [files, setFiles] = useState<ReturnType<typeof writingPreview>[]>([]);
  const [selected, setSelected] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const bodyField = useRef<HTMLTextAreaElement>(null);
  const [copyMessage, setCopyMessage] = useState('');
  const current = files[selected];
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const legacyPrefix = legacyDraftPrefix();
  function clearPreview() {
    setFiles([]);
    setSelected(0);
    setCopyMessage('');
    setMessage('');
    if (fileInput.current) fileInput.current.value = '';
  }
  async function download(legacyOnly = false) {
    if (busy) return;
    const owner = identityEpoch.value;
    setBusy(true);
    setMessage('');
    try {
      if (legacyOnly && (!legacyPrefix || legacyPrefix !== legacyDraftPrefix())) return;
      const drafts = localWriting(legacyOnly ? legacyPrefix : undefined);
      const saved = legacyOnly ? [] : await api<Writing[]>('/content-backup');
      if (identityEpoch.value !== owner) return;
      const text = JSON.stringify({ format, files: [...drafts, ...saved] }, null, 2);
      if (await saveBackup(text)) {
        // Only a file the user reopens can confirm what reached the device.
        clearPreview();
        setMessage('请确认文件已保存，再用下方入口试读备份。');
      }
    } catch {
      setMessage('导出未完成，请检查存储权限和连接，或在编辑器逐篇下载备份。');
    } finally {
      setBusy(false);
    }
  }
  async function inspect(file: File) {
    setFiles([]);
    setSelected(0);
    setCopyMessage('');
    setMessage('');
    setBusy(true);
    try {
      const entries = backupFiles(JSON.parse(await file.text()));
      setFiles(entries.map(writingPreview));
      setMessage(entries.length ? '复制需要的正文，在新草稿中核对后保存。' : '备份里没有文稿。');
    } catch {
      if (fileInput.current) fileInput.current.value = '';
      setMessage('无法读取，请选择 Studio 导出的文稿备份或单篇草稿 JSON 文件。');
    } finally {
      setBusy(false);
    }
  }

  async function copyBody() {
    const field = bodyField.current;
    if (!field) return;
    try {
      await navigator.clipboard.writeText(field.value);
      if (field === bodyField.current) setCopyMessage('正文已复制');
    } catch {
      if (field !== bodyField.current) return;
      field.focus();
      field.select();
      setCopyMessage('请手动复制选中的正文。');
    }
  }
  return (
    <section className="guide-deploy">
      <strong>{t('文稿备份与恢复演练')}</strong>
      <p>{t('导出 Studio 管理的 Markdown 和本机文字草稿，包含未公开内容。首页和时间线索引、Studio 内容库以外的自定义页面、图片、站点配置及 Git 历史需另行备份。请保存在仓库外的私密目录。')}</p>
      <Action aria-disabled={busy} aria-busy={busy} onClick={() => download()}>{t('导出文稿备份')}</Action>
      {legacyPrefix && (
        <>
          <p>{t('此账号还有未标明所属博客的旧版草稿。请单独导出并试读，确认归属后再复制正文。原稿会保留在本机。')}</p>
          <Action tone="quiet" aria-disabled={busy} aria-busy={busy} onClick={() => download(true)}>{t('单独导出旧版草稿')}</Action>
        </>
      )}
      <p>{t('只备份一篇时，在编辑器的「保存方式」中选择「下载备份」。这里可试读 Studio 导出的 JSON 文件。')}</p>
      <p role="status">{t(message)}</p>
      <label className="field">
        <span>{t('试读单篇或工作区备份，仅在本机查看，不写入站点')}</span>
        <input ref={fileInput} type="file" disabled={busy} accept=".json" onChange={event => {
          const file = event.target.files?.[0];
          if (file) void inspect(file);
        }} />
      </label>
      {current && (
        <>
          <label className="field">
            <span>{t('选择备份文稿')}</span>
            <select value={selected} onChange={event => {
              setSelected(Number(event.target.value));
              setCopyMessage('');
            }}>
              {files.map((item, index) => (
                <option key={index} value={index}>
                  {[t(item.single ? '单篇备份' : item.local ? '本机草稿' : '已保存'), item.language, item.label, item.path].filter(Boolean).join('  ')}
                </option>
              ))}
            </select>
            {current.path && <small className="path-label">{current.path}</small>}
            {current.local && <small>{t('这是本机草稿的暂存路径，可能与保存到站点后的路径不同。')}</small>}
            {current.single && <small>{t(current.path
              ? '这是导出时的文件路径。新稿会显示预计保存位置，请先在内容库确认是否已保存。'
              : '这份备份没有记录文件路径。请在内容库查找对应文稿，确认后再恢复。')}</small>}
          </label>
          <label className="field">
            <span>{current.label || t('文稿内容')}</span>
            <textarea key={selected} ref={bodyField} aria-label={t('文稿内容')} readOnly rows={8} value={current.body} />
          </label>
          {(current.header !== undefined || current.values != null) && (
            <details key={selected} className="backup-properties">
              <ContentGroupSummary>{t('文稿属性')}</ContentGroupSummary>
              <label className="field">
                <textarea readOnly rows={6} aria-label={t('文稿属性')}
                  value={current.header ?? JSON.stringify(current.values, null, 2)} />
              </label>
            </details>
          )}
          <div className="row">
            <Action icon="copy" disabled={!current.body} onClick={copyBody}>{t('复制正文')}</Action>
            <Action tone="quiet" onClick={() => {
              clearPreview();
              fileInput.current?.focus();
            }}>{t('关闭')}</Action>
            <span role="status">{t(copyMessage)}</span>
          </div>
        </>
      )}
    </section>
  );
}
