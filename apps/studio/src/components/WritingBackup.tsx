import { useState } from 'react';
import { appPlatform } from '../../platform/app-platform';
import { api, identityEpoch, session } from '../api';
import { documentOwner, saveContext } from '../save-preferences';
import { useTranslation } from '../i18n';
import { Action } from './design/Controls';

type Writing = { path: string; text: string; local?: boolean; values?: unknown };
const format = 'studio-writing-v1';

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
  const [files, setFiles] = useState<Writing[]>([]);
  const [selected, setSelected] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const legacyPrefix = legacyDraftPrefix();
  async function download(legacyOnly = false) {
    const owner = identityEpoch.value;
    setBusy(true);
    setMessage('');
    try {
      if (legacyOnly && (!legacyPrefix || legacyPrefix !== legacyDraftPrefix())) return;
      const drafts = localWriting(legacyOnly ? legacyPrefix : undefined);
      const saved = legacyOnly ? [] : await api<Writing[]>('/content-backup');
      if (identityEpoch.value !== owner) return;
      const text = JSON.stringify({ format, files: [...drafts, ...saved] }, null, 2);
      if (await saveBackup(text)) setMessage('请确认文件已保存，再用下方入口试读备份。');
    } catch {
      setMessage('导出未完成，请检查存储权限和连接，或在编辑器逐篇下载备份。');
    } finally {
      setBusy(false);
    }
  }
  async function inspect(file: File) {
    setFiles([]);
    setSelected(0);
    setMessage('');
    setBusy(true);
    try {
      const backup = JSON.parse(await file.text());
      if (backup.format !== format || !Array.isArray(backup.files) ||
        !backup.files.every((item: Writing) => typeof item?.path === 'string' && typeof item.text === 'string')) {
        throw new Error();
      }
      setFiles(backup.files);
      setMessage(backup.files.length ? '复制需要的正文，在新草稿中核对后保存。' : '备份里没有文稿。');
    } catch {
      setMessage('无法读取，请选用「导出文稿备份」保存的 JSON 文件。');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="guide-deploy">
      <strong>{t('文稿备份与恢复演练')}</strong>
      <p>{t('导出当前工作区的 Markdown 和本机文字草稿。包含未公开内容，不含图片、站点配置和 Git 历史。请保存在仓库外的私密目录。')}</p>
      <Action disabled={busy} onClick={() => download()}>{t('导出文稿备份')}</Action>
      {legacyPrefix && (
        <>
          <p>{t('此账号还有未标明所属博客的旧版草稿。请单独导出并试读，确认归属后再复制正文。原稿会保留在本机。')}</p>
          <Action tone="quiet" disabled={busy} onClick={() => download(true)}>{t('单独导出旧版草稿')}</Action>
        </>
      )}
      <label className="field">
        <span>{t('试读备份文件，仅在本机查看，不写入站点')}</span>
        <input type="file" disabled={busy} accept=".json" onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void inspect(file);
        }} />
      </label>
      <p role="status">{t(message)}</p>
      {files.length > 0 && (
        <>
          <label className="field">
            <span>{t('选择备份文稿')}</span>
            <select value={selected} onChange={event => setSelected(Number(event.target.value))}>
              {files.map((item, index) => (
                <option key={index} value={index}>{item.local ? t('本机草稿') + ' ' : ''}{item.path}</option>
              ))}
            </select>
          </label>
          <textarea aria-label={t('文稿内容')} readOnly rows={8} value={files[selected].text} />
          <Action tone="quiet" onClick={() => setFiles([])}>{t('关闭')}</Action>
        </>
      )}
    </section>
  );
}
