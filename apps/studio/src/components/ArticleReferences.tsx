import { Dialog } from './glass/dialog';
import { Action } from './design/Controls';
import { ContentStatus } from './design/StatusBadge';
import { ErrorNotice } from './ErrorNotice';
import type { ArticleSummary, Json } from '../../shared/types';
import type { Choice } from '../../shared/choices';
import { languageName, useTranslation } from '../i18n';
import type { DetailReference } from '../thread-detail';
import { followChoiceChange } from '../choice-focus';
import { createBusinessModal } from '../modal-layer';
import { classes, preventSearchSubmit } from '../ui';
import { useState, useLayoutEffect, useRef, useId, Fragment } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon';
type Props = {
  onChange?(value: Json): void;
  value: Json | undefined;
  items: ArticleSummary[];
  details?: DetailReference[];
  tags?: Choice[];
  language: string;
  defaultLanguage?: string;
  timeZone?: string;
  disabled?: boolean;
  compact?: boolean;
};
export default function ArticleReferences(props: Props) {
  const t = useTranslation();
  type Reference =
    | {
        kind: 'internal';
        path: string;
      }
    | {
        kind: 'external';
        url: string;
        title: string;
      };
  const id = useId(),
    dialog = useRef<HTMLDialogElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    chips = useRef<HTMLUListElement>(null);
  const [opened, setOpened] = useState(false),
    [mode, setMode] = useState<'internal' | 'external'>('internal'),
    [search, setSearch] = useState(''),
    [selected, setSelected] = useState(''),
    [url, setUrl] = useState(''),
    [title, setTitle] = useState(''),
    [error, setError] = useState('');
  const references = Array.isArray(props.value) ? (props.value as Reference[]) : [];
  const details = props.details ?? [];
  const key = (item: ArticleSummary) => (item.translationKey || item.path).replace(/^content\//, '');
  const articles = (() => {
    const grouped = new Map<string, ArticleSummary>();
    for (const item of props.items.filter(
      (item) =>
        (item.kind === 'article' ||
          (item.kind === 'collection' && !item.path.startsWith('content/collections/album/'))) &&
        !/\/_index(?:\.[^.]+)?\.md$/.test(item.path) &&
        !item.error,
    )) {
      const current = grouped.get(key(item));
      if (!current || item.lang === props.language ||
        (current.lang !== props.language && item.lang === props.defaultLanguage)) grouped.set(key(item), item);
    }
    return [...grouped.values()].sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
  })();
  const linkedArticles = new Set(
    references.flatMap((reference) => (reference.kind === 'internal' ? [reference.path] : [])),
  );
  const query = search.trim().toLowerCase();
  const tagNames = new Map(props.tags?.map((tag) => [tag.value, tag.label]));
  const filtered = articles.filter((item) => {
    if (!query) return true;
    const names = item.tags.map((tag) => tagNames.get(tag));
    return [item.title, item.path, ...item.tags, ...names].some((text) => text?.toLowerCase().includes(query));
  });
  const visibleChoice = filtered.find((item) => key(item) === selected && !linkedArticles.has(key(item)));
  function label(reference: Reference) {
    return reference.kind === 'external'
      ? reference.title || reference.url
      : articles.find((item) => key(item) === reference.path)?.title || reference.path;
  }
  const unavailable = !!props.disabled || references.length >= 12;
  const modal = useRef<ReturnType<typeof createBusinessModal> | null>(null);
  function open() {
    if (unavailable) return;
    setSearch('');
    setSelected('');
    setUrl('');
    setTitle('');
    setError('');
    setOpened(true);
  }
  function close() {
    modal.current?.close();
    setOpened(false);
    trigger.current?.focus();
  }
  function add() {
    if (unavailable) return;
    let reference: Reference;
    if (mode === 'internal') {
      if (!visibleChoice) return;
      reference = {
        kind: 'internal',
        path: selected,
      };
    } else {
      try {
        const parsed = new URL(url.trim());
        if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password)
          throw new Error();
        reference = {
          kind: 'external',
          url: parsed.href,
          title: title.trim() || parsed.hostname,
        };
      } catch {
        setError('请输入有效的 http 或 https 文章地址');
        return;
      }
    }
    if (
      reference.kind === 'external' &&
      references.some((item) => item.kind === 'external' && item.url === reference.url)
    ) {
      setError('已添加此引用');
      return;
    }
    const fillsList = references.length === 11;
    props.onChange?.([...references, reference]);
    close();
    if (fillsList && trigger.current)
      followChoiceChange(trigger.current, () =>
        chips.current?.querySelector<HTMLButtonElement>('li:last-child button'),
      );
  }
  useLayoutEffect(() => {
    if (!opened) return;
    if (unavailable) {
      close();
      return;
    }
    const instance = createBusinessModal(
      () => dialog.current,
      () => !!dialog.current,
    );
    modal.current = instance;
    instance.open();
    return () => {
      instance.dispose();
      modal.current = null;
    };
  }, [opened, unavailable]);
  return (
    <div
      className={classes('article-references', {
        'reference-compact': props.compact,
      })}
    >
      <div className="reference-heading">
        {!props.compact && <strong>{t('引用文章')}</strong>}
        <Action tone="quiet"
          ref={trigger}
          disabled={unavailable}
          aria-haspopup="dialog"
          aria-expanded={opened}
          className="text-button"
          onClick={() => {
            open();
          }}
        >
          <Icon name={props.compact ? 'link' : 'plus'} size={16} />
          {t(props.compact ? '引用' : '添加引用')}
        </Action>
        {references.length ? (
          <span className="muted small">
            {references.length}
            {' / 12'}
          </span>
        ) : null}
      </div>
      {references.length ? (
        <ul ref={chips} className="reference-chips">
          {references.map((reference, index) => (
            <li key={index}>
              <span className="badge">{t(reference.kind === 'internal' ? '本站' : '外部')}</span>
              <span>
                {label(reference)}
                {details[index]?.publicationNote && <small className="reference-note">{t(details[index].publicationNote)}</small>}
              </span>
              <Action tone="quiet"
                disabled={props.disabled}
                aria-label={t('移除引用：{title}', {
                  title: label(reference),
                })}
                className="text-button"
                onClick={($event) => {
                  followChoiceChange(
                    $event.currentTarget as HTMLButtonElement,
                    () =>
                      chips.current?.querySelectorAll('button')[index] ??
                      chips.current?.querySelector<HTMLButtonElement>('li:last-child button') ??
                      trigger.current,
                  );
                  props.onChange?.(references.filter((_, i) => i !== index));
                }}
              >
                {'×'}
              </Action>
            </li>
          ))}
        </ul>
      ) : null}
      {createPortal(
        <Fragment>
          {opened ? (
            <Dialog
              ref={dialog}
              aria-labelledby={`${id}-title`}
              className="selection-dialog reference-dialog"
              onCancel={($event) => {
                $event.preventDefault();
                close();
              }}
              onClick={($event) => {
                $event.target === dialog.current && close();
              }}
            >
              <form
                className="selection-panel"
                onSubmit={($event) => {
                  $event.preventDefault();
                  add();
                }}
              >
                <div className="card-heading">
                  <h2 id={`${id}-title`}>{t('引用文章')}</h2>
                  <Action tone="quiet"
                    type="button"
                    className="text-button"
                    onClick={() => {
                      close();
                    }}
                  >
                    {t('取消')}
                  </Action>
                </div>
                <div className="editor-tabs">
                  <button
                    type="button"
                    aria-pressed={mode === 'internal'}
                    className={classes({
                      active: mode === 'internal',
                    })}
                    onClick={() => {
                      setMode('internal');
                    }}
                  >
                    {t('本站文章')}
                  </button>
                  <button
                    type="button"
                    aria-pressed={mode === 'external'}
                    className={classes({
                      active: mode === 'external',
                    })}
                    onClick={() => {
                      setMode('external');
                    }}
                  >
                    {t('外部文章')}
                  </button>
                </div>
                {mode === 'internal' ? (
                  <Fragment>
                    <label className="field selection-search">
                      <span>{t('搜索文章')}</span>
                      <input
                        value={search ?? ''}
                        type="search"
                        placeholder={t('搜索标题、标签或文件位置…')}
                        onKeyDown={preventSearchSubmit}
                        onInput={($event) => {
                          setSearch(($event.target as HTMLInputElement).value);
                        }}
                      />
                    </label>
                    <div className="selection-results reference-results">
                      <fieldset aria-label={t('本站文章')} className="selection-result-options radio-options">
                        {filtered.map((item) => (
                          <label
                            key={key(item)}
                            className={classes('choice-tile', {
                              selected: item === visibleChoice,
                            })}
                          >
                            <input
                              checked={item === visibleChoice}
                              type="radio"
                              disabled={linkedArticles.has(key(item))}
                              name="reference-article"
                              value={key(item)}
                              onChange={($event) => {
                                setSelected(($event.target as HTMLInputElement).value);
                              }}
                            />
                            <span>
                              <strong>{item.title}</strong>
                              <small>
                                {linkedArticles.has(key(item)) ? t('已添加此引用') + ' ' : ''}
                                {languageName(item.lang)} <ContentStatus timeZone={props.timeZone} item={item} />
                                {item.lang !== props.language ? (
                                  <Fragment>
                                    {' '}
                                    {t('缺少 {language} 译文', {
                                      language: languageName(props.language),
                                    })}
                                  </Fragment>
                                ) : null}
                              </small>
                            </span>
                          </label>
                        ))}
                        {!filtered.length ? <p className="muted">{t('没有找到匹配内容')}</p> : null}
                      </fieldset>
                    </div>
                  </Fragment>
                ) : (
                  <div className="external-reference-fields">
                    <label className="field field-inline">
                      <span>{t('文章地址')}</span>
                      <input
                        value={url ?? ''}
                        type="url"
                        required
                        placeholder="https://example.com/article"
                        onInput={($event) => {
                          setError('');
                          setUrl(($event.target as HTMLInputElement).value);
                        }}
                      />
                    </label>
                    <label className="field field-inline">
                      <span>{t('标题（可选）')}</span>
                      <input
                        value={title ?? ''}
                        maxLength={300}
                        onInput={($event) => {
                          setTitle(($event.target as HTMLInputElement).value);
                        }}
                      />
                    </label>
                    {error ? <ErrorNotice source="ArticleReferences" message={error} /> : null}
                  </div>
                )}
                <div className="selection-footer">
                  {mode === 'internal' ? (
                    <small
                      className={classes('muted', {
                        'pending-choice-label': !!visibleChoice,
                      })}
                      title={visibleChoice?.title}
                    >
                      {visibleChoice
                        ? t('已选：{label}', {
                            label: visibleChoice.title,
                          })
                        : t('本站引用自动匹配内容语言；缺少公开译文时显示原文。')}
                    </small>
                  ) : null}
                  <Action type="submit" tone="primary"
                    disabled={unavailable || (mode === 'internal' ? !visibleChoice : !url.trim())}
                    className="primary"
                  >
                    {t('添加引用')}
                  </Action>
                </div>
              </form>
            </Dialog>
          ) : null}
        </Fragment>,
        document.body,
      )}
    </div>
  );
}
