import { IconButton } from '@radix-ui/themes';
import { useCallback, useRef } from 'react';
import { useTranslation } from '../../i18n';
import Icon from '../../components/Icon';
import styles from './MarkdownSource.module.css';

type Props = {
  attach(field: HTMLTextAreaElement | null): void;
  value: string;
  label: string;
  placeholder: string;
  busy: boolean;
  onChange(value: string): void;
  onImage(): void;
};

const formats = [
  ['bold', '加粗', '**', '**'],
  ['italic', '斜体', '_', '_'],
  ['heading', '二级标题', '## ', ''],
  ['list', '无序列表', '- ', ''],
  ['link', '插入链接', '[', '](https://)'],
] as const;

export function MarkdownSource({ attach, value, label, placeholder, busy, onChange, onImage }: Props) {
  const t = useTranslation();
  const composing = useRef(false);
  const source = useRef<HTMLTextAreaElement | null>(null);
  const connect = useCallback((field: HTMLTextAreaElement | null) => { source.current = field; attach(field); }, [attach]);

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
  }

  return <div className={styles.writing}>
    <textarea
      ref={connect}
      value={value}
      aria-label={label}
      placeholder={placeholder}
      spellCheck={false}
      className="markdown-source"
      onCompositionStart={() => { composing.current = true; }}
      onCompositionEnd={() => { composing.current = false; }}
      onChange={event => onChange(event.currentTarget.value)}
    />
    <div className={styles.tools} role="group" aria-label={t('Markdown 格式')}
      onPointerDown={event => event.preventDefault()}>
      {formats.map(([icon, title, prefix, suffix]) =>
        <IconButton data-format={icon} key={icon} type="button" color="gray" variant="ghost"
          aria-label={t(title)} onClick={() => format(prefix, suffix)}>
          <Icon name={icon} size={19} />
        </IconButton>)}
      <IconButton type="button" color="gray" variant="ghost" disabled={busy}
        aria-label={t('从仓库选择图片插入正文')} onClick={onImage}>
        <Icon name="image" size={19} />
      </IconButton>
      <IconButton data-dismiss-keyboard type="button" variant="ghost" aria-label={t('收起键盘')}
        onClick={event => { source.current?.blur(); event.currentTarget.blur(); }}>
        <Icon name="keyboardHide" size={19} />
      </IconButton>
    </div>
  </div>;
}
