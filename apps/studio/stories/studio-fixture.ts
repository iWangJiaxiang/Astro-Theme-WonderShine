import { parse } from 'smol-toml';
import { getValue } from '../core/content';
import { shortLinkScriptReady } from '../../../packages/theme/src/lib/analytics';
import { newSiteFiles, validateSiteSetup } from '../core/site-setup';
import { pendingSiteAddress, type SiteSetup } from '../shared/site-setup';
import { nativeGitCredential } from '../platform/git-credential';
import { session, setApiTransport, type ApiTransport } from '../src/api';
import { articleFilePath } from '../src/content-model';
import { saveContext } from '../src/save-preferences';
import { setMediaImageLoader } from '../src/components/MediaPreviewImage';
import { numberedImageName, setMediaResolver, type MediaItem } from '../shared/media';
import { promotionSettings, validatePromotion, type StoredPromotion } from '../../../packages/theme/src/lib/promotion';
import { settingsSchemas } from '../shared/settings';
import { articleBundle, articleFolderOccupied, articleMediaConflict } from '../shared/library';
import { pageSettingsSchemas } from '../shared/page-settings';
import type { ArticleSummary } from '../shared/types';

export const paths = {
  article: 'content/articles/first-light/index.md',
  thread: 'content/threads/11111111-2222-4333-8444-555555555555/index.md',
  topic: 'content/topics/field-notes/index.md',
  collection: 'content/collections/notes/_index.md',
  series: 'content/collections/notes/journal/_index.md',
  chapter: 'content/collections/notes/journal/01.md',
  page: 'content/pages/about.md',
  subscribe: 'content/pages/subscribe.md',
  shortcode: 'content/pages/legacy-subscribe.md',
  long: 'content/articles/long-title/index.md',
  review: 'content/articles/first-light/index.en.md',
} as const;

const titles: Record<keyof typeof paths, string> = {
  article: '天亮前的第一班渡船',
  thread: '港口手记',
  topic: '沿途见闻',
  collection: '旅行笔记',
  series: '岛屿日记',
  chapter: '第一章 / 码头',
  page: '关于我',
  subscribe: '订阅更新',
  shortcode: '使用短代码订阅',
  long: '长标题与窄屏检查 / 从码头到旧灯塔的完整路线 ' + 'CoastalWalkingJournal'.repeat(4),
  review: 'The first ferry at daybreak',
};

const date = '2026-06-01T08:30:00+08:00';
export const articleExamples: ArticleSummary[] = [
  {
    title: '在潮水退去之前',
    path: 'content/articles/tide/index.md',
    publicPath: '/articles/tide/',
    date: '2026-11-27',
    cover: '/img/coast.webp',
    description: '跟着渔船走到港口尽头，记下清晨海岸的第一缕光。',
    categories: ['旅行'],
    tags: ['海边', '摄影'],
    kind: 'article',
    lang: 'zh-CN',
    draft: false,
  },
  {
    title: '旧城的公共空间',
    path: 'content/articles/old-town/index.md',
    date: '2026-11-26',
    cover: '/img/hills.svg',
    description: '从河堤到街角，重新认识老街区里的公园与广场。',
    categories: ['观察'],
    tags: ['城市', '设计'],
    kind: 'article',
    lang: 'zh-CN',
    draft: true,
  },
  {
    title: '一人工作室的周末',
    path: 'content/articles/weekend/index.md',
    date: '2026-11-25',
    description: '周六整理照片，周日出门散步。',
    categories: ['生活'],
    tags: ['工作室'],
    kind: 'article',
    lang: 'zh-CN',
    draft: false,
  },
];
const content = Object.entries(paths).map(([key, path]): ArticleSummary => {
  const kind =
    key === 'thread' || key === 'topic'
      ? key
      : path.includes('/collections/')
        ? 'collection'
        : path.includes('/pages/')
          ? 'page'
          : 'article';
  return {
    path,
    kind,
    title: titles[key as keyof typeof paths],
    layout: key === 'subscribe' ? 'subscribe' : key === 'page' ? 'about' : undefined,
    date,
    draft: true,
    tags: [],
    categories: [],
    lang: key === 'review' ? 'en' : 'zh-CN',
    id: key === 'topic' ? 'field-notes' : undefined,
    description: key === 'article' ? '一段关于早班渡船、旧灯塔和海边小镇的记录。' : undefined,
    availableLanguages: key === 'article' || key === 'review' ? ['zh-CN', 'en'] : undefined,
    translationKey: key === 'article' || key === 'review' ? paths.article : undefined,
  };
}).concat(articleExamples);

export const landscape = new URL('../src/assets/hills.svg', import.meta.url).href;
const coast = new URL('../src/assets/coast.webp', import.meta.url).href;
export function exampleImage(path: string) {
  if (path === 'public/img/subscription-qr.png') return new URL('./subscription-qr.png', import.meta.url).href;
  return path === 'public/img/coast.webp' ? coast : landscape;
}
const mediaItems = ['spring', 'summer', 'autumn', 'winter'].map((season) => {
  const directory = 'public/img/city/' + season;
  const name = season + '-hills.svg';
  return { directory, name, path: directory + '/' + name, mime: 'image/svg+xml', size: 3768 };
});

mediaItems.unshift({
  directory: 'public/img',
  name: 'coast.webp',
  path: 'public/img/coast.webp',
  mime: 'image/webp',
  size: 458836,
});

type StudioExample = {
  occupiedArticleFolder?: string;
  syncConflict?: boolean;
  failSave?: boolean;
  showMedia?: boolean;
  photos?: boolean;
  nativeAi?: boolean;
  translate?: boolean | 'slow';
  promotion?: StoredPromotion;
  saveScope?: string;
};

function exampleTransport(example: StudioExample, images: Map<string, string>): ApiTransport {
  const { failSave, showMedia, photos, nativeAi, translate } = example;
  const occupiedFolder = example.occupiedArticleFolder;
  const articles = [...content];
  if (occupiedFolder) {
    articles.push({
      path: articleFilePath(occupiedFolder, 'index.md', 'Asia/Shanghai'),
      title: occupiedFolder, kind: 'article', lang: 'zh-CN', draft: true,
      date, tags: [], categories: [],
    });
  }
  let shortlinks = promotionSettings(example.promotion ?? { aliases: { utm_source: 'src', utm_medium: 'via' } });
  const uploads: MediaItem[] = showMedia ? [...mediaItems] : [];
  if (photos) {
    for (const name of ['spring.jpg', 'summer.png', 'autumn.jpeg']) {
      uploads.push({ name, directory: 'public/img', path: 'public/img/' + name,
        size: 248000, mime: name.endsWith('.png') ? 'image/png' : 'image/jpeg' });
    }
  }
  function uniqueName(directory: string, name: string) {
    let candidate = name;
    let suffix = 0;
    while (uploads.some(item => item.path === directory + '/' + candidate)) {
      candidate = numberedImageName(name, ++suffix);
    }
    return candidate;
  }
  let revision = 1;
  const siteEdits = new Map<string, Record<string, unknown>>();
  const analyticsEdits: Record<string, unknown> = {};
  const translatedThread = paths.thread.replace('index.md', 'index.en.md');
  const englishTopic = {
    ...content.find(item => item.path === paths.topic)!,
    lang: 'en',
    title: 'Field Notes from the Coast',
    path: paths.topic.replace('index.md', 'index.en.md'),
  };
  let termsSaved = false;
  let topicSaved = false;
  let failTranslation = failSave;
  let slowTopic = translate === 'slow';
  let compacted = false;
  let dirty = false;
  let merged = false;
  let pushed = false;
  let configuration = {
    baseUrl: 'https://api.example.com/v1', model: 'gpt-4.1', imageModel: 'gpt-image-1', imageSize: 'auto', hasKey: true,
  };
  return async (address, options) => {
    const url = new URL(address, 'https://studio.example');
    const path = url.searchParams.get('path');
    if (translate && url.pathname === '/translation/dependencies') {
      return Response.json({
        terms: termsSaved ? [] : [
          { kind: 'tags', id: 'ferry', name: '渡船', language: 'zh-CN', index: 0 },
          { kind: 'tags', id: 'journal', name: '沿途见闻与海边小镇的记录 / FieldNotesFromTheCoastalVillages', language: 'zh-CN', index: 1 },
          { kind: 'categories', id: 'travel', name: '旅行', language: 'zh-CN', index: 0 },
        ],
        topics: topicSaved ? [] : [{ id: 'field-notes', name: '沿途见闻', path: paths.topic, revision: '1', language: 'en' }],
      });
    }
    if (translate && url.pathname === '/translation' && options.method === 'POST') {
      const input = JSON.parse(String(options.body));
      if (input.terms) {
        termsSaved = true;
        return Response.json({ path: 'data.en.toml', revision: '2' });
      }
      if (input.path === paths.topic) {
        if (slowTopic) {
          slowTopic = false;
          await new Promise(resolve => setTimeout(resolve, 15_000));
          options.signal?.throwIfAborted();
        }
        if (failTranslation) {
          failTranslation = false;
          return Response.json({ error: '翻译服务请求失败，请检查服务配置后重试' }, { status: 502 });
        }
        topicSaved = true;
        return Response.json({ path: paths.topic.replace('index.md', 'index.en.md'), revision: '2' });
      }
      return Response.json({ path: translatedThread, revision: '2' });
    }
    if (url.pathname === '/document/publication-topics') {
      return Response.json([{ ...englishTopic, language: 'en', revision: '2' }]);
    }
    if (url.pathname === '/thread/publish') {
      if (failSave) return Response.json({ error: '保存失败，请保留当前更改并重试。' }, { status: 503 });
      await new Promise(resolve => setTimeout(resolve, 900));
      englishTopic.draft = false;
      return Response.json({ path: translatedThread, url: '', fingerprint: 'storybook' });
    }
    if (nativeAi && url.pathname === '/native-ai') {
      if (options.method === 'DELETE') configuration.hasKey = false;
      if (options.method === 'PUT') {
        const { baseUrl, model, imageModel, imageSize, apiKey } = JSON.parse(String(options.body));
        const hasKey = !!apiKey || (configuration.baseUrl === baseUrl && configuration.hasKey);
        configuration = { baseUrl, model, imageModel, imageSize, hasKey };
      }
      return Response.json(configuration);
    }
    if (options.method === 'PUT' && url.pathname === '/settings/site') {
      if (failSave) return Response.json({ error: '保存失败，请保留当前更改并重试。' }, { status: 503 });
      const { changes } = JSON.parse(String(options.body));
      siteEdits.set(url.search, { ...siteEdits.get(url.search), ...changes });
      return Response.json({ revision: String(++revision), message: '演示保存完成' });
    }
    if (options.method === 'PUT' && url.pathname === '/settings/analytics') {
      const { changes } = JSON.parse(String(options.body));
      Object.assign(analyticsEdits, changes);
      return Response.json({ revision: String(++revision), message: '演示保存完成' });
    }
    if (options.method === 'PUT' && url.pathname === '/settings/promotion') {
      const { changes } = JSON.parse(String(options.body));
      const next = promotionSettings({ ...shortlinks, ...changes.shortlinks });
      validatePromotion(next, 'https://studio.example/');
      shortlinks = next;
      return Response.json({ revision: String(++revision), message: '演示保存完成' });
    }
    if (options.method === 'PUT' && (url.pathname === '/document' || url.pathname === '/settings/page-subscribe')) {
      if (example.occupiedArticleFolder && url.pathname === '/document') {
        const { path, revision } = JSON.parse(String(options.body));
        const bundle = articleBundle(path);
        if (!revision && bundle?.folder === example.occupiedArticleFolder) {
          return Response.json({ messageKey: articleFolderOccupied, params: bundle }, { status: 409 });
        }
      }
      if (example.syncConflict && !failSave) dirty = true;
      if (failSave) return Response.json({ error: '保存失败，请保留当前更改并重试。' }, { status: 503 });
      return Response.json({ revision: String(++revision), message: '演示保存完成' });
    }
    if (url.pathname === '/workspace/compact/review') {
      return Response.json({
        branch: 'main', head: '45f2b5b033', beforeBytes: compacted ? 8491008 : 254803968,
        confirmation: compacted ? undefined : 'demo',
      });
    }
    if (url.pathname === '/workspace/compact') {
      compacted = true;
      return Response.json({ beforeBytes: 254803968, afterBytes: 8491008 });
    }
    if (example.syncConflict && url.pathname === '/theme-update') {
      return Response.json(options.method === 'POST'
        ? { revision: String(++revision), commit: 'ef23b3154d', message: '主题更新请求已提交到本地 Git，等待同步' }
        : { revision: String(revision), channelVersion: '2.1.0', destination: 'workspace' });
    }
    if (example.syncConflict && url.pathname.startsWith('/workspace')) {
      const credential = nativeGitCredential.current;
      const status = {
        branch: 'release/blog', dirty, changes: dirty ? 1 : 0, managedChanges: dirty ? [paths.article] : [],
        head: merged ? '1933cc1452' : 'ef23b3154d', remoteHead: pushed ? '1933cc1452' : 'b9929ebd23',
        ahead: pushed ? 0 : merged ? 2 : 1, behind: merged ? 0 : 1, diverged: !merged,
        lastSync: null, canSync: true, canMerge: true, canResolveMerge: true, canPublish: true,
      };
      switch (url.pathname) {
        case '/workspace':
        case '/workspace/check':
          return Response.json(status);
        case '/workspace/review':
          return Response.json({
            ...status, confirmation: 'preview', latestCommit: merged ? '合并两份修改' : '更新渡船时刻',
            pendingPaths: [paths.article, 'data.toml'],
          });
        case '/workspace/publish':
        case '/workspace/sync':
          if (url.pathname === '/workspace/publish') dirty = false;
          if (!credential?.hasToken()) return Response.json({ error: '仓库授权失败，请重新登录或更新访问令牌' }, { status: 403 });
          if (!merged) return Response.json({ error: '文件存在合并冲突，请在工作区同步中处理' }, { status: 409 });
          pushed = true;
          return Response.json({ ...status, ahead: 0, remoteHead: status.head });
        case '/workspace/merge/review':
          return Response.json({
            ...status, confirmation: 'merge-review',
            mergeFiles: [
              { path: paths.article, local: true, remote: true },
              { path: 'data.toml', local: true, remote: false },
            ],
            documentChanges: [
              { path: paths.article, line: 16, before: '早班船改在六点半开。', after: '七点出发，经停灯塔。' },
              { path: 'data.toml', line: 1, before: 'title = "渡船手记"', after: '' },
            ],
          });
        case '/workspace/merge':
          merged = true;
          return Response.json({ ...status, head: '1933cc1452', ahead: 2, behind: 0, diverged: false });
      }
    }
    if (url.pathname === '/workspace/check') return Response.json({ ahead: 0, behind: 0 });
    if (url.pathname === '/workspace' || url.pathname === '/workspace/review') {
      return Response.json({
        branch: 'main',
        dirty: true,
        changes: 1,
        managedChanges: [paths.article],
        ahead: 0,
        behind: 0,
        diverged: false,
        lastSync: null,
        canSync: true,
        canPublish: false,
      });
    }
    if (options.method === 'POST' && url.pathname === '/media/references') {
      const { path } = JSON.parse(String(options.body));
      return Response.json({ path, references: [], localOnly: true });
    }
    if (options.method === 'POST' && url.pathname === '/media/manage') {
      const { action, directory, review } = JSON.parse(String(options.body));
      const index = uploads.findIndex(item => item.path === review.path);
      if (index < 0) return Response.json({ error: '操作失败' }, { status: 404 });
      const source = uploads[index];
      if (action !== 'copy') uploads.splice(index, 1);
      if (action === 'delete') return Response.json({});
      const name = uniqueName(directory, source.name);
      const item = { ...source, directory, name, path: directory + '/' + name };
      images.set(item.path, images.get(source.path) ?? landscape);
      uploads.push(item);
      return Response.json({ item });
    }
    if (options.method === 'POST' && url.pathname === '/media/optimize/review') {
      return Response.json({ fingerprint: 'demo' });
    }
    if (options.method === 'POST' && url.pathname === '/media/optimize') {
      const { size } = JSON.parse(String(options.body));
      return Response.json({ size: Math.floor(size * 0.85) });
    }
    if (options.method === 'POST' && url.pathname === '/media/import') {
      const input = JSON.parse(String(options.body));
      const name = uniqueName(input.directory, input.filename || 'hills.svg');
      const path = input.directory + '/' + name;
      const item = { directory: input.directory, name, path, mime: 'image/svg+xml', size: 3768 };
      uploads.push(item);
      images.set(path, landscape);
      return Response.json({ item });
    }
    if (options.method === 'POST' && url.pathname === '/media/upload' && options.body instanceof Blob) {
      const bundle = articleBundle(url.searchParams.get('newArticlePath') ?? '');
      if (bundle && bundle.folder === occupiedFolder) {
        return Response.json({ messageKey: articleMediaConflict, params: bundle }, { status: 409 });
      }
      if (failSave) return Response.json({ error: '保存失败，请保留当前更改并重试。' }, { status: 503 });
      const directory = url.searchParams.get('directory')!;
      const name = url.searchParams.get('filename')!;
      const { type, size } = options.body;
      const item = { directory, name, path: directory + '/' + name, mime: type, size };
      const previous = images.get(item.path);
      if (previous) URL.revokeObjectURL(previous);
      else uploads.push(item);
      images.set(item.path, URL.createObjectURL(options.body));
      return Response.json({ item });
    }
    if (options.method !== 'GET') return Response.json({ error: '演示环境不执行此操作。' }, { status: 403 });
    switch (url.pathname) {
      case '/auth/session':
        return Response.json(session.value);
      case '/auth/config':
        return Response.json({ password: true, oidc: null });
      case '/content-backup':
        return Response.json([{ path: paths.article, text: '# 晨光' }]);
      case '/launch-review':
        return Response.json({
          siteInfo: true, address: 'https://studio.example/', links: 5, unchecked: 1, sampleContact: false,
          dependencies: 'locked', publicArticles: 3, drafts: 2, errors: 0,
        });
      case '/bootstrap':
        return Response.json({
          site: { title: '演示工作区', base_url: 'https://studio.example/' },
          groups: settingsSchemas.map(({ id, title }) => ({ id, title })),
          mode: 'local',
          workspace: true,
          quickSync: true,
          nativeAi,
          gitMaintenance: true,
          saveScope: example.saveScope ?? 'storybook',
          saveCapabilities: { modes: ['local'] },
        });
      case '/content-preview':
        return Response.json(null);
      case '/content-languages':
        return Response.json({
          defaultLanguage: 'zh-CN',
          languages: ['zh-CN', 'en'],
          timezone: 'Asia/Shanghai',
        });
      case '/content':
        return Response.json(topicSaved || !translate ? [...articles, englishTopic] : articles);
      case '/translation/config':
        return Response.json({ enabled: !!translate });
      case '/ai/config':
        return Response.json({ text: false, image: false });
      case '/media':
        return Response.json({ items: uploads, truncated: false, localChanges: true });
      case '/document': {
        const item = content.find((entry) => entry.path === path);
        let body = '## 清晨的港口\n\n售票亭刚刚打开。码头边有两辆自行车，车筐里还挂着露水。\n\n### 出发之前\n\n- 查看潮汐表\n- 记下返程时间';
        if (path === paths.subscribe) {
          body = '## 如何订阅游记？\n\n复制文章 RSS 链接，粘贴到阅读器中，即可收到新游记。';
        } else if (path === paths.shortcode) {
          body = '## 订阅方式\n\n{{ subscribe_list() }}';
        } else if (path === paths.thread) {
          body = '清晨六点，第一班渡船出港了。';
        } else if (path === paths.review || path === translatedThread) {
          body = 'The first ferry left the harbour before sunrise.';
        }
        return Response.json({
          path,
          revision: String(revision),
          body,
          metadata: {
            title: item?.title,
            description: item?.description || '一段关于早班渡船、旧灯塔和海边小镇的记录。',
            date: item?.date ?? date,
            draft: item?.draft ?? true,
            layout: item?.layout ?? 'empty',
            extra: path === paths.review || path === translatedThread
              ? { ai_translation: true, translation_ready: true, translation_reviewed: false, topics: ['field-notes'] }
              : {},
          },
        });
      }
    }
    const schema = [...settingsSchemas, ...pageSettingsSchemas].find(
      (group) => url.pathname === '/settings/' + group.id,
    );
    if (schema) {
      const values = Object.fromEntries(schema.fields.map((field) => [field.path, field.default]));
      if (schema.id === 'site') {
        Object.assign(values, {
          'extra.site.logo': '/img/logo.svg',
          'extra.site.author.avatar': '/img/avatar.svg',
          'extra.post.copyrights.enable': true,
          'extra.post.copyrights.content': '转载前请联系作者。',
        }, siteEdits.get(url.search));
      }
      if (schema.id === 'analytics') Object.assign(values, analyticsEdits);
      if (schema.id === 'promotion') {
        if (failSave) return Response.json({ error: '操作失败' }, { status: 503 });
        values.shortlinks = shortlinks;
        const custom = {
          enable: analyticsEdits['extra.site.analytics.custom.enable'],
          script: analyticsEdits['extra.site.analytics.custom.script'],
          shortlinks: analyticsEdits['extra.site.analytics.custom.shortlinks'],
        };
        const shortLinkTrackingReady = shortLinkScriptReady(custom);
        return Response.json({ ...schema, values, shortLinkTrackingReady, revision: String(revision) });
      }
      if (schema.id === 'geo') {
        const geo = {
          siteUrl: 'https://studio.example/', enabled: true, allow: true, blockTraining: true,
          hasAuthor: true, hasBio: true, showSocial: false, validLinks: 1, selectedLinks: 1,
        };
        return Response.json({ ...schema, values, geo, revision: String(revision) });
      }
      if (schema.id === 'social') {
        values['extra.social'] = {
          sidebar: ['github'], footer_left: ['mail', 'feed'], footer_right: ['github', 'video'], geo: ['github'],
          links: [
            { id: 'github', name: 'GitHub', url: 'https://github.com/example', icon: 'icon-github', author_profile: true },
            { id: 'mail', name: '邮箱', url: 'mailto:hello@example.org', icon: 'icon-envelope' },
            { id: 'feed', name: 'Follow', url: 'https://example.org/feed/', icon: 'icon-follow' },
            { id: 'video', name: '视频', url: 'https://example.org/video/', icon: 'icon-tiktok' },
          ],
        };
        const labels = { path: 'extra.locale.en.social.labels', label: 'en', kind: 'structured', default: {} };
        values[labels.path] = { mail: 'Email', video: 'Videos' };
        return Response.json({ ...schema, fields: [...schema.fields, labels], values, revision: String(revision) });
      }
      if (schema.id === 'page-subscribe') {
        const image = '/img/subscription-qr.png';
        if (showMedia && !uploads.some(item => item.path === 'public' + image)) {
          uploads.push({
            name: 'subscription-qr.png',
            path: 'public' + image,
            directory: 'public/img',
            mime: 'image/png',
            size: 2916,
          });
        }
        values.generate_feeds = true;
        values['extra.subscribe.channels'] = [
          { type: 'rss' },
          { type: 'link', name: '每周通讯', description: '每周五收到最新游记', url: 'https://example.com/letter', icon: 'icon-envelope' },
          { type: 'articles', name: '只看文章与旅行手记', icon: 'icon-book-open' },
          {
            type: 'qrcode',
            name: '扫码订阅',
            image,
            description: '用手机接收游记更新',
            tips: '请使用阅读器扫描二维码，订阅最新游记。',
          },
        ];
        const feeds = {
          rss: '/rss.xml', atom: '/atom.xml', articles: '/articles.xml', threads: '/threads.xml', timeline: '/timeline.xml',
        };
        const subscription = { language: 'zh-CN', baseUrl: 'https://example.com', feeds };
        return Response.json({ ...schema, values, subscription, revision: String(revision) });
      }
      if (schema.id === 'taxonomies') {
        values['post.tags'] = [
          { id: 'ferry', name: '渡船' },
          { id: 'coast', name: '海岸线' },
          { id: 'journal', name: '沿途记录与海边小镇的见闻 / FieldNotesFromTheCoast' },
        ];
        values['post.categories'] = [{ id: 'travel', name: '旅行' }];
      }
      if (schema.id === 'friends') {
        values.groups = [
          {
            display_name: '独立博客',
            description: '记录日常和旅行的朋友们',
            display_style: 'beautify',
            links: [
              { display_name: '潮汐笔记', url: 'https://tide.example.com', description: '记录海边生活与旅行见闻。' },
              { display_name: '山间来信', url: 'https://hills.example.com', description: '山野、植物与四季。' },
              { display_name: '木棉与风', url: 'https://kapok.example.com', description: '写给城市的散文。' },
            ],
          },
          {
            display_name: '设计与开发',
            description: '',
            display_style: 'default',
            links: [
              { display_name: '留白工作室', url: 'https://space.example.com', description: '产品设计手记。' },
              { display_name: '前端开发与开源工具实践周刊', url: 'https://tools.example.com/notes/weekly', description: '' },
            ],
          },
        ];
      }
      if (schema.id === 'navigation') {
        values['menu.nav_menu'] = [
          {
            name: '文章',
            menus: [
              { name: '全部文章', href: '/articles/', icon: 'icon-book', target: '_self' },
              { name: '分类', href: '/categories/', icon: 'icon-folder', target: '_self' },
              { name: '标签', href: '/tags/', icon: 'icon-tag', target: '_self' },
              { name: '专栏', href: '/collections/', icon: 'icon-book', target: '_self' },
            ],
          },
          { name: '动态', href: '/threads/', icon: 'icon-home', target: '_self' },
          { name: '关于', href: '/about/', icon: 'icon-user', target: '_self' },
        ];
      }
      const activityNavigation = schema.id === 'navigation' ? [
        { name: '动态', href: '/threads/' },
        { name: '时间线', href: '/timeline/' },
      ] : undefined;
      return Response.json({ ...schema, values, activityNavigation, revision: String(revision) });
    }
    return Response.json({ error: '演示数据中没有这个资源。' }, { status: 404 });
  };
}

export function prepareStudio(example: StudioExample = {}) {
  const images = new Map<string, string>();
  const { showMedia, nativeAi } = example;
  setApiTransport(exampleTransport(example, images), nativeAi);
  setMediaResolver(path => images.get(path) ?? exampleImage(path));
  if (showMedia) setMediaImageLoader(async item => images.get(item.path) ?? exampleImage(item.path));
  const previousSaveContext = saveContext.value;
  const previousSession = session.value;
  const previousCredential = nativeGitCredential.current;
  if (example.syncConflict) {
    // Keep only the presence flag. No credentials leave the example.
    let authorized = true;
    nativeGitCredential.current = {
      id: 'storybook',
      hasToken: () => authorized,
      set: async value => { authorized = !!value; },
    };
  }
  session.value = {
    identity: { id: 'storybook', name: 'Storybook', method: 'password' },
    csrf: 'storybook-only',
    expires: Date.now() + 3_600_000,
  };
  return () => {
    if (example.syncConflict) nativeGitCredential.current = previousCredential;
    session.value = previousSession;
    saveContext.value = previousSaveContext;
    if (showMedia) setMediaImageLoader();
    setMediaResolver();
    for (const url of images.values()) URL.revokeObjectURL(url);
    setApiTransport();
  };
}

// Exercise the generated settings and guide without writing to a real folder.
export function prepareNewBlog() {
  const cleanup = prepareStudio();
  const fallback = exampleTransport({}, new Map());
  let site: SiteSetup | undefined;
  setApiTransport(async (address, options) => {
    const path = address.split('?')[0];
    if (path === '/site/initialize') {
      site = validateSiteSetup(JSON.parse(String(options.body)));
      return Response.json({ ok: true }, { status: 201 });
    }
    if (site && path === '/content-languages') {
      return Response.json({ defaultLanguage: site.language, languages: [site.language], timezone: site.timezone });
    }
    if (site && path === '/launch-review') {
      return Response.json({
        siteInfo: true, address: site.address, links: 2, unchecked: 0, sampleContact: false,
        dependencies: 'no-lock', publicArticles: 0, drafts: 0, errors: 0,
      });
    }
    if (site && path.startsWith('/settings/') && options.method === 'GET') {
      const schema = settingsSchemas.find(group => path === '/settings/' + group.id);
      if (schema?.file === 'config.toml' || schema?.file === 'data.toml') {
        const files = newSiteFiles({}, site);
        const settings = parse(files[schema.file]);
        const values = Object.fromEntries(schema.fields.map(field => [
          field.path, getValue(settings, field.path) ?? field.default,
        ]));
        return Response.json({ ...schema, values, revision: '1' });
      }
    }
    if (path === '/bootstrap') {
      if (!site) return Response.json({ newSiteDirectory: 'my-blog' });
      return Response.json({
        site: { title: site.title, author: site.author, base_url: site.address || pendingSiteAddress },
        groups: settingsSchemas.map(({ id, title }) => ({ id, title })),
        mode: 'local',
        saveScope: 'storybook-new-blog',
        saveCapabilities: { modes: ['local'], defaultMode: 'local' },
      });
    }
    if (path === '/content') return Response.json([]);
    return fallback(address, options);
  });
  return cleanup;
}
