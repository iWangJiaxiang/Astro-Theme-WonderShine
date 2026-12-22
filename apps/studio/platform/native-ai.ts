import { AiService } from '../core/ai.js';
import { TranslationService } from '../core/translation.js';
import { StudioError } from '../core/errors.js';
import type { Repository } from '../shared/repository.js';
import type { AiTextRequest } from '../shared/ai.js';
import type { TranslationRequest } from '../shared/translation.js';
import { readAiSecret, writeAiSecret } from './ai-vault.js';
import { emptyPreferences, preferences, validateApiKey, type NativeAiGateway } from '../shared/native-ai.js';

type PreferencesStorage = Pick<Storage, 'getItem' | 'setItem'>;
export class NativeAiController implements NativeAiGateway {
  private values = emptyPreferences();
  private account: string;
  private restored = false;
  private saving = false;
  private key = '';
  private active?: AbortController;
  private disposed = false;
  private storageKey: string;
  constructor(
    private repository: Repository,
    private fetcher: typeof fetch,
    private storage: PreferencesStorage,
    workspace: string,
    private vault = { read: readAiSecret, write: writeAiSecret },
  ) {
    this.account = 'ai-' + workspace;
    this.storageKey = 'wondershine.native.ai.v1:' + workspace;
    try {
      const stored = storage.getItem(this.storageKey);
      if (stored) this.values = preferences(JSON.parse(stored));
    } catch {
      /* Invalid local preferences are ignored. */
    }
  }
  async restore() {
    if (this.restored || !this.values.baseUrl) return;
    const saved = await this.vault.read(this.account);
    this.writable();
    if (saved && !this.restored) {
      try {
        const record = JSON.parse(saved);
        if (record.baseUrl === this.values.baseUrl) this.key = validateApiKey(record.apiKey);
      } catch {
        throw new StudioError(409, '无法读取已保存的密钥，请清除后重新配置。');
      }
    }
    this.restored = true;
  }
  configuration() {
    return { ...this.values, hasKey: !!this.key };
  }
  capabilities() {
    return { text: !!this.key && !!this.values.model, image: !!this.key && !!this.values.imageModel };
  }
  translationCapabilities() {
    return {
      enabled: this.capabilities().text,
      ...(this.capabilities().text ? { model: this.values.model } : {}),
    };
  }
  private writable() {
    if (this.disposed) throw new StudioError(401, '请先连接本地工作区');
    if (this.saving) throw new StudioError(409, '正在保存，请稍候');
    if (this.active) throw new StudioError(409, '正在生成内容，请完成后再修改 API 配置');
  }
  async configure(input: unknown) {
    this.writable();
    const next = preferences(input);
    const entered = validateApiKey((input as Record<string, unknown>).apiKey);
    const key = entered || (next.baseUrl === this.values.baseUrl ? this.key : '');
    this.saving = true;
    try {
      const previous = this.storage.getItem(this.storageKey);
      this.storage.setItem(this.storageKey, JSON.stringify(next));
      try {
        if (entered || this.key !== key) {
          await this.vault.write(
            this.account,
            key ? JSON.stringify({ baseUrl: next.baseUrl, apiKey: key }) : null,
          );
        }
      } catch (error) {
        this.storage.setItem(this.storageKey, previous ?? '');
        throw error;
      }
      if (this.disposed) throw new StudioError(401, '请先连接本地工作区');
      this.values = next;
      this.key = key;
      this.restored = true;
      return this.configuration();
    } catch (error) {
      if (error instanceof StudioError) throw error;
      throw new StudioError(500, '无法保存本机 API 配置，请检查存储空间');
    } finally {
      this.saving = false;
    }
  }
  async clearKey() {
    this.writable();
    this.saving = true;
    try {
      await this.vault.write(this.account, null);
      this.key = '';
      this.restored = true;
      return this.configuration();
    } finally {
      this.saving = false;
    }
  }
  dispose() {
    this.disposed = true;
    this.active?.abort();
    this.key = '';
  }
  private async run<T>(work: (fetcher: typeof fetch, signal: AbortSignal) => Promise<T>): Promise<T> {
    this.writable();
    if (!this.key) throw new StudioError(503, '请先在设置中填写 API Key');
    const controller = new AbortController();
    this.active = controller;
    const endpoint = this.values.baseUrl;
    const guardedFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (![endpoint + '/chat/completions', endpoint + '/images/generations'].includes(url))
        throw new StudioError(400, 'AI 请求超出配置的接口范围');
      const signal = init?.signal ? AbortSignal.any([controller.signal, init.signal]) : controller.signal;
      signal.throwIfAborted();
      const response = await this.fetcher(input, { ...init, signal, redirect: 'error' });
      if (signal.aborted) {
        await response.body?.cancel();
        signal.throwIfAborted();
      }
      if (response.redirected || (response.url && response.url !== url)) {
        await response.body?.cancel();
        throw new StudioError(502, 'AI 接口不允许重定向');
      }
      return response;
    };
    try {
      const result = await work(guardedFetch, controller.signal);
      controller.signal.throwIfAborted();
      return result;
    } finally {
      if (this.active === controller) this.active = undefined;
    }
  }
  text(input: AiTextRequest) {
    return this.run((fetcher) =>
      new AiService(
        this.values.model
          ? { baseUrl: this.values.baseUrl, model: this.values.model, apiKey: this.key }
          : undefined,
        undefined,
        fetcher,
      ).text(input),
    );
  }
  image(input: { prompt: string }) {
    return this.run((fetcher) =>
      new AiService(
        undefined,
        this.values.imageModel
          ? {
              baseUrl: this.values.baseUrl,
              model: this.values.imageModel,
              apiKey: this.key,
              size: this.values.imageSize,
            }
          : undefined,
        fetcher,
      ).image(input),
    );
  }
  translate(input: TranslationRequest) {
    return this.run((fetcher, signal) => {
      // Recheck cancellation inside the repository's write guard, after any queue wait.
      const repository = new Proxy(this.repository, {
        get(target, property) {
          if (property === 'writeBatch')
            return ((entries, guard) =>
              target.writeBatch(entries, async (current) => {
                signal.throwIfAborted();
                await guard?.(current);
                signal.throwIfAborted();
              })) satisfies Repository['writeBatch'];
          const value = Reflect.get(target, property);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
      return new TranslationService(
        repository,
        this.values.model
          ? { baseUrl: this.values.baseUrl, model: this.values.model, apiKey: this.key }
          : undefined,
        fetcher,
      ).create(input);
    });
  }
}
