import { useId, useLayoutEffect, useState } from 'react';
import { apiTransportGeneration, authenticationEpoch } from '../../api';
import { useTranslation } from '../../i18n';
import Modal from '../Modal';
import { Action } from './Controls';

type PromptOptions = {
  title: string;
  message?: string;
  input?: { label: string; value: string };
  action?: string;
  destructive?: boolean;
  dismissWhenIdle?: boolean;
  onConfirm?(value: string): void;
};

/** Keep the requested operation with the component that owns it. A workspace
 * switch or sign-in must never confirm an old action in a different session. */
export function useStudioPrompt() {
  const t = useTranslation();
  const titleId = useId();
  const [pending, setPending] = useState<PromptOptions | null>(null);
  const authentication = authenticationEpoch.value;
  const transport = apiTransportGeneration.value;
  useLayoutEffect(() => {
    setPending(null);
  }, [authentication, transport]);

  function close() {
    setPending(null);
  }

  function confirm() {
    close();
    if (authentication !== authenticationEpoch.value || transport !== apiTransportGeneration.value) return;
    pending?.onConfirm?.(pending.input?.value.trim() ?? '');
  }

  function confirmLeave(onConfirm: () => void, section?: string) {
    setPending({
      title: t('有未保存的更改'),
      message: section
        ? t('「{section}」尚未保存。浏览器草稿可能仅在本机或当前标签页可用，确定离开吗？', { section: t(section) })
        : t('还有未写入工作区的更改。浏览器草稿可能仅在本机或当前标签页可用，确定离开吗？'),
      action: t('仍然离开'),
      destructive: true,
      onConfirm,
    });
  }

  const input = pending?.input;
  const prompt = pending && (
    <Modal
      className="creation-modal studio-prompt"
      labelledBy={titleId}
      describedBy={pending.message ? titleId + '-message' : undefined}
      initialFocus={input ? 'input' : '.prompt-cancel'}
      onCancel={close}
    >
      <form
        className="modal"
        data-prompt={input ? 'prompt' : pending.action ? 'confirm' : 'alert'}
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!input || input.value.trim()) confirm();
        }}
      >
        <h2 id={titleId}>{pending.title}</h2>
        {pending.message && <p id={titleId + '-message'}>{pending.message}</p>}
        {input && (
          <label className="field">
            {input.label}
            <input
              required
              value={input.value}
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) =>
                setPending({
                  ...pending,
                  input: { label: input.label, value: event.currentTarget.value },
                })
              }
            />
          </label>
        )}
        <div className="row prompt-actions">
          <Action className="prompt-cancel" onClick={close}>
            {t(pending.action ? '取消' : '关闭')}
          </Action>
          {pending.action && (
            <Action
              className="prompt-confirm"
              tone={pending.destructive ? 'danger' : 'primary'}
              type="submit"
              disabled={input && !input.value.trim()}
            >
              {pending.action}
            </Action>
          )}
        </div>
      </form>
    </Modal>
  );
  return { prompt, showPrompt: setPending, confirmLeave };
}
