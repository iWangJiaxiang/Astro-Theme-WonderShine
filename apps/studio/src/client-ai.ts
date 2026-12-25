import { createStore, del, get, set } from 'idb-keyval';
import { StudioError } from '../core/errors';
import { emptyPreferences, preferences, validateApiKey, type NativeAiPreferences } from '../shared/native-ai';
import {
  checkTranslationJob,
  dependencyUrl,
  translationLocation,
  type TranslationDependencies,
  type TranslationJob,
} from '../shared/translation';
import type { Article, ContentLanguages } from '../shared/types';
import type { AiTextRequest } from '../shared/ai';

export type ClientAiScope = { account: string; app: boolean };
type SavedProfile = NativeAiPreferences & { apiKey: string };
type EncryptedProfile = { key: CryptoKey; iv: Uint8Array<ArrayBuffer>; ciphertext: ArrayBuffer };
const store = createStore('studio-ai', 'profiles');
const encoder = new TextEncoder();

async function readProfile(scope: ClientAiScope): Promise<SavedProfile | undefined> {
  let serialized: string;
  if (scope.app) {
    const { readAiSecret, remoteAiAccount } = await import('../platform/ai-vault');
    const saved = await readAiSecret(await remoteAiAccount(scope.account));
    if (!saved) return;
    serialized = saved;
  } else {
    try {
      const record = await get<EncryptedProfile>(scope.account, store);
      if (!record) return;
      const data = await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: record.iv,
          additionalData: encoder.encode(scope.account),
        },
        record.key,
        record.ciphertext,
      );
      serialized = new TextDecoder().decode(data);
    } catch {
      throw new StudioError(409, '无法读取浏览器密钥，请检查站点存储权限。');
    }
  }
  try {
    const input = JSON.parse(serialized);
    return { ...preferences(input), apiKey: validateApiKey(input.apiKey) };
  } catch {
    throw new StudioError(409, '无法读取已保存的密钥，请清除后重新配置。');
  }
}

async function writeProfile(scope: ClientAiScope, profile?: SavedProfile) {
  if (scope.app) {
    const { writeAiSecret, remoteAiAccount } = await import('../platform/ai-vault');
    await writeAiSecret(await remoteAiAccount(scope.account), profile ? JSON.stringify(profile) : null);
    return;
  }
  try {
    if (!profile) {
      await del(scope.account, store);
      return;
    }
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: encoder.encode(scope.account),
      },
      key,
      encoder.encode(JSON.stringify(profile)),
    );
    await set(scope.account, { key, iv, ciphertext }, store);
  } catch {
    throw new StudioError(409, '无法安全保存密钥，请使用 HTTPS 并允许站点存储。');
  }
}

export async function clientAiRequest(
  scope: ClientAiScope,
  path: string,
  method: string,
  body: unknown,
  request: <T>(path: string, method: string, body?: unknown) => Promise<T>,
  assertCurrent: () => void,
  signal?: AbortSignal,
) {
  // Keep the selected source independent of the credential. Missing local keys must not switch billing.
  const preference = 'studio.ai.source:' + scope.account;
  if (path === '/native-ai' && method === 'DELETE') {
    await writeProfile(scope);
    return { ...emptyPreferences(), hasKey: false, source: 'device' };
  }
  if (path === '/native-ai' && method === 'PUT') {
    if ((body as { source: string }).source === 'server') {
      localStorage.setItem(preference, 'server');
      return { ...emptyPreferences(), hasKey: false, source: 'server' };
    }
    const next = preferences(body);
    const entered = validateApiKey((body as SavedProfile).apiKey);
    const previous = entered ? undefined : await readProfile(scope);
    const apiKey = entered || (previous?.baseUrl === next.baseUrl ? previous.apiKey : '');
    if (!apiKey) throw new StudioError(400, '请输入 API Key');
    assertCurrent();
    // Reserve the non-secret source entry before writing a credential so removal can always find it.
    if (!localStorage.getItem(preference)) localStorage.setItem(preference, 'server');
    await writeProfile(scope, { ...next, apiKey });
    localStorage.setItem(preference, 'device');
    return { ...next, hasKey: true, source: 'device' };
  }
  const source = localStorage.getItem(preference) === 'device' ? 'device' : 'server';
  if (path === '/native-ai' || path === '/native-ai?device=1') {
    if (source === 'server' && path === '/native-ai') {
      return { ...emptyPreferences(), hasKey: false, source };
    }
    const profile = await readProfile(scope);
    return {
      ...(profile ? preferences(profile) : emptyPreferences()),
      hasKey: !!profile?.apiKey,
      source: 'device',
    };
  }
  if (source === 'server') return request(path, method, body);
  const profile = await readProfile(scope);
  assertCurrent();
  const text = !!profile?.apiKey && !!profile.model;
  const image = !!profile?.apiKey && !!profile.imageModel;
  if (path === '/ai/config') return { text, image };
  if (path === '/translation/config') return { enabled: text, model: profile?.model };
  if (!profile?.apiKey) throw new StudioError(400, '请先在设置中填写 API Key');
  const fetcher: typeof fetch = async (input, init) => {
    assertCurrent();
    const options = { ...init, credentials: 'omit', redirect: 'error' } as const;
    if (!scope.app) return fetch(input, options);
    const native = await import('@tauri-apps/plugin-http');
    return native.fetch(input, { ...options, maxRedirections: 0 });
  };
  const { baseUrl, apiKey, model, imageModel, imageSize } = profile;
  const settings = { baseUrl, apiKey, model };
  if (path === '/translation') {
    if (!text) throw new StudioError(400, '尚未配置 AI 翻译服务，请联系管理员');
    const source = body as TranslationJob;
    const dependencies = await request<TranslationDependencies>(dependencyUrl(source), 'GET');
    assertCurrent();
    checkTranslationJob(source, dependencies);
    if (source.terms) {
      const { translateTermNames } = await import('../core/translation-provider');
      const fields = await translateTermNames(dependencies.terms, source.language, settings, fetcher, signal);
      assertCurrent();
      return request('/translation/client', 'POST', { source, fields });
    }
    const [document, languages, provider] = await Promise.all([
      request<Article>('/document?path=' + encodeURIComponent(source.path), 'GET'),
      request<ContentLanguages>('/content-languages', 'GET'),
      import('../core/translation-provider'),
    ]);
    if (document.revision !== source.revision) throw new StudioError(409, '原文已更新，请重新加载后翻译');
    const { sourceLanguage } = translationLocation(source.path, source.language, languages);
    const fields = await provider.translateFields(
      {
        title: String(document.metadata.title || ''),
        description: String(document.metadata.description || ''),
        body: document.body,
      },
      sourceLanguage,
      source.language,
      settings,
      fetcher,
      signal,
    );
    assertCurrent();
    return request('/translation/client', 'POST', { source, fields });
  }
  const { AiService } = await import('../core/ai');
  const service = new AiService(
    text ? settings : undefined,
    image ? { baseUrl, apiKey, model: imageModel, size: imageSize } : undefined,
    fetcher,
  );
  if (path === '/ai/text') return service.text(body as AiTextRequest);
  return service.image(body as { prompt: string });
}
