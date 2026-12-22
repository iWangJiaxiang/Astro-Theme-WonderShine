import { invoke } from '@tauri-apps/api/core';
import { StudioError } from '../core/errors';

export async function readAiSecret(account: string): Promise<string | null> {
  try {
    const [secret] = await invoke<(string | null)[]>('plugin:keyring-store|get_passwords', {
      accounts: [account],
    });
    return secret;
  } catch {
    throw new StudioError(409, '无法访问系统凭据存储，请解锁设备后重试。');
  }
}

export async function writeAiSecret(account: string, secret: string | null) {
  try {
    if (secret) {
      await invoke('plugin:keyring-store|set_passwords', { entries: [{ account, secret }] });
    } else {
      await invoke('plugin:keyring-store|delete_passwords', { accounts: [account] });
    }
  } catch {
    throw new StudioError(409, '无法访问系统凭据存储，请解锁设备后重试。');
  }
}

export async function remoteAiAccount(scope: string) {
  const bytes = new TextEncoder().encode(scope);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return 'ai-remote-' + Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function forgetRemoteAi(workspace: string) {
  const prefix = 'studio.ai.source:';
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(prefix)) continue;
    const scope = key.slice(prefix.length);
    let identity;
    try {
      identity = JSON.parse(scope)?.[2];
    } catch {
      continue;
    }
    if (typeof identity !== 'string' || !identity.startsWith('remote:' + workspace + ':')) continue;
    await writeAiSecret(await remoteAiAccount(scope), null);
    localStorage.removeItem(key);
  }
}
