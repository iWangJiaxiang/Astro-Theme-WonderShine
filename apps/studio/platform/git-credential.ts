import type { Message } from '../shared/i18n';
import type { AccountProvider, ProviderAccount } from './provider-auth';

export interface WorkspaceOAuthCredential {
  provider: AccountProvider;
  authorize: (account: ProviderAccount) => Promise<void>;
}

// The native runtime owns the secret; the UI can replace it only for the active checkout.
export const nativeGitCredential: { current?: {
  id: string;
  hasToken: () => boolean;
  set: (value: string) => Promise<void>;
  oauth?: WorkspaceOAuthCredential;
} } = {};

export function isGitAuthFailure(message: Message) {
  const key = typeof message === 'string' ? message : message.key;
  const params = typeof message === 'object' ? message.params : undefined;
  return params?.gitAuth === 1
    || /\/Auth$/.test(String(params?.gitDetail))
    || key === 'Git 远端认证失败，请检查当前会话的访问令牌和仓库权限'
    || key === '仓库授权失败，请重新登录或更新访问令牌'
    || key === '授权已过期，请重新登录';
}
