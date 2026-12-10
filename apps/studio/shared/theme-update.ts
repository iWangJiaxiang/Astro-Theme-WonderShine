import type { SaveResult } from './types.js';

export type ThemeChannel = 'latest' | 'next' | 'canary';

export interface ThemeUpdateCheck {
  revision: string | null;
  packageRevision?: string;
  channel: ThemeChannel;
  pinned: boolean;
  requiresResolution?: boolean;
  currentVersion: string | null;
  channelVersion: string;
  destination: 'file' | 'workspace' | 'remote';
}

export const themeResolutionHint = '主题依赖待更新。请在部署流程或站点目录运行 npm run theme:update。';
export const manualResolutionHint = '主题依赖待更新。请在站点目录用 npm 安装目标主题和匹配的 Astro 版本。';

export interface ThemeUpdateResult extends SaveResult {
  pinnedThemeVersion?: string;
  dependencyHint?: string;
  localCommitPending?: boolean;
}

export interface ThemeCommit {
  head: string;
  files: { path: string; before: string | null; after: string }[];
  message: string;
}
