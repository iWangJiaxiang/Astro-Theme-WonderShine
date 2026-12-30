import { StudioError } from '../core/errors.js';
import type { AiCapabilities, AiImageResult, AiTextRequest } from './ai.js';
import type { TranslationCapabilities, TranslationJob, TranslationResult } from './translation.js';

export interface NativeAiPreferences {
  baseUrl: string;
  model: string;
  imageModel: string;
  imageSize: string;
}
export interface NativeAiConfiguration extends NativeAiPreferences {
  hasKey: boolean;
}
export interface NativeAiGateway {
  configuration(): NativeAiConfiguration;
  configure(input: unknown): Promise<NativeAiConfiguration>;
  clearKey(): Promise<NativeAiConfiguration>;
  restore(): Promise<void>;
  capabilities(): AiCapabilities;
  translationCapabilities(): TranslationCapabilities;
  text(input: AiTextRequest): Promise<{ text: string }>;
  image(input: { prompt: string }): Promise<AiImageResult>;
  translate(input: TranslationJob, signal?: AbortSignal): Promise<TranslationResult>;
  dispose(): void;
}
export const imageSizes = ['1024x1024', '1536x1024', '1024x1536', '1792x1024', '1024x1792', 'auto'];

export const emptyPreferences = (): NativeAiPreferences => ({
  baseUrl: '',
  model: '',
  imageModel: '',
  imageSize: '1024x1024',
});
export function preferences(input: unknown): NativeAiPreferences {
  if (!input || typeof input !== 'object') throw new StudioError(400, '请检查 API 配置');
  const value = input as Record<string, unknown>;
  for (const key of ['baseUrl', 'model', 'imageModel', 'imageSize']) {
    if (typeof value[key] !== 'string' || value[key].length > 2000 || /[\x00-\x1f\x7f]/.test(value[key]))
      throw new StudioError(400, '请检查 API 配置');
  }
  let url: URL;
  try {
    url = new URL(String(value.baseUrl).trim());
  } catch {
    throw new StudioError(400, 'API 地址无效');
  }
  if (url.username || url.password || url.search || url.hash)
    throw new StudioError(400, 'API 地址不能包含凭据、查询参数或片段');
  if (
    url.protocol !== 'https:' &&
    !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  )
    throw new StudioError(400, 'API 需要 HTTPS，本机服务除外');
  const model = String(value.model).trim(),
    imageModel = String(value.imageModel).trim(),
    imageSize = String(value.imageSize);
  if (!model && !imageModel) throw new StudioError(400, '请至少填写一个文本模型或图片模型');
  if (model.length > 200) throw new StudioError(400, '文本模型名称不能超过 200 个字符');
  if (imageModel.length > 200) throw new StudioError(400, '图片模型名称不能超过 200 个字符');
  if (!imageSizes.includes(imageSize)) throw new StudioError(400, '请选择有效的生成图片尺寸');
  return { baseUrl: url.href.replace(/\/+$/, ''), model, imageModel, imageSize };
}

export function validateApiKey(rawKey: unknown) {
  if (typeof rawKey !== 'string' || rawKey.length > 8192 || /[\x00-\x1f\x7f]/.test(rawKey)) {
    throw new StudioError(400, 'API Key 格式无效');
  }
  return rawKey.trim();
}
