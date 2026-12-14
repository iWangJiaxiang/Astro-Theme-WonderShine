import { Toast } from './Toast';
import { ContentGroupSummary } from './ContentGroup';
import { ErrorNotice } from './ErrorNotice';
import { translationLocation } from '../../shared/translation';
import type { ContentLanguages, Json } from '../../shared/types';
import { api, errorMessage, session } from '../api';
import { contentLabel, newThread } from '../content-model';
import { languageName, t, type Message } from '../i18n';
import { retainThreadDraft, retargetThreadDraft, type ThreadDraft as Draft } from '../thread-session';
import {
  component,
  domRef,
  type EditorHandle,
  type StudioComponent,
} from '../react-component';
import { nextTick, onBeforeUnmount, onMounted, ref } from '../reactivity';
import DocumentEditor from './DocumentEditor';
import Icon from './Icon';
import LoadingState from './LoadingState';
type Props = {};
type Events = {
  dirty: [value: boolean];
  saved: [path: string];
};
const ThreadComposer: StudioComponent<Props, Events> = component<Props, Events>(
  'ThreadComposer',
  (props, emit, expose) => {
    const languages = ref<ContentLanguages>(),
      document = ref<Draft>(),
      editor = ref<EditorHandle>();
    const working = ref(false),
      published = ref(false);
    const dirty = ref(false),
      firstLanguage = ref(''),
      error = ref<Message>(''),
      host = ref<HTMLElement>();
    const storageKey = `studio-thread-session:${session.value?.identity.method}:${session.value?.identity.id}`;
    const draftsKey = `${storageKey}:unsaved`,
      drafts = ref<Draft[]>([]);
    function rememberDrafts() {
      try {
        localStorage.setItem(draftsKey, JSON.stringify(drafts.value));
      } catch {
        /* The current editor backup remains available. */
      }
    }
    function keepUnsaved() {
      if (!document.value?.initial) return;
      let snapshot = dirty.value ? editor.value?.draft() : undefined;
      if (!snapshot)
        try {
          const backup = JSON.parse(
            localStorage.getItem(
              `studio-draft:${session.value?.identity.method}:${session.value?.identity.id}:${document.value.path}`,
            ) || 'null',
          );
          if (backup?.values && typeof backup.body === 'string')
            snapshot = {
              initial: backup.values,
              initialBody: backup.body,
            };
        } catch {
          /* Keep the existing draft pointer when a backup is unreadable. */
        }
      if (snapshot) {
        drafts.value = retainThreadDraft(drafts.value, {
          path: document.value.path,
          ...snapshot,
        });
        rememberDrafts();
      }
    }
    function remember() {
      try {
        localStorage.setItem(storageKey, JSON.stringify(document.value));
      } catch {
        /* Editor still offers draft download. */
      }
    }
    function changed(value: boolean) {
      if (value) published.value = false;
      dirty.value = value;
      emit('dirty', value);
    }
    function flush() {
      editor.value?.flush();
    }
    function canLeave() {
      if (working.value) return false;
      flush();
      return (
        !dirty.value || confirm(t('还有未保存的更改，确定离开吗？文章本地草稿会保留，配置表单不会自动保存。'))
      );
    }
    async function open(path: string, initial?: Record<string, Json>, initialBody?: string) {
      if (!canLeave()) return;
      error.value = '';
      published.value = false;
      keepUnsaved();
      if (languages.value)
        firstLanguage.value = translationLocation(
          path,
          languages.value.defaultLanguage,
          languages.value,
        ).sourceLanguage;
      document.value = {
        path,
        initial,
        initialBody,
      };
      remember();
      await nextTick();
      host.value?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }
    function create() {
      if (!languages.value || !canLeave()) return;
      keepUnsaved();
      document.value = newThread(
        firstLanguage.value || languages.value.defaultLanguage,
        languages.value.defaultLanguage,
      );
      remember();
    }
    function changeFirstLanguage() {
      if (!languages.value || !document.value?.initial) return;
      if (!dirty.value) keepUnsaved();
      const snapshot = editor.value?.draft();
      const path = translationLocation(document.value.path, firstLanguage.value, languages.value).path;
      document.value = snapshot
        ? retargetThreadDraft(path, snapshot, dirty.value)
        : {
            ...document.value,
            path,
          };
      remember();
    }
    function saved(path: string) {
      drafts.value = drafts.value.filter((item) => item.path !== path);
      rememberDrafts();
      if (document.value?.path === path) {
        document.value = {
          path,
        };
        remember();
      }
      emit('saved', path);
    }
    function forget(path: string) {
      drafts.value = drafts.value.filter((item) => item.path !== path);
      rememberDrafts();
      try {
        localStorage.removeItem(
          `studio-draft:${session.value?.identity.method}:${session.value?.identity.id}:${path}`,
        );
      } catch {
        /* Optional storage. */
      }
      if (document.value?.path !== path) return;
      // Suppress the old editor's unmount flush before replacing its session pointer.
      editor.value?.forget();
      changed(false);
      document.value = languages.value
        ? newThread(firstLanguage.value || languages.value.defaultLanguage, languages.value.defaultLanguage)
        : undefined;
      if (document.value) remember();
      else
        try {
          localStorage.removeItem(storageKey);
        } catch {
          /* Optional storage. */
        }
    }
    function deleted(paths: string[]) {
      for (const path of paths) forget(path);
      emit('saved', '');
    }
    let alive = true;
    onBeforeUnmount(() => {
      alive = false;
    });
    async function load() {
      error.value = '';
      try {
        const config = await api<ContentLanguages>('/content-languages');
        if (!alive) return;
        languages.value = config;
        if (document.value) {
          firstLanguage.value = translationLocation(
            document.value.path,
            config.defaultLanguage,
            config,
          ).sourceLanguage;
          return;
        }
        firstLanguage.value = config.defaultLanguage;
        try {
          const pending = JSON.parse(localStorage.getItem(draftsKey) || '[]');
          if (Array.isArray(pending))
            drafts.value = pending.filter((item) => item?.initial && typeof item.path === 'string');
        } catch {
          // An unreadable list should not hide the active draft.
        }
        let stored: Draft | null = null;
        try {
          stored = JSON.parse(localStorage.getItem(storageKey) || 'null');
        } catch {
          /* Start a new session if a stored pointer is unavailable. */
        }
        if (
          stored &&
          typeof stored.path === 'string' &&
          /^content\/threads\/[a-zA-Z0-9][a-zA-Z0-9_-]*\/index(?:\.[A-Za-z0-9-]+)?\.md$/.test(stored.path)
        ) {
          firstLanguage.value = translationLocation(
            stored.path,
            config.defaultLanguage,
            config,
          ).sourceLanguage;
          // A save may have succeeded without a response. Prefer the saved version when available.
          let summaries: {
            path: string;
          }[];
          try {
            summaries = await api<
              {
                path: string;
              }[]
            >('/content');
          } catch (error) {
            // A local draft can still open with a null revision. Saving it cannot overwrite a saved file.
            if (!stored.initial) throw error;
            if (alive && !document.value) document.value = stored;
            return;
          }
          if (!alive || document.value) return;
          if (summaries.some((item) => item.path === stored.path))
            document.value = {
              path: stored.path,
            };
          else if (stored.initial) document.value = stored;
        }
        if (!document.value) document.value = newThread(firstLanguage.value, languages.value.defaultLanguage);
        remember();
      } catch (e) {
        if (alive && !document.value) error.value = errorMessage(e);
      }
    }
    onMounted(load);
    expose({
      flush,
      open,
      forget,
      isBusy: () => working.value,
    });
    return () => (
      <section ref={domRef(host)} aria-label={t('写动态')} className="card thread-composer">
        <div className="composer-heading">
          <div>
            <span className="composer-mark">
              <Icon name="pen" size={19} />
            </span>
            <h2>{t('写动态')}</h2>
          </div>
          <div className="row">
            {document.value?.initial && languages.value ? (
              <label className="composer-initial-language">
                <Icon name="globe" size={15} />
                <span className="sr-only">{t('内容语言')}</span>
                <select
                  value={firstLanguage.value ?? ''}
                  disabled={working.value}
                  onChange={event => {
                    firstLanguage.value = event.currentTarget.value;
                    changeFirstLanguage();
                  }}
                >
                  {languages.value.languages.map((language) => (
                    <option key={language} value={language}>
                      {languageName(language)}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {document.value && !document.value.initial ? (
              <button
                disabled={working.value}
                className="text-button"
                onClick={() => {
                  create();
                }}
              >
                {t('＋ 新动态')}
              </button>
            ) : null}
          </div>
        </div>
        {published.value ? <Toast>{t('动态已发送到仓库')}</Toast> : null}
        {drafts.value.some((item) => item.path !== document.value?.path) ? (
          <details className="composer-unsaved">
            <ContentGroupSummary>
              {t('未保存的动态')} {drafts.value.filter((item) => item.path !== document.value?.path).length}
            </ContentGroupSummary>
            <div className="row">
              {drafts.value
                .filter((item) => item.path !== document.value?.path)
                .map((draft) => (
                  <button
                    key={draft.path}
                    className="secondary"
                    onClick={() => {
                      open(draft.path, draft.initial, draft.initialBody);
                    }}
                  >
                    {contentLabel(draft.initialBody || '', draft.initial?.title) || t('无标题动态')}
                  </button>
                ))}
            </div>
          </details>
        ) : null}
        {error.value ? (
          <ErrorNotice source="ThreadComposer" message={error.value}>
            {' '}
            <button
              className="text-button"
              onClick={() => {
                load();
              }}
            >
              {t('重试')}
            </button>
          </ErrorNotice>
        ) : null}
        {document.value ? (
          <DocumentEditor
            ref={domRef(editor)}
            key={document.value.path}
            path={document.value.path}
            initial={document.value.initial}
            initialBody={document.value.initialBody}
            embedded
            onWorking={($event) => {
              working.value = $event;
            }}
            onDirty={changed}
            onPublished={(path: string) => {
              if (path !== document.value?.path) return;
              forget(path);
              published.value = true;
            }}
            onSaved={saved}
            onOpen={open}
            onDeleted={deleted}
          />
        ) : !error.value ? (
          <LoadingState label="正在载入文稿…" compact />
        ) : null}
      </section>
    );
  },
  {},
);
export default ThreadComposer;
