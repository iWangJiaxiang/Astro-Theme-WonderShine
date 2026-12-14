import { ErrorNotice } from './ErrorNotice';
import type { AiCapabilities, AiImageResult } from '../../shared/ai';
import { documentDirectory, supportsColocatedMedia } from '../../shared/media';
import { api, errorMessage } from '../api';
import { t, type Message } from '../i18n';
import { uploadMedia } from '../media-store';
import { createBusinessModal } from '../modal-layer';
import { component, domRef, Fragment, portal, type StudioComponent } from '../react-component';
import { computed, onBeforeUnmount, onMounted, ref } from '../reactivity';
type Props = {
  kind: 'summary' | 'cover';
  title: string;
  text: string;
  language: string;
  path: string;
};
type Events = {
  close: [];
  summary: [value: string];
  cover: [field: string, value: string];
  working: [value: boolean];
};
const AiAssistant: StudioComponent<Props, Events> = component<Props, Events>(
  'AiAssistant',
  (props, emit, expose) => {
    const dialog = ref<HTMLDialogElement>(),
      capabilities = ref<AiCapabilities>(),
      loading = ref(true),
      busy = ref(false),
      error = ref<Message>('');
    const result = ref(''),
      image = ref<AiImageResult>(),
      imagePrompt = ref('');
    const missingService = computed(() => {
      const config = capabilities.value;
      if (!config) return '';
      if (props.kind === 'cover' && !config.image) {
        return config.text
          ? '尚未配置 AI 图片服务，请联系管理员'
          : '尚未配置 AI 文本和图片服务，请联系管理员';
      }
      return config.text ? '' : '尚未配置 AI 文本服务，请联系管理员';
    });
    const canWrite = computed(
      () => props.kind === 'summary' || capabilities.value?.text || capabilities.value?.image,
    );
    const previousFocus = document.activeElement as HTMLElement | null;
    let alive = true,
      wantsOpen = true;
    const modal = createBusinessModal(
      () => dialog.value,
      () => alive && wantsOpen,
    );
    onMounted(async () => {
      modal.open();
      try {
        capabilities.value = await api<AiCapabilities>('/ai/config');
      } catch (e) {
        error.value = errorMessage(e);
      } finally {
        loading.value = false;
      }
    });
    onBeforeUnmount(() => {
      alive = false;
      modal.dispose();
      if (previousFocus?.isConnected) previousFocus.focus();
    });
    function close() {
      if (busy.value) return;
      wantsOpen = false;
      modal.close();
      emit('close');
    }
    async function work(fn: () => Promise<void>) {
      if (busy.value) return false;
      busy.value = true;
      error.value = '';
      emit('working', true);
      try {
        await fn();
        return true;
      } catch (e) {
        if (alive) error.value = errorMessage(e);
        return false;
      } finally {
        busy.value = false;
        emit('working', false);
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
        if (alive) result.value = response.text;
      });
    }
    function generateImage() {
      return work(async () => {
        const prompt = result.value;
        const response = await api<AiImageResult>('/ai/image', 'POST', {
          prompt,
        });
        if (alive) {
          image.value = response;
          imagePrompt.value = prompt;
        }
      });
    }
    async function applyCover() {
      const applied = await work(async () => {
        if (!image.value) return;
        const bundled = supportsColocatedMedia(props.path);
        const directory = bundled ? documentDirectory(props.path).replace(/\/$/, '') : 'public/uploads';
        const bytes = Uint8Array.from(atob(image.value.base64), (character) => character.charCodeAt(0));
        const item = await uploadMedia(
          directory,
          `ai-cover-${crypto.randomUUID()}.${image.value.extension}`,
          new Blob([bytes], {
            type: image.value.mime,
          }),
        );
        if (alive) {
          emit(
            'cover',
            bundled ? 'extra.cover' : 'extra.global_cover',
            bundled ? item.name : '/' + item.path.slice(7),
          );
        }
      });
      if (applied && alive) emit('close');
    }
    return () =>
      portal(
        <Fragment>
          <dialog
            ref={domRef(dialog)}
            aria-label={t(props.kind === 'summary' ? 'AI 摘要' : 'AI 文章封面')}
            className="ai-assistant-dialog"
            onCancel={($event) => {
              $event.preventDefault();
              close();
            }}
            onClick={($event) => {
              $event.target === dialog.value && close();
            }}
          >
            <header className="card-heading">
              <div>
                <h2>{t(props.kind === 'summary' ? 'AI 摘要' : 'AI 文章封面')}</h2>
              </div>
              <button
                disabled={busy.value}
                className="text-button"
                onClick={() => {
                  close();
                }}
              >
                {t('取消')}
              </button>
            </header>
            <div aria-busy={busy.value || loading.value} className="ai-assistant-body">
              {loading.value ? (
                <p className="muted">{t('正在读取 AI 配置…')}</p>
              ) : missingService.value ? (
                <p className="notice" role="status">
                  {t(missingService.value)}
                </p>
              ) : null}
              {error.value ? <ErrorNotice source="AiAssistant" message={error.value} /> : null}
              {canWrite.value && (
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
                    {capabilities.value?.text && (
                      <button
                        disabled={busy.value || !props.text.trim()}
                        className="secondary"
                        onClick={() => {
                          generateText();
                        }}
                      >
                        {t(result.value ? '重新生成' : props.kind === 'summary' ? '生成摘要' : '生成提示词')}
                      </button>
                    )}
                  </div>
                  <textarea
                    value={result.value ?? ''}
                    aria-label={t(props.kind === 'summary' ? 'AI 摘要结果' : '图片提示词')}
                    disabled={busy.value}
                    rows={props.kind === 'cover' ? 3 : 5}
                    placeholder={t(
                      capabilities.value?.text
                        ? '生成后可以直接修改，再决定是否应用。'
                        : props.kind === 'summary'
                          ? '手动输入摘要'
                          : '输入图片提示词',
                    )}
                    onInput={($event) => {
                      result.value = ($event.target as HTMLInputElement).value;
                    }}
                  />
                </Fragment>
              )}
              {props.kind === 'cover' && capabilities.value?.image ? (
                <Fragment>
                  <div className="ai-step-heading">
                    <strong>{t('2. 封面预览')}</strong>
                    <button
                      disabled={busy.value || !result.value.trim()}
                      className="secondary"
                      onClick={() => {
                        generateImage();
                      }}
                    >
                      {t(image.value ? '重新生成图片' : '生成图片')}
                    </button>
                  </div>
                  {image.value && (
                    <div className="ai-image-preview">
                      <img
                        src={`data:${image.value.mime};base64,${image.value.base64}`}
                        alt={t('AI 封面预览')}
                      />
                    </div>
                  )}
                  {image.value && result.value !== imagePrompt.value ? (
                    <p className="muted small">{t('提示词已修改，请重新生成图片后应用。')}</p>
                  ) : null}
                </Fragment>
              ) : null}
              {busy.value ? (
                <p role="status" className="muted">
                  {t('正在处理，请稍候…')}
                </p>
              ) : null}
            </div>
            {(props.kind === 'summary' || image.value) && (
              <footer className="selection-footer">
                <span className="muted small">
                  {t(
                    props.kind === 'summary'
                      ? '应用后仍需保存文章。'
                      : '应用时保存图片到仓库；文章仍需保存。',
                  )}
                </span>
                {props.kind === 'summary' ? (
                  <button
                    disabled={busy.value || !result.value.trim()}
                    className="primary"
                    onClick={() => {
                      emit('summary', result.value.trim());
                      emit('close');
                    }}
                  >
                    {t('应用摘要')}
                  </button>
                ) : (
                  <button
                    disabled={busy.value || !image.value || result.value !== imagePrompt.value}
                    className="primary"
                    onClick={() => {
                      applyCover();
                    }}
                  >
                    {t('保存并设为封面')}
                  </button>
                )}
              </footer>
            )}
          </dialog>
        </Fragment>,
      );
  },
  {},
);
export default AiAssistant;
