import { Action } from './design/Controls';
import { ErrorNotice } from './ErrorNotice';
import type { AiCapabilities, AiImageResult } from '../../shared/ai';
import { documentDirectory, supportsColocatedMedia } from '../../shared/media';
import { api, errorMessage } from '../api';
import { useTranslation, type Message } from '../i18n';
import { uploadMedia, media, useMediaState } from '../media-store';
import Modal from './Modal';
import { useState, useRef, useEffect, Fragment } from 'react';
type Props = {
  kind: 'summary' | 'cover';
  title: string;
  text: string;
  language: string;
  path: string;
  onClose?(): void;
  onSummary?(value: string): void;
  onCover?(field: string, value: string): void;
  onWorking?(value: boolean): void;
};
export default function AiAssistant(props: Props) {
  useMediaState();
  const t = useTranslation();
  const alive = useRef(true);
  const [capabilities, setCapabilities] = useState<AiCapabilities>(),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<Message>('');
  const [result, setResult] = useState(''),
    [image, setImage] = useState<AiImageResult>(),
    [imagePrompt, setImagePrompt] = useState('');
  const missingService = (() => {
    const config = capabilities;
    if (!config) return '';
    if (props.kind === 'cover' && !config.image) {
      return config.text ? '尚未配置 AI 图片服务，请联系管理员' : '尚未配置 AI 文本和图片服务，请联系管理员';
    }
    return config.text ? '' : '尚未配置 AI 文本服务，请联系管理员';
  })();
  const canWrite = props.kind === 'summary' || capabilities?.text || capabilities?.image;
  useEffect(() => {
    alive.current = true;
    let active = true;
    void api<AiCapabilities>('/ai/config')
      .then(
        (value) => {
          if (active) setCapabilities(value);
        },
        (cause) => {
          if (active) setError(errorMessage(cause));
        },
      )
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      alive.current = false;
      active = false;
    };
  }, []);
  function close() {
    if (busy) return;
    props.onClose?.();
  }
  async function work(fn: () => Promise<void>) {
    if (busy) return false;
    setBusy(true);
    setError('');
    props.onWorking?.(true);
    try {
      await fn();
      return true;
    } catch (e) {
      if (alive.current) setError(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
      if (alive.current) props.onWorking?.(false);
    }
  }
  function generateText() {
    return work(async () => {
      const response = await api<{
        text: string;
      }>('/ai/text', 'POST', {
        task: props.kind === 'summary' ? 'summary' : 'cover-prompt',
        title: props.title,
        text: props.text,
        language: props.language,
      });
      if (alive.current) setResult(response.text);
    });
  }
  function generateImage() {
    return work(async () => {
      const prompt = result;
      const response = await api<AiImageResult>('/ai/image', 'POST', {
        prompt,
      });
      if (alive.current) {
        setImage(response);
        setImagePrompt(prompt);
      }
    });
  }
  async function applyCover() {
    const applied = await work(async () => {
      if (!image) return;
      const bundled = supportsColocatedMedia(props.path);
      const directory = bundled ? documentDirectory(props.path).replace(/\/$/, '') : 'public/uploads';
      const bytes = Uint8Array.from(atob(image.base64), (character) => character.charCodeAt(0));
      const item = await uploadMedia(
        directory,
        `ai-cover-${crypto.randomUUID()}.${image.extension}`,
        new Blob([bytes], {
          type: image.mime,
        }),
      );
      if (alive.current) {
        props.onCover?.(
          bundled ? 'extra.cover' : 'extra.global_cover',
          bundled ? item.name : '/' + item.path.slice(7),
        );
      }
    });
    if (applied && alive.current) props.onClose?.();
  }
  return (
    <Modal
      label={t(props.kind === 'summary' ? 'AI 摘要' : 'AI 文章封面')}
      className="ai-assistant-dialog"
      onCancel={close}
      dismissOnBackdrop
    >
      <header className="card-heading">
        <div>
          <h2>{t(props.kind === 'summary' ? 'AI 摘要' : 'AI 文章封面')}</h2>
        </div>
        <Action tone="quiet"
          disabled={busy}
          className="text-button"
          onClick={() => {
            close();
          }}
        >
          {t('取消')}
        </Action>
      </header>
      <div aria-busy={busy || loading} className="ai-assistant-body">
        {loading ? (
          <p className="muted">{t('正在读取 AI 配置…')}</p>
        ) : missingService ? (
          <p className="notice" role="status">
            {t(missingService)}
          </p>
        ) : null}
        {error ? <ErrorNotice source="AiAssistant" message={error} /> : null}
        {canWrite && (
          <Fragment>
            <div className="ai-source">
              <span>{t(props.kind === 'summary' ? '根据当前正文生成' : '根据当前摘要生成')}</span>
              <strong>{props.title || t('未命名内容')}</strong>
              <p>
                {props.text.slice(0, 260)}
                {props.text.length > 260 ? '…' : ''}
              </p>
            </div>
            <div className="ai-step-heading">
              <strong>{t(props.kind === 'summary' ? '摘要预览' : '1. 图片提示词')}</strong>
              {capabilities?.text && (
                <Action
                  disabled={busy || !props.text.trim()}
                  className="secondary"
                  onClick={() => {
                    generateText();
                  }}
                >
                  {t(result ? '重新生成' : props.kind === 'summary' ? '生成摘要' : '生成提示词')}
                </Action>
              )}
            </div>
            <textarea
              value={result ?? ''}
              aria-label={t(props.kind === 'summary' ? 'AI 摘要结果' : '图片提示词')}
              disabled={busy}
              rows={props.kind === 'cover' ? 3 : 5}
              placeholder={t(
                capabilities?.text
                  ? '生成后可以直接修改，再决定是否应用。'
                  : props.kind === 'summary'
                    ? '手动输入摘要'
                    : '输入图片提示词',
              )}
              onInput={($event) => {
                setResult(($event.target as HTMLInputElement).value);
              }}
            />
          </Fragment>
        )}
        {props.kind === 'cover' && capabilities?.image ? (
          <Fragment>
            <div className="ai-step-heading">
              <strong>{t('2. 封面预览')}</strong>
              <Action
                disabled={busy || !result.trim()}
                className="secondary"
                onClick={() => {
                  generateImage();
                }}
              >
                {t(image ? '重新生成图片' : '生成图片')}
              </Action>
            </div>
            {image && (
              <div className="ai-image-preview">
                <img src={`data:${image.mime};base64,${image.base64}`} alt={t('AI 封面预览')} />
              </div>
            )}
            {image && result !== imagePrompt ? (
              <p className="muted small">{t('提示词已修改，请重新生成图片后应用。')}</p>
            ) : null}
          </Fragment>
        ) : null}
        {busy ? (
          <p role="status" className="muted">
            {t('正在处理，请稍候…')}
          </p>
        ) : null}
      </div>
      {(props.kind === 'summary' || image) && (
        <footer className="selection-footer">
          <span className="muted small">
            {t(props.kind === 'summary' ? '应用后仍需保存文章。' : '应用时保存图片到仓库；文章仍需保存。')}
          </span>
          {props.kind === 'summary' ? (
            <Action tone="primary"
              disabled={busy || !result.trim()}
              className="primary"
              onClick={() => {
                props.onSummary?.(result.trim());
                props.onClose?.();
              }}
            >
              {t('应用摘要')}
            </Action>
          ) : (
            <Action tone="primary"
              disabled={busy || !image || result !== imagePrompt}
              className="primary"
              onClick={() => {
                applyCover();
              }}
            >
              {t('保存并设为封面')}
            </Action>
          )}
        </footer>
      )}
    </Modal>
  );
}
