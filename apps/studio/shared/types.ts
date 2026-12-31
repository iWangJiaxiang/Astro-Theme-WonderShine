export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export interface FileSnapshot { path: string; text: string; revision: string }
export interface SaveResult { revision: string; commit?: string; branch?: string; branchPending?: boolean; message: string }
export type ArticleReference = { kind: 'internal'; path: string } | { kind: 'external'; url: string; title: string };
export interface ArticleSummary {
  path: string; title: string; date: string; draft: boolean; parentDraft?: boolean; activityDisabled?: boolean; translationReady?: boolean; kind: 'article' | 'page' | 'collection' | 'thread' | 'topic';
  tags: string[]; categories: string[]; displayTags?: string[]; layout?: string; error?: string;
  id?: string; topics?: string[]; updated?: string; lang?: string; availableLanguages?: string[];
  translationKey?: string; references?: ArticleReference[]; aliases?: string[];
  threadExcerpt?: string;
  cover?: string; publicPath?: string; linkWarning?: string; description?: string; render?: boolean; weight?: number;
  excludeMarkdown?: boolean;
}
export interface DocumentVersion { path: string; language: string; revision: string }
export interface Article extends FileSnapshot {
  body: string;
  metadata: Record<string, Json>;
  headingAliases?: Record<string, Record<string, string>> | null;
}
export interface Field { path: string; label: string; hint?: string; kind: 'text' | 'textarea' | 'boolean' | 'number' | 'structured'; default: Json }
export interface SettingsSchema { id: string; title: string; description: string; file: string; fields: Field[] }
export interface Settings extends SettingsSchema {
  inactiveFriendList?: boolean;
  activityNavigation?: { name: string; href: string }[];
  inheritedBy?: Record<string, string[]>;
  threadTitleOverrides?: Record<string, { prefix?: string; length?: number }>;
  shortLinkTrackingReady?: boolean;
  social?: { legacy: boolean; overrides: string[]; geoEnabled: boolean; oldVersion?: string };
  geo?: {
    siteUrl: string; allow: boolean; enabled: boolean; blockTraining: boolean;
    hasAuthor: boolean; hasBio: boolean; showSocial: boolean; validLinks: number; selectedLinks: number;
  };
  values: Record<string, Json>;
  revision: string;
  contentLanguages?: ContentLanguages;
  subscription?: {
    language: string;
    baseUrl: string;
    feeds: Record<string, string>;
  };
  localization?: {
    defaultLanguage: string;
    inherited: Record<string, Json>;
    overrides: string[];
  };
}
export interface Identity { id: string; name: string; method: 'password' | 'oidc' }

export interface ContentLanguages {
  defaultLanguage: string;
  languages: string[];
  slugify?: Record<string, Json>;
  timezone?: string;
  commentLanguages?: string[];
  staticFriendLanguages?: string[];
  unconfiguredCommentLanguages?: string[];
}
