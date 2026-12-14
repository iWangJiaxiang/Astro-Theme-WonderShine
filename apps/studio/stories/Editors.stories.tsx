import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { session, setApiTransport, type ApiTransport } from '../src/api';
import MediaLibrary from '../src/components/MediaLibrary';
import { setMediaImageLoader } from '../src/components/MediaPreviewImage';
import DocumentEditor from '../src/components/DocumentEditor';
import ThreadComposer from '../src/components/ThreadComposer';
import ThreadDetail from '../src/components/ThreadDetail';
import { WritingToolbar, type WritingMode } from '../src/components/design/EditorControls';
import { settingsSchemas } from '../shared/settings';
import { pageSettingsSchemas } from '../shared/page-settings';
import type { ArticleSummary } from '../shared/types';
import './studio.css';

const paths = {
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

const landscape = new URL('../src/assets/hills.svg', import.meta.url).href;
const mediaItems = ['spring', 'summer', 'autumn', 'winter'].map((season) => {
  const directory = 'public/img/city/' + season;
  const name = season + '-hills.svg';
  return { directory, name, path: directory + '/' + name, mime: 'image/svg+xml', size: 3768 };
});

function exampleTransport(failSave: boolean, showMedia: boolean): ApiTransport {
  let revision = 1;
  return async (address, options) => {
    const url = new URL(address, 'https://studio.example');
    const path = url.searchParams.get('path');
    if (options.method === 'PUT' && url.pathname === '/document') {
      if (failSave) return Response.json({ error: '保存失败，请保留当前更改并重试。' }, { status: 503 });
      return Response.json({ revision: String(++revision), message: '演示保存完成' });
    }
    if (options.method !== 'GET') return Response.json({ error: '演示环境不执行此操作。' }, { status: 403 });
    switch (url.pathname) {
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
        return Response.json({ items: showMedia ? mediaItems : [], truncated: false });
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
      return Response.json({ ...schema, values, revision: String(revision) });
    }
    return Response.json({ error: '演示数据中没有这个资源。' }, { status: 404 });
  };
}

const meta = {
  title: 'Editors/Studio',
  beforeEach(context) {
    const showMedia = context.parameters.showMedia === true;
    setApiTransport(exampleTransport(context.parameters.failSave === true, showMedia));
    if (showMedia) setMediaImageLoader(async () => landscape);
    const previousSession = session.value;
    session.value = {
      identity: { id: 'storybook', name: 'Storybook', method: 'password' },
      csrf: 'storybook-only',
      expires: Date.now() + 3_600_000,
    };
    return () => {
      session.value = previousSession;
      if (showMedia) setMediaImageLoader();
      setApiTransport();
    };
  },
  decorators: [
    (Story) => (
      <main className="main-content editor-example">
        <p className="muted">演示工作区 · 保存仅模拟响应，草稿可能留在此浏览器。</p>
        <Story />
      </main>
    ),
  ],
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function documentStory(key: keyof typeof paths, name: string): Story {
  return { name, render: () => <DocumentEditor key={key} path={paths[key]} /> };
}

function PanelWidthExample() {
  const [width, setWidth] = useState(628);
  return (
    <>
      <label className="field">
        编辑区宽度上限 {width} px
        <input
          type="range"
          min={320}
          max={1080}
          value={width}
          onChange={(event) => setWidth(event.currentTarget.valueAsNumber)}
        />
      </label>
      <div style={{ maxWidth: width }}>
        <DocumentEditor path={paths.article} />
      </div>
    </>
  );
}

export const PanelWidth: Story = {
  name: '文章 · 编辑区宽度切换',
  render: () => <PanelWidthExample />,
};
export const MediaFolders: Story = {
  name: '媒体库 · 多级目录与缩略图',
  parameters: { showMedia: true },
  render: () => (
    <div style={{ maxWidth: 490 }}>
      <MediaLibrary />
    </div>
  ),
};
export const Article = documentStory('article', '文章 · 正文与属性');
export const QuickThread: Story = { name: '动态 · 快速发布', render: () => <ThreadComposer /> };
export const Thread = documentStory('thread', '动态 · 独立编辑');
export const Detail: Story = { name: '动态 · 阅读与编辑', render: () => <ThreadPreview /> };
export const Topic = documentStory('topic', '话题');
export const Collection = documentStory('collection', '合集 · 栏目');
export const Series = documentStory('series', '合集 · 系列');
export const Chapter = documentStory('chapter', '合集 · 章节');
export const Page = documentStory('page', '页面 · 正文和模板');
export const Shortcode = documentStory('shortcode', '页面 · shortcode 保护');
export const LongTitle = documentStory('long', '长标题与窄屏');
export const Translation = documentStory('review', '译文审核');
export const SaveError: Story = {
  ...documentStory('article', '保存失败 · 保留输入'),
  parameters: { failSave: true },
};

function ThreadPreview() {
  const [editing, setEditing] = useState(false);
  return editing ? (
    <DocumentEditor path={paths.thread} />
  ) : (
    <ThreadDetail path={paths.thread} onEdit={() => setEditing(true)} />
  );
}

function ToolbarExample() {
  const [mode, setMode] = useState<WritingMode>('source');
  const [imageRequested, setImageRequested] = useState(false);
  return (
    <section className="editor-page">
      <div className="card writing-card">
        <WritingToolbar
          mode={mode}
          onModeChange={setMode}
          count={12560}
          busy={false}
          compact={false}
          shortcode={false}
          hidden={false}
          onImage={() => setImageRequested(true)}
        />
      </div>
      {imageRequested && <p role="status">已触发图片选择。完整对话框见文章示例。</p>}
    </section>
  );
}

export const Toolbar: Story = { name: '编辑工具栏 · 模式与字数', render: () => <ToolbarExample /> };
