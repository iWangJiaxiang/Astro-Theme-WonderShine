import type { MessageParams } from '../shared/i18n.js';
export class StudioError extends Error {
  constructor(public status: number, message: string, public params?: MessageParams) { super(message); }
}

// The server owns its credentials. Signing out of Studio cannot renew them.
export function checkGitAccess(error: unknown, runtime: 'device' | 'server' = 'device') {
  if (error instanceof StudioError) throw error;
  const status = (error as { data?: { statusCode?: number } })?.data?.statusCode;
  if (status !== 401 && status !== 403) return;
  const message = runtime === 'server'
    ? 'Git 仓库拒绝访问。请联系管理员检查仓库授权和分支权限。'
    : '仓库授权失败，请重新登录或更新访问令牌';
  throw new StudioError(403, message);
}
