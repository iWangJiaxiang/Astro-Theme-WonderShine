import { Skeleton } from '@radix-ui/themes';
import { useStudioPrompt } from './design/Prompt';
import { Action } from './design/Controls';
import { usePublication } from '../publication';
import { readDraftBackup, removeDraftBackup } from '../draft-backup';
import { draftPhotos } from '../thread-photos';
import { saveContext } from '../save-preferences';
import { Toast } from './Toast';
import { ContentGroupSummary } from './ContentGroup';
import { ErrorNotice } from './ErrorNotice';
import { translationLocation } from '../../shared/translation';
import type { ArticleSummary, ContentLanguages, Json } from '../../shared/types';
import { api, errorMessage } from '../api';
import { contentLabel, newThread } from '../content-model';
import { languageName, useTranslation, type Message } from '../i18n';
import {
  composerLoadingLayout,
  retainThreadDraft,
  retargetThreadDraft,
  type ThreadDraft as Draft,
  type ThreadTransfer,
} from '../thread-session';
import type { EditorHandle } from '../ui';
import { useState, useEffect, useRef, useImperativeHandle, type Ref } from 'react';
import DocumentEditor from './DocumentEditor';
import Icon from './Icon';
import LoadingState from './LoadingState';
type Props = {
  onDirty?(value: boolean): void;
  onSaved?(path: string): void;
  initialLanguages?: ContentLanguages;
  listLanguage?: string;
  onShowLanguage?(language: string, path: string): void;
  ref?: Ref<Pick<EditorHandle, 'flush' | 'forget' | 'isBusy' | 'open' | 'hasBrowserBackup'>>;
};
export default function ThreadComposer(props: Props) {
  const t = useTranslation();
  const { prompt, confirmLeave, showPrompt } = useStudioPrompt();
  const [languages, setLanguages] = useState<ContentLanguages>();
  const [document, setDocument] = useState<Draft>();
  const [transfer, setTransfer] = useState<ThreadTransfer>();
  const [draftToFocus, setDraftToFocus] = useState<{ draft: Draft; backup?: string }>();
  const [working, setWorking] = useState(false);
  const [workspacePushed, setWorkspacePushed] = useState(false);
  const publication = usePublication();
  const [copiedReceipt, setCopiedReceipt] = useState('');
  const [photoCount, setPhotoCount] = useState(0);

  const [firstLanguage, setLanguage] = useState('');
  const previousListLanguage = useRef(props.listLanguage);
  const [error, setError] = useState<Message>('');
  const editor = useRef<EditorHandle>(null);
  const dirty = useRef(false);
  const [hasChanges, setHasChanges] = useState(false);
  const host = useRef<HTMLElement>(null);
  const alive = useRef(true);
  const activeDraft = useRef<Draft | undefined>(undefined);
  const [threadOwner] = useState(() => saveContext.value.threadOwner);
  const storageKey = `studio-thread-session:${threadOwner}`;
  const draftsKey = storageKey + ':unsaved';
  const [drafts, setDrafts] = useState<Draft[]>(() => {
    try {
      const pending = JSON.parse(localStorage.getItem(draftsKey) || '[]');
      if (Array.isArray(pending)) {
        return pending.filter(item => item?.initial && typeof item.path === 'string');
      }
    } catch {
      // An unreadable list should not hide the active draft.
    }
    return [];
  });
  const recoverable = useRef(drafts);
  const [stored] = useState<Draft | undefined>(() => {
    try {
      const draft = JSON.parse(localStorage.getItem(storageKey) || 'null');
      if (
        typeof draft?.path === 'string' &&
        /^content\/threads\/[a-zA-Z0-9][a-zA-Z0-9_-]*\/index(?:\.[A-Za-z0-9-]+)?\.md$/.test(draft.path)
      ) {
        return draft;
      }
    } catch {
      // Start a new session if a stored pointer is unavailable.
    }
  });
  function rememberDrafts(next: Draft[]) {
    recoverable.current = next;
    setDrafts(next);
    try {
      localStorage.setItem(draftsKey, JSON.stringify(next));
    } catch {
      /* The current editor backup remains available. */
    }
  }
  function backupKey(path: string) {
    return `studio-draft:${threadOwner}:${path}`;
  }
  function keepUnsaved(source: 'editor' | 'backup' = 'editor') {
    if (!document?.initial) return;
    const path = document.path;
    const snapshot = dirty.current && source === 'editor' ? editor.current?.draft() : undefined;
    let draft: Draft | undefined;
    try {
      let stored: string | null = null;
      if (snapshot) {
        draft = { path, initial: snapshot.initial, initialBody: snapshot.initialBody };
        const backup = snapshot.transfer?.backup;
        if (backup?.key === backupKey(path)) stored = backup.stored;
      } else {
        stored = localStorage.getItem(backupKey(path));
      }
      if (stored) {
        const { body, values, ...backupMetadata } = JSON.parse(stored);
        if (values && typeof body === 'string') {
          // Keep the exact version without duplicating the body and properties in the list.
          draft ??= { path, initial: values, initialBody: body };
          draft.backupMetadata = backupMetadata;
        }
      }
    } catch {
      /* Keep the editor text even if browser storage is unavailable. */
    }
    if (draft) rememberDrafts(retainThreadDraft(recoverable.current, draft));
  }
  function matchingBackup(draft: Draft) {
    try {
      const stored = localStorage.getItem(backupKey(draft.path));
      if (!stored) return;
      const { body, values, ...metadata } = readDraftBackup(stored);
      if (metadata.revision !== null || metadata.documentPath !== draft.path) return;
      if (body !== draft.initialBody || JSON.stringify(values) !== JSON.stringify(draft.initial)) return;
      // Older lists contain only the body and properties.
      if (draft.backupMetadata && JSON.stringify(metadata) !== JSON.stringify(draft.backupMetadata)) return;
      return stored;
    } catch {
      // An unreadable backup still needs the editor's usual recovery controls.
    }
  }
  function remember(next: Draft | undefined, handoff?: ThreadTransfer) {
    // Only a live language change can carry ownership of a backup across editors.
    setTransfer(handoff);
    activeDraft.current = next;
    setDocument(next);
    if (!next) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* Editor still offers draft download. */
    }
  }
  function backedUp() {
    if (!document || document.initialBody === undefined || activeDraft.current !== document || !languages) return;
    try {
      // Reopen with the usual recovery choice, not a stale second copy marked as edited.
      const id = document.initial?.['extra.id'];
      if (typeof id === 'string' && localStorage.getItem(storageKey) === JSON.stringify(document)) {
        const pointer = newThread(firstLanguage, languages.defaultLanguage, id);
        if (pointer.path === document.path) localStorage.setItem(storageKey, JSON.stringify(pointer));
      }
      const previous = transfer?.backup;
      if (previous && !localStorage.getItem(previous.key)) {
        const remaining = recoverable.current.filter(item => backupKey(item.path) !== previous.key);
        if (remaining.length !== recoverable.current.length &&
            localStorage.getItem(draftsKey) === JSON.stringify(recoverable.current)) {
          rememberDrafts(remaining);
        }
      }
    } catch {
      /* The editor still owns the confirmed backup. */
    }
  }
  function changed(value: boolean) {
    if (value) setWorkspacePushed(false);
    dirty.current = value;
    setHasChanges(value);
    props.onDirty?.(value);
  }
  function flush() {
    editor.current?.flush();
  }
  function hasBrowserBackup() {
    return editor.current?.hasBrowserBackup?.() ?? false;
  }
  function leave(continueEditing: () => void) {
    if (editor.current?.isBusy()) return;
    flush();
    if (!dirty.current) {
      continueEditing();
      return;
    }
    confirmLeave(() => {
      if (activeDraft.current === document && !editor.current?.isBusy?.()) continueEditing();
    }, undefined, hasBrowserBackup);
  }
  function open(path: string, initial?: Record<string, Json>, initialBody?: string) {
    leave(() => openDraft({ path, initial, initialBody }));
  }
  async function openDraft(next: Draft, backup?: string) {
    setError('');
    setWorkspacePushed(false);
    keepUnsaved();
    if (languages)
      setLanguage(translationLocation(next.path, languages.defaultLanguage, languages).sourceLanguage);
    remember(next);
    if (next.initial) setDraftToFocus({ draft: next, backup });
    // The editor brings the last line into view when resuming a selected backup.
    if (backup) return;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    host.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  }
  function create() {
    if (!languages) return;
    leave(() => {
      keepUnsaved();
      const next = newThread(firstLanguage || languages.defaultLanguage, languages.defaultLanguage);
      remember(next);
      setDraftToFocus({ draft: next });
    });
  }
  function changeFirstLanguage(language: string) {
    if (!languages || !document?.initial) return;
    if (editor.current?.correctDate && !editor.current.correctDate()) return;
    const snapshot = editor.current?.draft();
    if (!snapshot) return;
    setLanguage(language);
    // A pending recovery belongs to this language, not to the text being moved.
    if (snapshot.transfer?.backup?.key !== backupKey(document.path)) keepUnsaved('backup');
    const path = translationLocation(document.path, language, languages).path;
    const next = retargetThreadDraft(path, snapshot, dirty.current);
    remember(next, snapshot.transfer);
  }
  function saved(path: string) {
    rememberDrafts(recoverable.current.filter((item) => item.path !== path));
    if (document?.path === path) {
      remember({
        path,
      });
    }
    props.onSaved?.(path);
  }
  function forget(path: string, reason?: 'discard') {
    rememberDrafts(recoverable.current.filter((item) => item.path !== path));
    if (reason !== 'discard') {
      try {
        removeDraftBackup(backupKey(path));
      } catch {
        /* Optional storage. */
      }
    }
    if (document?.path !== path) return;
    setWorking(false);
    // Suppress the old editor's unmount flush before replacing its session pointer.
    editor.current?.forget();
    // Discarding current edits must leave a different browser backup recoverable.
    if (reason === 'discard') keepUnsaved('backup');
    changed(false);
    const replacement = languages
      ? newThread(firstLanguage || languages.defaultLanguage, languages.defaultLanguage)
      : undefined;
    remember(replacement);
    if (reason === 'discard' && replacement) setDraftToFocus({ draft: replacement });
    if (!activeDraft.current)
      try {
        localStorage.removeItem(storageKey);
      } catch {
        /* Optional storage. */
      }
  }
  function deleted(paths: string[]) {
    for (const path of paths) forget(path);
    props.onSaved?.('');
  }
  async function load() {
    setError('');
    try {
      const config = await api<ContentLanguages>('/content-languages');
      if (!alive.current) return;
      setLanguages(config);
      if (activeDraft.current) {
        setLanguage(
          translationLocation(activeDraft.current.path, config.defaultLanguage, config).sourceLanguage,
        );
        return;
      }
      setLanguage(config.defaultLanguage);
      if (stored) {
        const language = translationLocation(stored.path, config.defaultLanguage, config).sourceLanguage;
        setLanguage(language);
        // A save may have succeeded without a response. Prefer the saved version when available.
        let summaries: ArticleSummary[];
        try {
          summaries = await api<ArticleSummary[]>('/content');
        } catch (error) {
          // A local draft can still open with a null revision. Saving it cannot overwrite a saved file.
          if (!stored.initial) throw error;
          if (alive.current && !activeDraft.current) remember(stored);
          return;
        }
        if (!alive.current || activeDraft.current) return;
        const saved = summaries.find(item => item.path === stored.path);
        if (saved && !saved.draft && !saved.error) {
          // A draft may have been published from the full editor. Keep unfinished local edits recoverable.
          let hasBackup = true;
          try {
            hasBackup = !!localStorage.getItem(backupKey(stored.path)) ||
              (await draftPhotos(JSON.stringify([threadOwner, stored.path]))).length > 0;
          } catch { /* Preserve recovery access if browser storage is unavailable. */ }
          if (!alive.current || activeDraft.current) return;
          if (!hasBackup) remember(newThread(language, config.defaultLanguage));
        }
        if (saved && !activeDraft.current) remember({ path: stored.path });
        if (!saved && stored.initial) remember(stored);
      }
      if (!activeDraft.current) {
        const language = previousListLanguage.current || config.defaultLanguage;
        setLanguage(language);
        remember(newThread(language, config.defaultLanguage));
      }
    } catch (e) {
      if (alive.current && !activeDraft.current) setError(errorMessage(e));
    }
  }
  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    const next = props.listLanguage;
    if (!next || previousListLanguage.current === next) return;
    previousListLanguage.current = next;
    // A filter change can retarget the empty composer, never an existing draft.
    if (firstLanguage === next || !document?.initial || document.initialBody || working || photoCount) return;
    flush();
    if (!dirty.current && !editor.current?.isBusy?.()) changeFirstLanguage(next);
  }, [props.listLanguage]);
  useImperativeHandle(props.ref, () => ({
    flush, open, forget, hasBrowserBackup,
    isBusy: () => editor.current?.isBusy() ?? false,
  }), [working, document, languages, firstLanguage]);

  // Size the disabled picker from the current workspace while checking the draft.
  const headingLanguages = languages ?? props.initialLanguages;
  const currentDraft = document ?? stored;
  const editingSaved = !!currentDraft && !currentDraft.initial;
  const otherDrafts = drafts.filter(item => item.path !== currentDraft?.path);
  return (
    <section
      ref={host}
      aria-label={t('写动态')}
      className="card thread-composer"
      data-saved-draft={editingSaved || undefined}
    >
      {prompt}
      <div className="composer-heading">
        <div>
          <span className="composer-mark">
            <Icon name="pen" size={19} />
          </span>
          <h2>{t(editingSaved ? '编辑动态' : '写动态')}</h2>
        </div>
        <div className="row">
          {!editingSaved && headingLanguages && (document || !error) ? (
            <Skeleton loading={!document}>
              <label className="composer-initial-language">
                <Icon name="globe" size={15} />
                <span className="sr-only">{t('内容语言')}</span>
                <select
                  value={firstLanguage || headingLanguages.defaultLanguage}
                  disabled={!document || working || !!photoCount}
                  onChange={(event) => {
                    event.currentTarget.focus({ preventScroll: true });
                    changeFirstLanguage(event.currentTarget.value);
                  }}
                >
                  {headingLanguages.languages.map((language) => (
                    <option key={language} value={language}>
                      {languageName(language)}
                    </option>
                  ))}
                </select>
              </label>
            </Skeleton>
          ) : null}
          {(editingSaved || hasChanges) && (document || !error) ? (
            <Skeleton loading={!document}>
              <Action tone="quiet" disabled={!document || working} className="text-button" onClick={create}>
                {t('＋ 新动态')}
              </Action>
            </Skeleton>
          ) : null}
        </div>
      </div>
      {document?.initial && firstLanguage && props.listLanguage && firstLanguage !== props.listLanguage && (
        <p className="composer-language-note muted small" role="status">
          {t('正在用{writing}写动态。下方列表显示{listing}内容。', {
            writing: languageName(firstLanguage), listing: languageName(props.listLanguage),
          })}
        </p>
      )}
      {workspacePushed && <Toast inline>{t('已提交到远程 Git 仓库，尚未确认上线。')}</Toast>}
      {!workspacePushed && !editingSaved && publication && (
        <div className="thread-attachments composer-publication" role="status" data-live={publication.live || undefined}>
          <span>
            {t(publication.live ? '上次单独发布的动态已上线' : '上次单独发布的动态已推送，尚未确认上线。')}
            {publication.receipt.refreshRequired && <small>{t('已发送，本机内容待刷新')}</small>}
          </span>
          {publication.url && <div className="composer-publication-actions">
            <a href={publication.url} target="_blank" rel="noreferrer">{t('查看动态')}</a>
            {publication.live ? (
              <Action tone="quiet" onClick={async () => {
                try {
                  await navigator.clipboard.writeText(publication.url);
                  setCopiedReceipt(publication.receiptKey);
                } catch { setError('请在浏览器中复制链接'); }
              }}>
                {t(copiedReceipt === publication.receiptKey ? '已复制' : '复制链接')}
              </Action>
            ) : <Action tone="quiet" onClick={publication.check}>{t('重新检查')}</Action>}
          </div>}
        </div>
      )}
      {document && !document.initial && firstLanguage && props.listLanguage && firstLanguage !== props.listLanguage && (
        <Action tone="quiet" onClick={() => props.onShowLanguage?.(firstLanguage, document.path)}>
          {t('查看{language}动态列表', { language: languageName(firstLanguage) })}
        </Action>
      )}
      {otherDrafts.length > 0 ? (
        <details className="composer-unsaved">
          <ContentGroupSummary>
            {t('未保存的动态')} {otherDrafts.length}
          </ContentGroupSummary>
          <div className="row">
            {otherDrafts.map((draft) => (
              <Action
                key={draft.path}
                className="secondary"
                disabled={!languages}
                onClick={() => {
                  const backup = matchingBackup(draft);
                  leave(() => openDraft(draft, backup));
                }}
              >
                {contentLabel(draft.initialBody || '', draft.initial?.title) || t('无标题动态')}
              </Action>
            ))}
          </div>
        </details>
      ) : null}
      {error ? (
        <ErrorNotice source="ThreadComposer" message={error}>
          {' '}
          <Action tone="quiet"
            className="text-button"
            onClick={() => {
              load();
            }}
          >
            {t('重试')}
          </Action>
        </ErrorNotice>
      ) : null}
      {document ? (
        <DocumentEditor
          ref={editor}
          key={document.path}
          path={document.path}
          initial={document.initial}
          initialBody={document.initialBody}
          threadTransfer={transfer}
          onThreadBackedUp={backedUp}
          embedded
          focusOnLoad={document === draftToFocus?.draft}
          selectedThreadBackup={document === draftToFocus?.draft ? draftToFocus.backup : undefined}
          onWorking={($event) => {
            setWorking($event);
          }}
          onDirty={changed}
          onPhotos={setPhotoCount}
          onDiscard={() => {
            const path = document.path;
            showPrompt({
              title: t('丢弃本机草稿？'),
              message: t('仅删除这台设备上的草稿和临时照片，不影响已上线的内容。'),
              action: t('丢弃草稿'),
              destructive: true,
              onConfirm: () => {
                if (activeDraft.current?.path !== path) return;
                void draftPhotos(JSON.stringify([threadOwner, path]), [])
                  .then(() => {
                    if (!alive.current || activeDraft.current !== document) return;
                    forget(path, 'discard');
                  })
                  .catch(reason => setError(errorMessage(reason)));
              },
            });
          }}
          onPublished={(path, method) => {
            if (path !== document?.path) return;
            forget(path);
            setWorkspacePushed(method === 'workspace');
          }}
          onSaved={saved}
          onOpen={open}
          onDeleted={deleted}
        />
      ) : !error ? (
        <LoadingState label="正在载入文稿…" layout={composerLoadingLayout(threadOwner, stored?.path)} />
      ) : null}
    </section>
  );
}
