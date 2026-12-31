import type React from 'react';
import type { EditorDraft } from './thread-session';
import { t } from './i18n';

// Radix moves DOM focus on mouse movement, even after keyboard navigation.
// Keep the keyboard selection in place without intercepting presses or drags.
function preserveMenuFocus(event: React.PointerEvent) {
  if (event.pointerType === 'mouse' && !event.buttons) event.preventDefault();
}

export const menuItemFocus = {
  onPointerMove: preserveMenuFocus,
  onPointerLeave: preserveMenuFocus,
};

// Keep native focus and validation bubbles, but use the selected Studio language.
export function localizeValidation(event: React.SyntheticEvent) {
  const field = event.target;
  if (!(field instanceof HTMLInputElement) && !(field instanceof HTMLTextAreaElement)) return;
  if (field instanceof HTMLInputElement && !['text', 'password', 'url', 'email', 'search', 'tel'].includes(field.type)) return;
  const validity = field.validity;
  if (validity.customError) return;

  let message = '';
  if (validity.valueMissing || (validity.patternMismatch && !field.value.trim())) {
    if (field.name === 'title') message = t('请填写站点名称。');
    else if (field.name === 'author') message = t('请填写作者姓名。');
    else if (field.name === 'timezone') message = t('请输入有效的站点时区，例如 Asia/Shanghai');
    else message = t('请填写此项。');
  } else if (validity.patternMismatch) {
    message = t('请按字段下方的格式填写。');
  } else if (validity.typeMismatch && field.type === 'url') {
    message = t('请输入完整网址，例如 https://example.com。');
  } else if (validity.typeMismatch && field.type === 'email') {
    message = t('请输入有效的电子邮箱地址。');
  }
  if (!message) return;
  field.setCustomValidity(message);
  field.addEventListener('input', () => field.setCustomValidity(''), { once: true });
}

export function classes(...items: unknown[]): string {
  return items
    .flatMap((item) =>
      typeof item === 'string'
        ? [item]
        : Array.isArray(item)
          ? [classes(...item)]
          : item && typeof item === 'object'
            ? Object.entries(item)
                .filter(([, value]) => !!value)
                .map(([key]) => key)
            : [],
    )
    .filter(Boolean)
    .join(' ');
}
/** Search Enter must leave IME candidate confirmation to the input method. */
export function preventSearchSubmit(event: React.KeyboardEvent<HTMLInputElement>) {
  if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229)
    event.preventDefault();
}
export interface EditorHandle {
  flush(): void;
  hasBrowserBackup?(): boolean;
  forget(path?: string): void;
  isBusy(): boolean;
  draft(): EditorDraft | undefined;
  correctDate?(): boolean;
  open(path: string, initial?: Record<string, import('../shared/types').Json>, initialBody?: string): void;
}
