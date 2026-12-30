import { Glass } from './glass/glass';
import { Theme } from '@radix-ui/themes';
import { Action } from './design/Controls';
import {useTranslation} from '../i18n';
import {useSaving} from '../save-preferences';
import Icon from "./Icon";
import SaveBar from "./SaveBar";
import { ErrorNotice } from "./ErrorNotice";
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { SaveMode } from '../../shared/save';
import { rememberSaveMode, saveContext, saveModeLabel } from '../save-preferences';
import { t } from '../i18n';
import { tabStops } from '../modal-layer';
import { overlayPosition } from '../overlay-position';

type Props = {
  mode: SaveMode;
  onModeChange(mode: SaveMode): void;
  onSave(): void;
  onDownload?(): void;
  disabled?: boolean;
  busy?: boolean;
  label?: string;
  showModes?: boolean;
  dirty?: boolean;
  canInteract?(): boolean;
};
export default function SaveButton({
  mode, onModeChange, onSave, onDownload, disabled, busy, dirty, label, showModes = true, canInteract,
}: Props) {
  useTranslation();
  useSaving();
  const alive = useRef(true);
  useLayoutEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const allowed = () => alive.current && (canInteract?.() ?? true);
  const [open, setOpen] = useState(false), [error, setError] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const trigger = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const returnToSave = useRef(false);
  useEffect(() => {
    function saveShortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey) return;
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return;
      const button = saveButton.current;
      if (!button?.parentElement?.getClientRects().length) return;
      // Follow the visible save action, including its validation and confirmation flow.
      // An open dialog owns its own input, not the page behind it.
      if (button.closest('[inert], [hidden]') || document.querySelector('dialog[open], [aria-modal="true"]')) return;
      event.preventDefault();
      if (event.repeat || !dirty || open || button.disabled || button.hidden) return;
      button.click();
    }
    document.addEventListener('keydown', saveShortcut, true);
    return () => document.removeEventListener('keydown', saveShortcut, true);
  }, [dirty, open]);
  const id = useId();
  const context = saveContext.value;
  const choices: SaveMode[] = ['local', 'branch'];
  if (context.modes.includes('remote')) choices.push('remote');
  function selectMode(choice: SaveMode) {
    if (!allowed()) return false;
    onModeChange(choice);
    return allowed();
  }
  function rememberPreference() {
    if (!allowed()) return false;
    if (!canInteract) return rememberSaveMode(mode);
    const current = saveContext.value;
    if (!current.modes.includes(mode)) return false;
    try { localStorage.setItem('studio.save-default.v1:' + current.scope, mode); }
    catch { return false; }
    // Storage callbacks may synchronously retire this Settings owner.
    if (!allowed() || saveContext.value !== current) return false;
    saveContext.value = { ...current, defaultMode: mode };
    return true;
  }
  useEffect(() => {
    if (!open) return;
    const place = () => {
      if (!allowed() || !trigger.current) return;
      const rect = trigger.current.getBoundingClientRect();
      const view = window.visualViewport;
      setPosition(overlayPosition(rect,
        { height: panel.current?.offsetHeight || 200, width: panel.current?.offsetWidth || 240 },
        { left: view?.offsetLeft ?? 0, top: view?.offsetTop ?? 0, width: view?.width ?? innerWidth, height: view?.height ?? innerHeight },
      ));
    };
    const outside = (event: PointerEvent) => {
      if (allowed() && !panel.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (!allowed() || event.key !== 'Escape') return;
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus({ preventScroll: true });
    };
    place();
    if (allowed()) {
      const currentMode = panel.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]');
      currentMode?.focus({ preventScroll: true });
    }
    const focusOutside = (event: FocusEvent) => {
      if (allowed() && !panel.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('focusin', focusOutside);
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape);
    window.addEventListener('resize', place); window.addEventListener('scroll', place, true);
    window.visualViewport?.addEventListener('resize', place); window.visualViewport?.addEventListener('scroll', place);
    const observer = new ResizeObserver(place);
    if (panel.current) observer.observe(panel.current);
    return () => {
      observer.disconnect();
      document.removeEventListener('focusin', focusOutside); document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape);
      window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true);
      window.visualViewport?.removeEventListener('resize', place); window.visualViewport?.removeEventListener('scroll', place);
    };
  }, [open]);
  useEffect(() => { if (busy || !showModes) setOpen(false); }, [busy, showModes]);
  const hideSave = disabled && !dirty && !busy;
  useLayoutEffect(() => {
    if (busy || !returnToSave.current) return;
    returnToSave.current = false;
    if (document.activeElement !== document.body || document.querySelector('dialog[open]')) return;
    const target = hideSave || disabled ? trigger.current : saveButton.current;
    target?.focus({ preventScroll: true });
  });
  return <SaveBar active={!!(dirty || busy)} busy={busy}><div className="save-button">
    <Action
      tone="primary"
      type="button"
      className="primary save-button-main"
      ref={saveButton}
      aria-keyshortcuts="Control+s Meta+s"
      aria-label={busy ? undefined : label}
      data-compact-label={label && !busy ? t(saveModeLabel[mode]) : undefined}
      hidden={hideSave}
      disabled={disabled || busy}
      onClick={(event) => {
        if (!allowed()) return;
        // A shortcut should keep the caret in the editor. A focused save control
        // loses focus when disabled and can disappear altogether after success.
        returnToSave.current = document.activeElement === event.currentTarget;
        onSave();
      }}
    >
      <span className="save-icon"><Icon name={busy ? 'sync' : 'save'} size={17} /></span>
      <span className="save-label">{busy ? t('正在保存…') : label || t(saveModeLabel[mode])}</span>
    </Action>
    {showModes && (
      <Action
        tone={hideSave ? 'quiet' : 'primary'}
        type="button"
        className="primary save-button-toggle"
        ref={trigger}
        disabled={busy}
        aria-label={t('选择保存方式')}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          if (!allowed()) return;
          setError(false);
          setOpen(!open);
        }}
      >
        {!dirty && !busy && <span className="save-mode-label">{t('保存方式')}</span>}
        <Icon name="more" size={16} />
      </Action>
    )}
    {open &&
      showModes &&
      !busy &&
      createPortal(
        <Theme asChild>
          <Glass
            variant="liquid"
            id={id}
            className="save-mode-menu"
            role="dialog"
            aria-label={t('保存方式')}
            ref={panel}
            style={{ top: position.top, left: position.left }}
            onKeyDown={(event) => {
              if (
                event.key !== 'Tab' ||
                event.altKey ||
                event.ctrlKey ||
                event.metaKey ||
                event.defaultPrevented ||
                !allowed() ||
                !trigger.current
              )
                return;
              if ((event.target as HTMLElement).closest('dialog:modal')) return;
              const stops = tabStops(event.currentTarget);
              if (event.target !== (event.shiftKey ? stops[0] : stops.at(-1))) return;
              // Forward Tab continues natively from the opener. Backward Tab lands on it.
              if (event.shiftKey) event.preventDefault();
              setOpen(false);
              trigger.current.focus({ preventScroll: true });
            }}
          >
            <div
              className="radio-options"
              role="radiogroup"
              aria-label={t('保存方式')}
              onKeyDown={(event) => {
                if (
                  event.altKey ||
                  event.ctrlKey ||
                  event.metaKey ||
                  event.shiftKey ||
                  !allowed() ||
                  !panel.current ||
                  !['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)
                )
                  return;
                event.preventDefault();
                const items = [
                  ...panel.current.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)'),
                ];
                const current = items.indexOf(document.activeElement as HTMLButtonElement);
                const forward = event.key === 'ArrowDown' || event.key === 'ArrowRight';
                const direction = forward ? 1 : -1;
                let next = (current + direction + items.length) % items.length;
                if (event.key === 'Home') next = 0;
                if (event.key === 'End') next = items.length - 1;
                const target = items[next];
                if (!target) return;
                const choice = context.modes.find((value) => value === target.value);
                if (choice && selectMode(choice)) target.focus();
              }}
            >
              {choices.map((choice) => (
                <button
                  type="button"
                  key={choice}
                  role="radio"
                  value={choice}
                  tabIndex={mode === choice ? 0 : -1}
                  aria-checked={mode === choice}
                  aria-describedby={choice === 'branch' && context.modes.includes('branch') ? id + '-branch-help' : undefined}
                  disabled={!context.modes.includes(choice)}
                  title={!context.modes.includes(choice) ? t('当前连接不支持此保存方式') : undefined}
                  onClick={() => {
                    if (!selectMode(choice)) return;
                    setOpen(false);
                    trigger.current?.focus({ preventScroll: true });
                  }}
                >
                  <span>{t(saveModeLabel[choice])}</span>
                  {context.defaultMode === choice && <small>{t('默认')}</small>}
                </button>
              ))}
            </div>
            {context.modes.includes('branch') &&
              <p className="muted" id={id + '-branch-help'}>
                {t('分支保存会写入工作区，并在本地分支另存一份。提交当前分支时也可能包含这些文件。')}
              </p>}
            <button
              type="button"
              className="save-mode-default"
              disabled={mode === context.defaultMode}
              onClick={() => {
                if (!allowed()) return;
                const remembered = rememberPreference();
                if (!allowed()) return;
                if (remembered) {
                  setOpen(false);
                  trigger.current?.focus({ preventScroll: true });
                } else setError(true);
              }}
            >
              {t('将当前方式设为默认')}
            </button>
            {onDownload && (
              <button
                type="button"
                onClick={() => {
                  if (!allowed()) return;
                  setOpen(false);
                  trigger.current?.focus({ preventScroll: true });
                  onDownload();
                }}
              >
                {t('下载备份')}
              </button>
            )}
            {error && <ErrorNotice source="SaveButton" message="无法记住偏好，请检查本地存储权限" />}
          </Glass>
        </Theme>,
        document.body,
      )}
  </div></SaveBar>;
}
