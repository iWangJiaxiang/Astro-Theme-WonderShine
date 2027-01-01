import { configureSaving, saveContext } from '../src/save-preferences';
import { useBrowserDraftPaths } from '../src/draft-backup';
import { newArticlePath } from '../src/content-model';
import { scopeThreadDrafts } from '../src/thread-session';
import { PageActionHost } from '../src/navigation-refresh';
import { MediaCleanup } from '../src/features/MediaCleanup';
import {
  Action,
  ArticlePromotion,
  CoverGenerator,
  DocumentEditor,
  MediaLibrary,
  NavigationBar,
  FormField,
  RepositoryImage,
  SettingsView,
  ThreadComposer,
  ThreadDetail,
  WritingToolbar,
  type WritingMode,
} from '../src/components';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef, useState } from 'react';
import { landscape, paths, prepareStudio } from './studio-fixture';
import './studio.css';

const meta = {
  title: 'Editors/Studio',
  beforeEach(context) {
    const cleanup = prepareStudio({
      failSave: context.parameters.failSave === true,
      occupiedArticleFolder: context.parameters.occupiedArticleFolder,
      showMedia: context.parameters.showMedia === true,
      photos: context.parameters.photos === true,
      translate: context.parameters.translate === 'slow' ? 'slow' : context.parameters.translate === true,
    });
    if (context.parameters.publishThread) {
      configureSaving('storybook', { modes: ['local'] }, true, 'https://studio.example', 'storybook');
    }
    if (context.parameters.imageDraft || context.parameters.threadBackup || context.parameters.occupiedArticleFolder) {
      const owner = scopeThreadDrafts('password:storybook', context.id);
      configureSaving('storybook:' + context.id, { modes: ['local'] }, false, '', owner);
    }
    return cleanup;
  },
  decorators: [
    (Story) => (
      <main className="main-content editor-example">
        <p className="muted">演示工作区 / 保存仅模拟响应，草稿可能留在此浏览器。</p>
        <Story />
      </main>
    ),
  ],
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function PageEditorExample({ path }: { path: string }) {
  const [actions, setActions] = useState<HTMLDivElement | null>(null);
  return (
    <PageActionHost.Provider value={actions}>
      <NavigationBar
        title="编辑内容"
        leading={null}
        trailing={<div className="page-actions" ref={setActions} />}
      />
      <DocumentEditor path={path} />
    </PageActionHost.Provider>
  );
}

function documentStory(key: keyof typeof paths, name: string): Story {
  const path = paths[key];
  return {
    name,
    parameters: { showMedia: true, publishThread: key === 'thread' },
    render: () => path.startsWith('content/pages/')
      ? <PageEditorExample key={key} path={path} />
      : <DocumentEditor key={key} path={path} />,
  };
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

export const Promotion: Story = {
  name: '文章 / 分享与推广',
  render: () => <ArticlePromotion address="https://blog.example.com/articles/first-light/" />,
};

export const PromotionNarrow: Story = {
  ...Promotion,
  name: '文章 / 窄屏推广链接',
  globals: { viewport: { value: '390', isRotated: false } },
};

export const PromotionFailure: Story = {
  ...Promotion,
  name: '文章 / 渠道加载失败',
  parameters: { failSave: true },
};

export const Cover: Story = {
  name: '封面生成 / 模板、图层与导出',
  render: () => <CoverGenerator />,
};
export const NarrowCover: Story = {
  name: '封面生成 / 窄屏图层编辑',
  render: () => <div style={{ maxWidth: 390 }}><CoverGenerator /></div>,
};
export const CoverError: Story = {
  name: '封面生成 / 上传失败与恢复',
  parameters: { failSave: true },
  render: () => <CoverGenerator />,
};

export const PanelWidth: Story = {
  name: '文章 / 正文、属性与发布的宽度切换',
  render: () => <PanelWidthExample />,
};
function ImagePickerExample() {
  const [value, setValue] = useState('');
  return (
    <FormField
      name="groups.0.links.0.local_logo"
      label="本地图标"
      value={value}
      onChange={next => setValue(String(next))}
    />
  );
}

export const ImagePicker: Story = {
  name: '图片选择 / 本地上传与链接导入',
  parameters: { showMedia: true },
  render: () => <ImagePickerExample />,
};

export const PendingImages: Story = {
  name: '图片选择 / 未保存的设置引用',
  parameters: { showMedia: true, imageDraft: true },
  render: function PendingImagesExample() {
    const focusField = useRef('extra.site.author.avatar');
    return <>
      <p>给作者头像选图，暂时不保存。再从站点标志选择同一张图片，查看「管理图片」中的可用操作。</p>
      <SettingsView group="site" focusField={focusField} />
    </>;
  },
};

export const PhotoOptimization: Story = {
  name: '照片优化 / 多选与压缩',
  parameters: { showMedia: true, photos: true },
  render: () => <MediaCleanup optimize />,
};

export const MediaFolders: Story = {
  name: '媒体库 / 多级目录与缩略图',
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
            thumbnail={'landscape-' + index}
            className="spec-thumbnail"
            alt={'示例图片 ' + (index + 1)}
            onLoad={() => setLoaded(count => count + 1)}
          />
        ))}
      </div>
    </div>
  );
}
export const LazyImages: Story = {
  name: '媒体库 / 滚动加载图片',
  render: () => <LazyImagesExample />,
};
const articleCover = new URL('../src/assets/coast.webp', import.meta.url).href;

function LongArticle() {
  const sections = Array.from({ length: 16 }, (_, index) =>
    `## 航程记录 / ${index + 1}

船缓缓驶入港口，第一班渡船正要离岸。

远处的灯塔逐渐隐没在雾里。`,
  );
  return (
    <DocumentEditor
      path="content/articles/voyage/index.md"
      initial={{
        title: '海上的十六天，从旧灯塔到最北边的渡口，沿途的风景变了多少？',
        description: '从旧码头到海角灯塔，记录沿途的风景。',
        draft: true,
        date: '2026-12-16T01:31:13.719Z',
        'taxonomies.tags': ['ferry', 'coast'],
        'taxonomies.categories': ['travel'],
        'extra.cover': articleCover,
      }}
      initialBody={sections.join('\n\n')}
    />
  );
}

export const LongArticleBody: Story = {
  name: '长文 / 正文与属性联动滚动',
  render: () => <LongArticle />,
};
export const MobileWriting: Story = {
  name: '手机写作 / 长文与格式工具栏',
  render: () => <LongArticle />,
  globals: { viewport: { value: '390', isRotated: false } },
};
export const Article = documentStory('article', '文章 / 正文与属性');
export const OccupiedArticleFolder: Story = {
  name: '文章 / 标题生成的目录已占用',
  parameters: { occupiedArticleFolder: '港口-日落' },
  render: () => (
    <DocumentEditor
      path={newArticlePath}
      initial={{ title: '港口/日落', draft: true, slug: 'sunset-at-the-harbour' }}
      initialBody="傍晚，最后一班渡船离开港口。"
    />
  ),
};
export const QuickThread: Story = {
  name: '写动态、继续编辑与单条发布',
  parameters: { showMedia: true, publishThread: true },
  render: () => <ThreadComposer />,
};
export const MobileThread: Story = {
  name: '窄屏动态图片菜单',
  parameters: { showMedia: true, publishThread: true },
  render: () => <div style={{ maxWidth: 390 }}><ThreadComposer /></div>,
};
export const ImageUploadError: Story = {
  name: '文章图片上传失败与重试',
  parameters: { showMedia: true, failSave: true },
  render: () => <DocumentEditor path={paths.article} />,
};
export const ThreadSaveError: Story = {
  name: '动态 / 保存失败',
  parameters: { failSave: true },
  render: () => <ThreadComposer />,
};

export const SavedThread: Story = {
  name: '动态 / 重开已保存的稿件',
  render: () => <DocumentEditor path={paths.thread} embedded />,
  globals: { viewport: { value: '390', isRotated: false } },
};
export const Thread = documentStory('thread', '动态 / 独立编辑');
export const TranslatedThread: Story = {
  name: '动态 / 译文属性与草稿话题',
  parameters: { publishThread: true },
  render: () => <DocumentEditor path={paths.thread.replace('index.md', 'index.en.md')} />,
};
export const NarrowThreadProperties: Story = {
  ...TranslatedThread,
  name: '动态 / 窄屏译文属性',
  globals: { viewport: { value: '390', isRotated: false } },
};
export const ThreadPropertiesError: Story = {
  ...TranslatedThread,
  name: '动态 / 译文属性保存失败',
  parameters: { publishThread: true, failSave: true },
};
export const Detail: Story = {
  name: '动态 / 阅读、编辑与重开备份',
  parameters: { threadBackup: true },
  render: () => <ThreadPreview />,
};
export const TranslationDependencies: Story = {
  name: '动态 / 先翻译标签、分类和话题',
  parameters: { translate: true },
  render: () => <ThreadPreview />,
};
export const NarrowTranslation: Story = {
  ...TranslationDependencies,
  name: '动态 / 窄屏翻译长词条',
  globals: { viewport: { value: '390', isRotated: false } },
};
export const SlowTranslation: Story = {
  ...TranslationDependencies,
  name: '动态 / 翻译等待与中止',
  parameters: { translate: 'slow' },
};
export const TranslationError: Story = {
  ...TranslationDependencies,
  name: '动态 / 话题翻译失败后重试',
  parameters: { translate: true, failSave: true },
};
export const Topic = documentStory('topic', '话题');
export const Collection = documentStory('collection', '合集 / 栏目');
export const Series = documentStory('series', '合集 / 系列');
export const Chapter = documentStory('chapter', '合集 / 章节');
export const Page = documentStory('page', '页面 / 正文和模板');
export const Subscribe = documentStory('subscribe', '订阅页 / 订阅源、链接和二维码');
export const NarrowSubscribe: Story = {
  ...Subscribe,
  name: '订阅页 / 窄屏选择二维码',
  globals: { viewport: { value: '390', isRotated: false } },
};
export const SubscribeError: Story = {
  ...Subscribe,
  name: '订阅页 / 渠道保存失败',
  parameters: { showMedia: true, failSave: true },
};
export const Shortcode = documentStory('shortcode', '页面 / shortcode 保护');
export const LongTitle = documentStory('long', '长标题与窄屏');
export const Translation = documentStory('review', '译文对照与校对');
export const SaveError: Story = {
  name: '长文保存失败 / 保留输入',
  render: () => <LongArticle />,
  parameters: { failSave: true },
};

function ThreadPreview() {
  const draftPaths = useBrowserDraftPaths(saveContext.value.threadOwner, true);
  const [editing, setEditing] = useState<string>();
  return editing ? (
    <DocumentEditor path={editing} />
  ) : (
    <ThreadDetail path={paths.thread} hasBrowserBackup={draftPaths.has(paths.thread)} onEdit={setEditing} />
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

export const Toolbar: Story = { name: '编辑工具栏 / 模式与字数', render: () => <ToolbarExample /> };
