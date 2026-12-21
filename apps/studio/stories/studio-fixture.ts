import { session, setApiTransport, type ApiTransport } from '../src/api';
import { saveContext } from '../src/save-preferences';
import { setMediaImageLoader } from '../src/components/MediaPreviewImage';
import { numberedImageName, setMediaResolver, type MediaItem } from '../shared/media';
import { settingsSchemas } from '../shared/settings';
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
  shortcode: 'content/pages/subscribe.md',
  long: 'content/articles/long-title/index.md',
  review: 'content/articles/first-light/index.en.md',
} as const;

const titles: Record<keyof typeof paths, string> = {
  article: '天亮前的第一班渡船',
  thread: '港口手记',
  topic: '沿途见闻',
  collection: '旅行笔记',
  series: '岛屿日记',
  chapter: '第一章 · 码头',
  page: '关于我',
  shortcode: '订阅更新',
  long: '长标题与窄屏检查 · 从码头到旧灯塔的完整路线 ' + 'CoastalWalkingJournal'.repeat(4),
  review: 'The first ferry at daybreak',
};

const date = '2026-06-01T08:30:00+08:00';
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
    date,
    draft: true,
    tags: [],
    categories: [],
    lang: key === 'review' ? 'en' : 'zh-CN',
    id: key === 'topic' ? 'field-notes' : undefined,
  };
});

export const landscape = new URL('../src/assets/hills.svg', import.meta.url).href;
const mediaItems = ['spring', 'summer', 'autumn', 'winter'].map((season) => {
  const directory = 'public/img/city/' + season;
  const name = season + '-hills.svg';
  return { directory, name, path: directory + '/' + name, mime: 'image/svg+xml', size: 3768 };
});

function exampleTransport(failSave: boolean, showMedia: boolean, images: Map<string, string>, photos: boolean): ApiTransport {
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
  let compacted = false;
  return async (address, options) => {
    const url = new URL(address, 'https://studio.example');
    const path = url.searchParams.get('path');
    if (options.method === 'PUT' && url.pathname === '/document') {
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
      case '/bootstrap':
        return Response.json({
          site: { title: '演示工作区', base_url: 'https://studio.example/' },
          groups: settingsSchemas.map(({ id, title }) => ({ id, title })),
          mode: 'local',
          workspace: true,
          quickSync: true,
          gitMaintenance: true,
          saveScope: 'storybook',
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
        return Response.json(content);
      case '/translation/config':
        return Response.json({ enabled: false });
      case '/ai/config':
        return Response.json({ text: false, image: false });
      case '/media':
        return Response.json({ items: uploads, truncated: false, localChanges: true });
      case '/document': {
        const item = content.find((entry) => entry.path === path);
        const body =
          path === paths.shortcode
            ? '## 邮件订阅\n\n{{ subscribe_list() }}'
            : path === paths.thread
              ? '清晨六点，第一班渡船出港了。'
              : path === paths.review
                ? 'The first ferry left the harbour before sunrise.'
                : '## 清晨的港口\n\n售票亭刚刚打开。码头边有两辆自行车，车筐里还挂着露水。\n\n### 出发之前\n\n- 查看潮汐表\n- 记下返程时间';
        return Response.json({
          path,
          revision: String(revision),
          body,
          metadata: {
            title: item?.title,
            description: '一段关于早班渡船、旧灯塔和海边小镇的记录。',
            date,
            draft: true,
            layout: path === paths.page ? 'about' : 'empty',
            extra: path === paths.review ? { ai_translation: true, translation_reviewed: false } : {},
          },
        });
      }
    }
    const schema = [...settingsSchemas, ...pageSettingsSchemas].find(
      (group) => url.pathname === '/settings/' + group.id,
    );
    if (schema) {
      const values = Object.fromEntries(schema.fields.map((field) => [field.path, field.default]));
      if (schema.id === 'taxonomies') {
        values['post.tags'] = [
          { id: 'ferry', name: '渡船' },
          { id: 'coast', name: '海岸线' },
          { id: 'journal', name: '沿途记录与海边小镇的见闻 · FieldNotesFromTheCoast' },
        ];
        values['post.categories'] = [{ id: 'travel', name: '旅行' }];
      }
      if (schema.id === 'navigation') {
        values['menu.nav_menu'] = [
          {
            name: '文章',
            menus: [
              { name: '全部文章', url: '/articles/', icon: 'article', target: '_self' },
              { name: '分类', url: '/categories/', icon: 'folder', target: '_self' },
              { name: '标签', url: '/tags/', icon: 'tag', target: '_self' },
              { name: '专栏', url: '/collections/', icon: 'book', target: '_self' },
            ],
          },
          { name: '动态', url: '/threads/', icon: 'note', target: '_self' },
          { name: '关于', url: '/about/', icon: 'user', target: '_self' },
        ];
      }
      return Response.json({ ...schema, values, revision: String(revision) });
    }
    return Response.json({ error: '演示数据中没有这个资源。' }, { status: 404 });
  };
}

export function prepareStudio(failSave = false, showMedia = false, photos = false) {
  const images = new Map<string, string>();
  setApiTransport(exampleTransport(failSave, showMedia, images, photos));
  setMediaResolver(path => images.get(path) ?? landscape);
  if (showMedia) setMediaImageLoader(async item => images.get(item.path) ?? landscape);
  const previousSaveContext = saveContext.value;
  const previousSession = session.value;
  session.value = {
    identity: { id: 'storybook', name: 'Storybook', method: 'password' },
    csrf: 'storybook-only',
    expires: Date.now() + 3_600_000,
  };
  return () => {
    session.value = previousSession;
    saveContext.value = previousSaveContext;
    if (showMedia) setMediaImageLoader();
    setMediaResolver();
    for (const url of images.values()) URL.revokeObjectURL(url);
    setApiTransport();
  };
}
