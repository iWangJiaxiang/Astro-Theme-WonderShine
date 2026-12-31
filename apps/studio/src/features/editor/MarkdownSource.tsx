import { IconButton } from '@radix-ui/themes';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useContentHeight } from './useContentHeight';
import { useTranslation } from '../../i18n';
import { Glass } from '../../components/glass/glass';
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

function revealCaret(field: HTMLTextAreaElement, toolbar: HTMLDivElement | null) {
  if (document.activeElement !== field) return;
  const bounds = field.getBoundingClientRect();

  // Textareas do not expose a caret rectangle. Measure just the prefix with the
  // same wrapping and fonts, without touching the live value or its undo stack.
  const prefix = field.cloneNode(false) as HTMLTextAreaElement;
  const offset = field.selectionDirection === 'backward' ? field.selectionStart : field.selectionEnd;
  prefix.value = field.value.slice(0, offset);
  prefix.style.cssText = 'position:fixed;visibility:hidden;height:0;min-height:0';
  prefix.style.width = bounds.width + 'px';
  field.after(prefix);
  const style = getComputedStyle(prefix);
  const lineBottom = prefix.scrollHeight - parseFloat(style.paddingBottom);
  const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5;
  prefix.remove();
  // Fullscreen and compact editors can have different heights and line wraps.
  // Preserve the scroll position when the selected line is already visible.
  if (lineBottom + 4 > field.scrollTop + field.clientHeight) {
    field.scrollTop = lineBottom + 4 - field.clientHeight;
  } else if (lineBottom - lineHeight < field.scrollTop) {
    field.scrollTop = lineBottom - lineHeight - 4;
  }
  if (!toolbar?.offsetHeight || getComputedStyle(toolbar).position !== 'fixed') return;
  const visibleBottom = toolbar.getBoundingClientRect().top - 10;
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
  const selection = useRef<{
    start: number;
    end: number;
    direction: HTMLTextAreaElement['selectionDirection'];
    scrollTop: number;
  } | null>(null);

  function toggleFullscreen() {
    const field = source.current;
    if (!field || composing.current) return;
    selection.current = {
      start: field.selectionStart,
      end: field.selectionEnd,
      direction: field.selectionDirection,
      scrollTop: field.scrollTop,
    };
    setFullscreen(!fullscreen);
  }

  useContentHeight(source, value, fullscreen);

  useLayoutEffect(() => {
    const field = source.current;
    const tools = toolbar.current;
    if (!field || !tools) return;
    if (fullscreen) {
      // The modal opens after commit. Wait for its first layout and follow
      // changes in the writing area as the system keyboard appears.
      const observer = new ResizeObserver(() => revealCaret(field, tools));
      observer.observe(field);
      return () => observer.disconnect();
    }
    // A fixed format bar is inside the viewport, so the browser can consider
    // the caret visible while the last line is still behind the bar.
    let frame = 0;
    const scheduleReveal = () => {
      if (frame || document.activeElement !== field) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!tools.offsetHeight || field.getBoundingClientRect().bottom <= tools.getBoundingClientRect().top - 10) return;
        revealCaret(field, tools);
      });
    };
    field.addEventListener('focus', scheduleReveal);
    field.addEventListener('input', scheduleReveal);
    field.addEventListener('selectionchange', scheduleReveal);
    window.visualViewport?.addEventListener('resize', scheduleReveal);
    window.visualViewport?.addEventListener('scroll', scheduleReveal);
    return () => {
      cancelAnimationFrame(frame);
      field.removeEventListener('focus', scheduleReveal);
      field.removeEventListener('input', scheduleReveal);
      field.removeEventListener('selectionchange', scheduleReveal);
      window.visualViewport?.removeEventListener('resize', scheduleReveal);
      window.visualViewport?.removeEventListener('scroll', scheduleReveal);
    };
  }, [fullscreen]);

  useLayoutEffect(() => {
    const field = source.current;
    const saved = selection.current;
    if (!field || !saved) return;
    if (!fullscreen) field.focus({ preventScroll: true });
    field.setSelectionRange(saved.start, saved.end, saved.direction);
    field.scrollTop = saved.scrollTop;
    selection.current = null;
    const frame = requestAnimationFrame(() => revealCaret(field, toolbar.current));
    return () => cancelAnimationFrame(frame);
  }, [fullscreen]);

  function dismissKeyboard() {
    // Closing the image menu can return focus to its trigger.
    const focused = document.activeElement;
    if (!(focused instanceof HTMLElement) || (focused !== source.current && !toolbar.current?.contains(focused))) return;
    focused.blur();
    if (fullscreen) return;
    // The restored dock can cover the first action below the last line.
    // Only reveal an action that is already on screen, without jumping down a long draft.
    requestAnimationFrame(() => {
      const editor = source.current?.closest('.editor-page');
      const dock = document.querySelector('.mobile-tabbar:not([hidden])');
      if (!editor || !dock || document.activeElement !== document.body) return;
      const dockTop = dock.getBoundingClientRect().top;
      const actions = editor.querySelectorAll<HTMLElement>('.list-footer .status-trigger, .composer-tools, .composer-footer');
      for (const action of actions) {
        const bounds = action.getBoundingClientRect();
        if (bounds.height && bounds.top < window.innerHeight && bounds.bottom > dockTop) {
          action.scrollIntoView({ block: 'nearest', behavior: 'instant' });
          break;
        }
      }
    });
  }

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
    requestAnimationFrame(() => revealCaret(field, toolbar.current));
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
    <Glass variant="liquid" ref={toolbar} className={styles.tools} role="group" aria-label={t('Markdown 格式')}
      onPointerDown={event => event.preventDefault()}>
      {formats.map(([icon, title, prefix, suffix]) =>
        <IconButton data-format={icon} key={icon} type="button" color="gray" variant="ghost"
          aria-label={t(title)} onClick={() => format(prefix, suffix)}>
          <Icon name={icon} size={19} />
        </IconButton>)}
      <ImageAction mode="source" keyboard busy={busy} attachPhotos={attachPhotos} onImage={onImage} />
      <IconButton data-dismiss-keyboard type="button" variant="ghost" aria-label={t('收起键盘')}
        onClick={dismissKeyboard}>
        <Icon name="keyboardHide" size={19} />
      </IconButton>
    </Glass>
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
