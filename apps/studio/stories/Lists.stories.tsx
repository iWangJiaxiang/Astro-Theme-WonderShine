import type { Meta, StoryObj } from '@storybook/react-vite';
import type { LibraryKind } from '../src/library-state';
import { LibraryExample, prepareLibrary } from './LibraryExample';

const meta = {
  title: 'Lists/Studio',
  component: LibraryExample,
  argTypes: { kind: { control: false } },
  beforeEach(context) {
    return prepareLibrary(context.initialArgs.kind, context.parameters.mode);
  },
} satisfies Meta<typeof LibraryExample>;
export default meta;

function listStory(kind: LibraryKind, name: string, mode = 'normal'): StoryObj<typeof meta> {
  return { name, args: { kind }, parameters: { mode } };
}

export const Articles = listStory('article', '文章 / 展开搜索、清空与分页');
export const Threads = listStory('thread', '动态 / 快速发布和详情');
export const Topics = listStory('topic', '话题 / 创建和更新时间');
export const Collections = listStory('collection', '合集 / 目录与跨层级搜索');
export const Pages = listStory('page', '页面 / 标题与路径');
export const Long = listStory('article', '长标题、长标签与异常文件', 'long');
export const Empty = listStory('topic', '没有话题', 'empty');
export const EnglishArticles = listStory('article', '英文 / 文章编辑与删除', 'english');
export const English = listStory('thread', '英文 / 状态与操作', 'english');
