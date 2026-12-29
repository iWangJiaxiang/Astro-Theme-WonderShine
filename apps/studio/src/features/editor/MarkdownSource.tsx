import { IconButton } from '@radix-ui/themes';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useContentHeight } from './useContentHeight';
import { useTranslation } from '../../i18n';
import { Action } from '../../components/design/Controls';
import { ImageAction } from '../../components/design/EditorControls';
import Modal from '../../components/Modal';
import Icon from '../../components/Icon';
import styles from './MarkdownSource.module.css';

type Props = {
  attach(field: HTMLTextAreaElement | null): void;
  value: string;
  embedded?: boolean;
  label: string;
  placeholder: string;
  busy: boolean;
  onChange(value: string): void;
  attachPhotos?: boolean;
  onImage(files?: File[]): void;
};

const formats = [
  ['bold', '加粗', '**', '**'],
  ['italic', '斜体', '_', '_'],
  ['heading', '二级标题', '## ', ''],
  ['list', '无序列表', '- ', ''],
  ['link', '插入链接', '[', '](https://)'],
] as const;

function revealFormattedLine(field: HTMLTextAreaElement, toolbar: HTMLDivElement | null) {
  if (!toolbar?.offsetHeight || document.activeElement !== field) return;
  const visibleBottom = toolbar.getBoundingClientRect().top - 10;
  const bounds = field.getBoundingClientRect();
  if (bounds.bottom <= visibleBottom) return;

  // Textareas do not expose a caret rectangle. Measure just the prefix with the
  // same wrapping and fonts, without touching the live value or its undo stack.
  const prefix = field.cloneNode(false) as HTMLTextAreaElement;
  prefix.value = field.value.slice(0, field.selectionEnd);
  prefix.style.cssText = 'position:fixed;visibility:hidden;height:0;min-height:0';
  prefix.style.width = bounds.width + 'px';
  field.after(prefix);
  const lineBottom = prefix.scrollHeight - parseFloat(getComputedStyle(prefix).paddingBottom);
  prefix.remove();
  const overlap = bounds.top + field.clientTop + lineBottom - field.scrollTop - visibleBottom;
  if (overlap > 0) window.scrollBy({ top: Math.ceil(overlap), behavior: 'instant' });
}

export function MarkdownSource({ attach, value, embedded, label, placeholder, busy, attachPhotos, onChange, onImage }: Props) {
  const t = useTranslation();
  const composing = useRef(false);
  const source = useRef<HTMLTextAreaElement | null>(null);
  const toolbar = useRef<HTMLDivElement | null>(null);
  const connect = useCallback((field: HTMLTextAreaElement | null) => {
    source.current = field;
    attach(field);
  }, [attach]);

  const [fullscreen, setFullscreen] = useState(false);
  const selection = useRef<{ start: number; end: number; scrollTop: number } | null>(null);

  function toggleFullscreen() {
    const field = source.current;
    if (!field || composing.current) return;
    selection.current = {
      start: field.selectionStart,
      end: field.selectionEnd,
      scrollTop: field.scrollTop,
    };
    setFullscreen(!fullscreen);
  }

  useContentHeight(source, value, fullscreen);

  useLayoutEffect(() => {
    const field = source.current;
    const saved = selection.current;
    if (!field || !saved) return;
    if (!fullscreen) field.focus({ preventScroll: true });
    field.setSelectionRange(saved.start, saved.end);
    field.scrollTop = saved.scrollTop;
    selection.current = null;
  }, [fullscreen]);

  function format(prefix: string, suffix: string) {
    const field = source.current;
    if (!field || composing.current) return;
    field.focus({ preventScroll: true });
    const { selectionStart: start, selectionEnd: end, value } = field;
    const selected = value.slice(start, end);
    if (!suffix && start && value[start - 1] !== '\n') prefix = '\n' + prefix;
    const replacement = prefix + selected + suffix;
    // WebKit and Chromium can add an insertText edit to the native undo stack.
    if (!document.execCommand?.('insertText', false, replacement)) {
      field.setRangeText(replacement, start, end);
      onChange(field.value);
    }
    if (prefix === '[' && selected) field.setSelectionRange(end + 3, end + 11);
    else field.setSelectionRange(start + prefix.length, end + prefix.length);

    // A toolbar edit can add a line without triggering native caret scrolling.
    if (!fullscreen) requestAnimationFrame(() => revealFormattedLine(field, toolbar.current));
  }

  const writing = <div className={styles.writing}>
    <textarea
      ref={connect}
      value={value}
      aria-label={label}
      placeholder={placeholder}
      spellCheck={false}
      className="markdown-source"
      onPointerDown={(event) => {
        event.currentTarget.dataset.pointerFocus = '';
      }}
      onBlur={(event) => {
        delete event.currentTarget.dataset.pointerFocus;
      }}
      onCompositionStart={() => { composing.current = true; }}
      onCompositionEnd={() => { composing.current = false; }}
      onInput={event => onChange(event.currentTarget.value)}
    />
    <div ref={toolbar} className={styles.tools} role="group" aria-label={t('Markdown 格式')}
      onPointerDown={event => event.preventDefault()}>
      {formats.map(([icon, title, prefix, suffix]) =>
        <IconButton data-format={icon} key={icon} type="button" color="gray" variant="ghost"
          aria-label={t(title)} onClick={() => format(prefix, suffix)}>
          <Icon name={icon} size={19} />
        </IconButton>)}
      <ImageAction mode="source" keyboard busy={busy} attachPhotos={attachPhotos} onImage={onImage} />
      <IconButton data-dismiss-keyboard type="button" variant="ghost" aria-label={t('收起键盘')}
        onClick={event => { source.current?.blur(); event.currentTarget.blur(); }}>
        <Icon name="keyboardHide" size={19} />
      </IconButton>
    </div>
  </div>;

  if (!embedded) return writing;
  if (fullscreen) {
    return (
      <Modal className={styles.fullscreen} label={label} initialFocus="textarea" onCancel={toggleFullscreen}>
        <header>
          <strong>{label}</strong>
          <Action tone="quiet" icon="minimize" onClick={toggleFullscreen}>{t('退出全屏')}</Action>
        </header>
        {writing}
      </Modal>
    );
  }
  return (
    <div className={styles.compact}>
      <Action
        tone="quiet"
        icon="maximize"
        className={styles.expand}
        aria-label={t('全屏编辑')}
        title={t('全屏编辑')}
        aria-haspopup="dialog"
        onClick={toggleFullscreen}
      />
      {writing}
    </div>
  );
}
