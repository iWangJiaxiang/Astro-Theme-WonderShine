import { Action } from './design/Controls';
import Modal from './Modal';
import { isDeepStrictEqual } from '../../core/portable';
import { ErrorNotice } from './ErrorNotice';
import {
  dependencyUrl,
  translationLocation,
  type TranslationDependencies,
  type TranslationCapabilities,
  type TranslationResult,
} from '../../shared/translation';
import type { ArticleSummary, Json } from '../../shared/types';
import { api, errorMessage, authenticationEpoch, apiTransportGeneration, useApiState } from '../api';
import { newArticleDirectory, type ContentLanguages } from '../content-model';
import { languageName, locale, useTranslation, type Message } from '../i18n';
import { classes } from '../ui';
import { useId, useState, useRef, useLayoutEffect } from 'react';
import LoadingState from './LoadingState';
type Props = {
  path: string;
  kind: ArticleSummary['kind'];
  revision: string | null;
  currentLanguage?: string;
  initialLanguages?: ContentLanguages;
  dirty: boolean;
  settingsDirty?: boolean;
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
    [translationError, setTranslationError] = useState<Message>('');
  const [dependencies, setDependencies] = useState<TranslationDependencies>();
  const [progress, setProgress] = useState<TranslationProgress>();
  const [savedDependencies, setSavedDependencies] = useState(false);
  const translateButton = useRef<HTMLButtonElement>(null);
  const transport = apiTransportGeneration.value;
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
    setProgress(undefined);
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
  const choosingOriginal = !props.revision && props.path.startsWith(newArticleDirectory);
  const versions = languages?.languages.filter(target => choosingOriginal || target === language || exists(target)) ?? [];
  const missingLanguages =
    languages?.languages.filter((target) => target !== language && !exists(target)) || [];
  const hasMissingVersion = !choosingOriginal && missingLanguages.length > 0;
  const needsSave = props.dirty || props.settingsDirty || (!props.revision && !choosingOriginal);
  const blocked = !contextActive || needsSave || props.busy || loading || !!progress || !!error;
  const hintId = useId();
  let languageHint: string | undefined;
  if (choosingOriginal && versions.length > 1) {
    languageHint = t('写作前请选择原稿语言，保存后可添加译文。');
  } else if (needsSave && (hasMissingVersion || versions.length > 1)) {
    if (props.kind === 'page' && props.revision) {
      const section = props.settingsDirty && props.dirty
        ? t('正文与属性、页面设置')
        : t(props.settingsDirty ? '页面设置' : '正文与属性');
      languageHint = t('请先保存{section}，再切换语言。', { section });
    } else {
      languageHint = t('保存后可添加或切换语言。');
    }
  }
  const describedBy = languageHint ? hintId : undefined;

  function chooseLanguage(target: string) {
    if (!languages || blocked || target === language) return;
    // Empty originals use the same language-specific draft slots as the article list.
    // Never move typed text or overwrite a backup in another language.
    if (choosingOriginal) props.onOpen?.(targetPath(target), { draft: true });
    else void translate(target);
  }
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
      // A new original only needs the site's languages. Waiting for the library
      // or AI availability can hide that choice until the user has begun writing.
      if (choosingOriginal) {
        const config = props.initialLanguages ?? await api<ContentLanguages>('/content-languages');
        if (isCurrent()) setLanguages(config);
        return;
      }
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
  async function translate(language: string, ai = false, approved?: TranslationDependencies) {
    if (!ownerState.alive || !sessionCurrent() || blocked || !languages || !props.revision || ownerState.mutationOwner) return;
    setDependencies(undefined);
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
    const controller = ai ? new AbortController() : undefined;
    const signal = controller?.signal;
    function reportProgress(message: Message) {
      setProgress({ message, controller, started: Date.now() });
    }
    reportProgress(ai ? '正在检查关联项…' : '正在生成译文，请稍候…');
    setSavedDependencies(false);
    setTranslationError('');
    ownerState.workingReported = true;
    try {
      props.onWorking?.(true);
      // Parent notifications can synchronously replace the editing context.
      if (!mutationCurrent(owner)) return;
      const input = { path: owner.path, revision, language };
      const canContinue = () =>
        mutationCurrent(owner) && transport === apiTransportGeneration.value && revision === ownerState.revision;
      if (ai) {
        // Another editor may have changed the source or its links while the prompt was open.
        const missing = await api<TranslationDependencies>(dependencyUrl(input), 'GET', undefined, signal);
        if (!canContinue()) return;
        if (approved && !isDeepStrictEqual(approved, missing)) {
          setTranslationError('关联项已变化，请重新检查后翻译');
          return;
        }
        if (!approved && (missing.terms.length || missing.topics.length)) {
          setDependencies(missing);
          return;
        }
      }
      if (approved?.terms.length) {
        reportProgress('正在翻译并保存词条…');
        await api('/translation', 'POST', { ...input, terms: approved.terms }, signal);
        if (!canContinue()) return;
        setSavedDependencies(true);
      }
      const topics = approved?.topics ?? [];
      for (const [index, topic] of topics.entries()) {
        reportProgress({
          key: '正在翻译话题（{current}/{total}）…',
          params: { current: index + 1, total: topics.length },
        });
        await api('/translation', 'POST', { path: topic.path, revision: topic.revision, language }, signal);
        if (!canContinue()) return;
        setSavedDependencies(true);
      }
      if (ai) reportProgress('正在翻译并保存正文…');
      const result = await api<TranslationResult>(ai ? '/translation' : '/translation/manual', 'POST', input, signal);
      if (!mutationCurrent(owner)) return;
      releaseMutation(owner);
      if (
        documentCurrent(owner) &&
        owner.mutation === ownerState.mutationGeneration &&
        !ownerState.mutationOwner
      )
        props.onOpen?.(result.path);
    } catch (e) {
      if (mutationCurrent(owner)) {
        setTranslationError(signal?.aborted ? '已停止等待，请重新检查译文是否已保存。' : errorMessage(e));
      }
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
    setProgress(undefined);
    resetDocument();
    setLoading(false);
    // Retire the old owner before the parent can install a new one.
    if (notify) props.onWorking?.(false);
  }
  useLayoutEffect(() => {
    setDependencies(undefined);
  }, [props.path, props.kind, props.revision, props.dirty, targetLanguage, contextActive, transport]);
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
    <section aria-label={t('语言版本')} className="language-versions" aria-busy={loading}>
      {loading && !languages && !props.currentLanguage ? (
        <LoadingState label="正在读取内容…" layout="language" />
      ) : (
        <div className="language-version-bar" title={choosingOriginal ? undefined : languageHint}>
          {(props.manageVersions || choosingOriginal) && <span>{t('内容语言')}</span>}
          {(props.switchMenu || choosingOriginal) && language && versions.length > 1 ? (
            <label className="language-select">
              <span className="sr-only">{t('切换语言')}</span>
              <select
                value={language}
                aria-describedby={describedBy}
                disabled={blocked}
                onChange={(event) => {
                  chooseLanguage(event.currentTarget.value);
                }}
              >
                {versions.map((code) => (
                  <option key={code} value={code}>
                    {languageName(code)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {versions.length === 1 || (!languages && props.currentLanguage) ? (
            <strong className="language-current">{languageName(language || props.currentLanguage!)}</strong>
          ) : (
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
              {versions.map(
                (target) => (
                  <button
                    key={target}
                    role="tab"
                    tabIndex={target === ((!blocked && focusedLanguage) || language) ? 0 : -1}
                    onFocus={() => {
                      setFocusedLanguage(target);
                    }}
                    aria-selected={target === language}
                    aria-describedby={describedBy}
                    disabled={target !== language && blocked}
                    className={classes({
                      active: target === language,
                    })}
                    onClick={() => {
                      chooseLanguage(target);
                    }}
                  >
                    {languageName(target)}
                  </button>
                ),
              )}
            </div>
          )}
          {!props.manageVersions && hasMissingVersion ? (
            <Action
              className="language-add-toggle"
              tone="quiet"
              icon={languageHint ? 'lock' : adding ? 'minus' : 'plus'}
              aria-describedby={describedBy}
              disabled={blocked}
              aria-expanded={adding}
              onClick={() => setAdding(!adding)}
            >
              {t('添加语言')}
            </Action>
          ) : null}
          {languageHint && (
            <span id={hintId} className={choosingOriginal ? 'muted small' : 'sr-only'}>{languageHint}</span>
          )}
        </div>
      )}
      {error ? (
        <ErrorNotice source="LocalizedContentContext" message={error} className="notice error translation-error">
          {translationError && savedDependencies && (
            <span>{t('已保存的关联项会保留。再次翻译时只处理缺失项。')}</span>
          )}
          {' '}
          <Action tone="quiet"
            className="text-button"
            onClick={() => {
              retryLoad();
            }}
          >
            {t(translationError ? '重新检查' : '重试')}
          </Action>
        </ErrorNotice>
      ) : null}
      {props.manageVersions && languages?.languages.length === 1 && (
        <p className="muted small">{t('站点仅配置了一种语言。请在 config.toml 的 languages 中添加目标语言，再创建译文。')}</p>
      )}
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
              tone={capabilities.enabled ? 'secondary' : 'primary'}
              className="secondary"
              icon="pen"
              onClick={() => {
                translate(targetLanguage);
              }}
            >
              {t('创建译文')}
            </Action>
            <Action
              ref={translateButton}
              tone={capabilities.enabled ? 'primary' : 'secondary'}
              icon="star"
              title={capabilities.enabled ? undefined : t('AI 翻译未配置')}
              disabled={blocked || !capabilities.enabled || !targetLanguage}
              className="primary"
              onClick={() => {
                translate(targetLanguage, true);
              }}
            >
              {t('AI 翻译')}
            </Action>
          </div>
          {!progress && <p className="muted small">
            {t('手动创建会复制原文并立即存为译文草稿。目标语言缺少的标签和分类会沿用原名，可在「标签与分类」中改名。')}
            {props.path.startsWith('content/collections/') && (
              <> {t('缺少上级专栏或合集译文时，系统也会为它们新建草稿，沿用标题和摘要，正文留空。')}</>
            )}
          </p>}
          {progress ? (
            <LoadingState
              layout="operation"
              label={progress.message}
              started={progress.started}
              onStop={progress.controller ? () => progress.controller?.abort() : undefined}
            />
          ) : capabilities.enabled ? (
            <p className="muted small">
              {t('生成时会将已保存的标题、摘要和正文发送给配置的 AI 服务。译文不会自动公开，校对可选。')}
            </p>
          ) : null}
        </div>
      ) : null}
      {dependencies && (
        <Modal
          className="creation-modal studio-prompt translation-dependencies"
          label={t('先翻译关联项')}
          initialFocus=".prompt-cancel"
          returnFocus={translateButton.current}
          onCancel={() => setDependencies(undefined)}
        >
          <div className="modal">
            <h2>{t('先翻译关联项')}</h2>
            <p>{t('有 {count} 项需要翻译为{language}。', {
              count: dependencies.terms.length + dependencies.topics.length,
              language: languageName(targetLanguage),
            })}</p>
            <dl tabIndex={0}>
              {[
                { label: '标签', items: dependencies.terms.filter(term => term.kind === 'tags') },
                { label: '分类', items: dependencies.terms.filter(term => term.kind === 'categories') },
                { label: '话题', items: dependencies.topics },
              ].map(({ label, items }) => items.length > 0 && (
                <div key={label}>
                  <dt>{t(label)}</dt>
                  <dd>
                    {items.map(item => (
                      <div key={item.id}>
                        {item.name} {item.name !== item.id && <small className="muted">{item.id}</small>}
                      </div>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="muted small">
              {dependencies.terms.length > 0 && t('AI 翻译的词条名称会直接写入目标语言索引。')}
              {' '}
              {t(dependencies.topics.length ? 'AI 会先翻译话题，再翻译正文。发布时可一并公开话题。' : '随后，AI 会翻译正文，译文不会自动公开。')}
            </p>
            <div className="row prompt-actions">
              <Action className="prompt-cancel" onClick={() => setDependencies(undefined)}>{t('取消')}</Action>
              <Action tone="primary" disabled={blocked} onClick={() => translate(targetLanguage, true, dependencies)}>
                {t('翻译并继续')}
              </Action>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}

type TranslationProgress = {
  message: Message;
  controller?: AbortController;
  started: number;
};
