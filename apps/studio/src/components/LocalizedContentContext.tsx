import { Action } from './design/Controls';
import {useApiState} from '../api';
import { ContentGroupSummary } from './ContentGroup';
import { ErrorNotice } from './ErrorNotice';
import {
  translationLocation,
  type TranslationCapabilities,
  type TranslationResult,
} from '../../shared/translation';
import type { ArticleSummary, Json } from '../../shared/types';
import { api, errorMessage, authenticationEpoch } from '../api';
import { type ContentLanguages } from '../content-model';
import { languageName, locale, useTranslation, type Message } from '../i18n';
import { classes } from '../ui';
import { useState, useRef, useLayoutEffect } from 'react';
import LoadingState from './LoadingState';
type Props = {
  path: string;
  kind: ArticleSummary['kind'];
  revision: string | null;
  dirty: boolean;
  busy: boolean;
  switchMenu?: boolean;
  manageVersions?: boolean;
  onWorking?(value: boolean): void;
  onOpen?(path: string, initial?: Record<string, Json>, initialBody?: string): void;
};
export default function LocalizedContentContext(props: Props) {
  useApiState();
  const t = useTranslation();
  const [items, setItems] = useState<ArticleSummary[]>([]),
    [languages, setLanguages] = useState<ContentLanguages>(),
    [loading, setLoading] = useState(true),
    [loadError, setLoadError] = useState<Message>(''),
    [translationError, setTranslationError] = useState<Message>(''),
    [preparing, setPreparing] = useState(false);
  const error = translationError || loadError;
  const [focusedLanguage, setFocusedLanguage] = useState('');
  const [adding, setAdding] = useState(false),
    [targetLanguage, setTargetLanguage] = useState('');
  const [capabilities, setCapabilities] = useState<TranslationCapabilities>({
    enabled: false,
  });
  type DocumentOwner = {
    generation: number;
    path: string;
    kind: Props['kind'];
  };
  type MutationOwner = DocumentOwner & {
    mutation: number;
  };
  const [epoch] = useState(authenticationEpoch.value);
  const contextActive = epoch === authenticationEpoch.value;
  const ownerState = useRef({
    alive: true,
    documentGeneration: 0,
    loadGeneration: 0,
    mutationGeneration: 0,
    pendingRefresh: false,
    loadPending: false,
    workingReported: false,
    mutationOwner: undefined as MutationOwner | undefined,
    path: props.path,
    kind: props.kind,
    revision: props.revision,
    locale: locale.value,
  }).current;
  function sessionCurrent() {
    return epoch === authenticationEpoch.value;
  }
  function documentOwner(): DocumentOwner {
    return {
      generation: ownerState.documentGeneration,
      path: props.path,
      kind: props.kind,
    };
  }
  function documentCurrent(owner: DocumentOwner) {
    return (
      ownerState.alive &&
      sessionCurrent() &&
      owner.generation === ownerState.documentGeneration &&
      owner.path === props.path &&
      owner.kind === props.kind
    );
  }
  function mutationCurrent(owner: MutationOwner) {
    return ownerState.mutationOwner === owner && documentCurrent(owner);
  }
  function releaseMutation(owner: MutationOwner) {
    if (!mutationCurrent(owner)) return;
    ownerState.mutationOwner = undefined;
    const notify = ownerState.workingReported;
    ownerState.workingReported = false;
    setPreparing(false);
    // Clear ownership before notifying a synchronously updating parent.
    if (notify) props.onWorking?.(false);
  }
  function resetDocument() {
    setItems([]);
    setLanguages(undefined);
    setCapabilities({
      enabled: false,
    });
    setAdding(false);
    setTargetLanguage('');
    setLoadError('');
    setTranslationError('');
  }
  const language = languages
    ? translationLocation(props.path, languages.defaultLanguage, languages).sourceLanguage
    : '';
  function targetPath(language: string) {
    return languages ? translationLocation(props.path, language, languages).path : '';
  }
  function exists(language: string) {
    return items.some((item) => item.path === targetPath(language));
  }
  const hasMissingVersion = languages?.languages.some((target) => target !== language && !exists(target));
  const missingLanguages =
    languages?.languages.filter((target) => target !== language && !exists(target)) || [];
  const blocked =
    !contextActive || props.dirty || props.busy || !props.revision || loading || preparing || !!error;
  async function load(refresh = false) {
    if (!ownerState.alive || !sessionCurrent()) return;
    const owner = documentOwner();
    const request = ++ownerState.loadGeneration;
    const requestLocale = locale.value;
    const requestRevision = props.revision;
    const isCurrent = () =>
      request === ownerState.loadGeneration &&
      documentCurrent(owner) &&
      requestLocale === locale.value &&
      requestRevision === ownerState.revision;
    ownerState.loadPending = true;
    // A replacement inherits the forced read until its entire group settles.
    ownerState.pendingRefresh = ownerState.pendingRefresh || refresh;
    setFocusedLanguage('');
    setLoading(true);
    setLoadError('');
    try {
      const [content, config, ai] = await Promise.all([
        api<ArticleSummary[]>('/content' + (ownerState.pendingRefresh ? '?refresh=1' : '')),
        api<ContentLanguages>('/content-languages'),
        api<TranslationCapabilities>('/translation/config').catch((error) => {
          if (props.manageVersions)
            return {
              enabled: false,
            };
          throw error;
        }),
      ]);
      if (!isCurrent()) return;
      setItems(content.filter((item) => item.kind === owner.kind));
      setLanguages(config);
      setCapabilities(ai);
    } catch (e) {
      if (isCurrent()) setLoadError(errorMessage(e));
    } finally {
      if (isCurrent()) {
        ownerState.loadPending = false;
        ownerState.pendingRefresh = false;
        setLoading(false);
      }
    }
  }
  function retryLoad() {
    if (!ownerState.alive || !sessionCurrent()) return;
    // Retry acknowledges a settled POST error, but never retries the POST.
    if (!ownerState.mutationOwner) setTranslationError('');
    void load(true);
  }
  async function translate(language: string, ai = false) {
    if (!ownerState.alive || !sessionCurrent() || blocked || !languages) return;
    const path = targetPath(language);
    if (items.some((item) => item.path === path)) {
      props.onOpen?.(path);
      return;
    }
    const owner: MutationOwner = {
      ...documentOwner(),
      mutation: ++ownerState.mutationGeneration,
    };
    const revision = props.revision;
    ownerState.mutationOwner = owner;
    setPreparing(true);
    setTranslationError('');
    ownerState.workingReported = true;
    try {
      props.onWorking?.(true);
      // Parent notifications can synchronously replace the editing context.
      if (!mutationCurrent(owner)) return;
      const result = await api<TranslationResult>(ai ? '/translation' : '/translation/manual', 'POST', {
        path: owner.path,
        revision,
        language,
      });
      if (!mutationCurrent(owner)) return;
      releaseMutation(owner);
      if (
        documentCurrent(owner) &&
        owner.mutation === ownerState.mutationGeneration &&
        !ownerState.mutationOwner
      )
        props.onOpen?.(result.path);
    } catch (e) {
      if (mutationCurrent(owner)) setTranslationError(errorMessage(e));
    } finally {
      releaseMutation(owner);
    }
  }
  function invalidateDocument() {
    ownerState.documentGeneration++;
    ownerState.loadGeneration++;
    ownerState.mutationGeneration++;
    ownerState.loadPending = false;
    ownerState.pendingRefresh = false;
    ownerState.mutationOwner = undefined;
    const notify = ownerState.workingReported;
    ownerState.workingReported = false;
    setPreparing(false);
    resetDocument();
    setLoading(false);
    // Retire the old owner before the parent can install a new one.
    if (notify) props.onWorking?.(false);
  }
  useLayoutEffect(() => {
    if (!missingLanguages.includes(targetLanguage)) setTargetLanguage(missingLanguages[0] || '');
  }, [missingLanguages, targetLanguage]);
  useLayoutEffect(() => {
    ownerState.alive = true;
    void load();
    return () => {
      ownerState.alive = false;
      ownerState.documentGeneration++;
      ownerState.loadGeneration++;
      ownerState.mutationGeneration++;
      ownerState.mutationOwner = undefined;
      if (ownerState.workingReported) {
        ownerState.workingReported = false;
        props.onWorking?.(false);
      }
    };
  }, []);
  useLayoutEffect(() => {
    if (!contextActive) {
      invalidateDocument();
      return;
    }
    const changed = ownerState.path !== props.path || ownerState.kind !== props.kind;
    const refresh =
      ownerState.revision !== props.revision ||
      (ownerState.locale !== locale.value && ownerState.loadPending);
    Object.assign(ownerState, {
      path: props.path,
      kind: props.kind,
      revision: props.revision,
      locale: locale.value,
    });
    if (changed) invalidateDocument();
    if (changed || refresh) void load();
  }, [contextActive, props.path, props.kind, props.revision, locale.value]);
  return (
    <section aria-label={t('语言版本')} className="language-versions">
      {loading ? (
        <LoadingState label="正在读取内容…" layout="language" />
      ) : (
        <div className="language-version-bar">
          <span className="sr-only">{t('语言版本')}</span>
          {props.switchMenu && language ? (
            <label className="language-select">
              <span className="sr-only">{t('切换语言')}</span>
              <select
                value={language}
                disabled={blocked}
                onChange={(event) => {
                  void translate(event.currentTarget.value);
                }}
              >
                {languages?.languages
                  .filter((code) => code === language || exists(code))
                  .map((code) => (
                    <option key={code} value={code}>
                      {languageName(code)}
                    </option>
                  ))}
              </select>
            </label>
          ) : null}
          <div
            role="tablist"
            onBlur={(event) => {
              if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null))
                setFocusedLanguage('');
            }}
            aria-label={t('语言版本')}
            className="language-version-tabs"
            onKeyDown={(event) => {
              const { key, altKey, ctrlKey, metaKey, shiftKey } = event;
              if (altKey || ctrlKey || metaKey || shiftKey) return;
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return;
              const tabs = [
                ...(event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>(
                  'button:not(:disabled)',
                ),
              ];
              const index = tabs.indexOf(event.target as HTMLButtonElement);
              if (index < 0) return;
              event.preventDefault();
              const next =
                key === 'Home'
                  ? 0
                  : key === 'End'
                    ? tabs.length - 1
                    : (index + (key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
              tabs[next].focus();
            }}
          >
            {(languages?.languages.filter((value) => value === language || exists(value)) ?? []).map(
              (target) => (
                <button
                  key={target}
                  role="tab"
                  tabIndex={target === ((!blocked && focusedLanguage) || language) ? 0 : -1}
                  onFocus={() => {
                    setFocusedLanguage(target);
                  }}
                  aria-selected={target === language}
                  disabled={target !== language && blocked}
                  className={classes({
                    active: target === language,
                  })}
                  onClick={() => {
                    target !== language && translate(target);
                  }}
                >
                  {languageName(target)}
                </button>
              ),
            )}
          </div>
          {!props.manageVersions && hasMissingVersion ? (
            <Action
              className="language-add-toggle"
              tone="quiet"
              icon={adding ? 'minus' : 'plus'}
              disabled={blocked}
              aria-expanded={adding}
              onClick={() => setAdding(!adding)}
            >
              {t('添加语言')}
            </Action>
          ) : null}
          {props.dirty || !props.revision ? (
            <span className="muted small">{t('保存后可添加或切换语言。')}</span>
          ) : null}
        </div>
      )}
      {error ? (
        <ErrorNotice source="LocalizedContentContext" message={error}>
          {' '}
          <Action tone="quiet"
            className="text-button"
            onClick={() => {
              retryLoad();
            }}
          >
            {t('重试')}
          </Action>
        </ErrorNotice>
      ) : null}
      {(props.manageVersions || adding) && hasMissingVersion ? (
        <div className="language-version-create">
          <div className="row">
            <label className="field language-target">
              <span>{t('目标语言')}</span>
              <select
                value={targetLanguage ?? ''}
                disabled={blocked}
                onChange={($event) => {
                  setTargetLanguage($event.currentTarget.value);
                }}
              >
                {missingLanguages.map((target) => (
                  <option key={target} value={target}>
                    {languageName(target)}
                  </option>
                ))}
              </select>
            </label>
            <Action
              disabled={blocked || !targetLanguage}
              className="secondary"
              onClick={() => {
                translate(targetLanguage);
              }}
            >
              {t('创建译文')}
            </Action>
            <Action tone="primary"
              disabled={blocked || !capabilities.enabled || !targetLanguage}
              className="primary"
              onClick={() => {
                translate(targetLanguage, true);
              }}
            >
              {t('AI 翻译')}
            </Action>
          </div>
          {preparing ? (
            <p role="status" className="notice">
              {t('正在生成译文，请稍候…')}
            </p>
          ) : (
            <p className="muted small">{t('手动译文会复制原文为草稿，请翻译后发布。')}</p>
          )}
          {!capabilities.enabled ? (
            <details className="translation-setup">
              <ContentGroupSummary>{t('AI 翻译未配置')}</ContentGroupSummary>
              <p className="muted small">
                {t(
                  'AI 翻译未配置。请在服务端设置 STUDIO_AI_BASE_URL、STUDIO_AI_MODEL 和 STUDIO_AI_API_KEY，然后重启。',
                )}
              </p>
            </details>
          ) : (
            <p className="muted small">
              {t('生成时会将已保存的标题、摘要和正文发送给配置的 AI 服务。译文存为草稿，审核后才可发布。')}
            </p>
          )}
        </div>
      ) : null}
      {languages?.languages.length === 1 ? (
        <p className="muted small">{t('在站点配置中添加语言后，可在这里创建译文。')}</p>
      ) : null}
    </section>
  );
}
