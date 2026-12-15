import {
  Action,
  DocumentEditor,
  MediaLibrary,
  RepositoryImage,
  ThreadComposer,
  ThreadDetail,
  WritingToolbar,
  type WritingMode,
} from '../src/components';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { landscape, paths, prepareStudio } from './studio-fixture';
import './studio.css';

const meta = {
  title: 'Editors/Studio',
  beforeEach(context) {
    return prepareStudio(context.parameters.failSave === true, context.parameters.showMedia === true);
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
function LazyImagesExample() {
  const [loaded, setLoaded] = useState(0);
  const [round, setRound] = useState(0);
  function restart() {
    setLoaded(0);
    setRound(previous => previous + 1);
  }
  return (
    <div style={{ maxWidth: 480 }}>
      <div className="spec-toolbar">
        <Action tone="quiet" onClick={restart}>重新加载</Action>
        <span>向下滚动查看图片，已加载 {loaded} / 12</span>
      </div>
      <div key={round} tabIndex={0} style={{ height: 260, overflowY: 'auto' }}>
        {Array.from({ length: 12 }, (_, index) => (
          <RepositoryImage
            key={index}
            defer
            src={landscape + '#' + index}
            alt={'示例图片 ' + (index + 1)}
            style={{ display: 'block', width: '100%', height: 150, objectFit: 'cover' }}
            onLoad={() => setLoaded(count => count + 1)}
          />
        ))}
      </div>
    </div>
  );
}
export const LazyImages: Story = {
  name: '媒体库 · 滚动加载图片',
  render: () => <LazyImagesExample />,
};
export const MobileWriting: Story = {
  ...documentStory('article', '手机写作 · 聚焦正文显示格式工具栏'),
  globals: { viewport: { value: '320', isRotated: false } },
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
