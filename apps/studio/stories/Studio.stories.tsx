import { ContentGroupSummary } from '../src/components/ContentGroup';
import { BrandMark } from '../src/components/design/BrandMark';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef, useState } from 'react';
import { Action, TaskHeader, TaskRow } from '../src/components/design/Controls';
import { destinations, type Destination } from '../src/components/design/navigation';
import { StudioMenu } from '../src/components/design/StudioMenu';
import Modal from '../src/components/Modal';
import Icon from '../src/components/Icon';
import { catalog, metadata, studioFields, type CatalogEntry } from './catalog';
import './studio.css';

const meta = { title: 'Design/Studio' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const content = {
  article: ['文章', 'content/articles/', '标题、正文、摘要、封面与译文在同一个文稿内维护。'],
  thread: ['动态', 'content/threads/', '编辑短文、关联话题与文章。标题可选，发布前检查时间。'],
  topic: ['话题', 'content/topics/', '话题有独立介绍。关联时匹配文稿语言，与文章分类分开管理。'],
  collection: ['合集', 'content/collections/', '依次进入栏目、系列和章节。先选择父级，再创建下一级。'],
  media: ['媒体库', 'public/ · src/assets/ · 文稿目录', '上传会单独保存文件。选择图片后，仍需保存使用它的文稿。'],
  page: ['全部页面', 'content/pages/', '普通页面编辑正文。选择模板页面后进入对应的共享组件设置。'],
  workspace: ['工作区与发布', 'Git 工作区', '先保存到工作区，再核对待发送文件和目标分支。推送成功后还需等待部署。'],
  account: ['账号与调试', '当前会话', '查看身份、打开调试日志或退出登录。'],
  appearance: ['Studio 外观与语言', '当前浏览器', '界面语言、明暗模式、主题色和字体只影响本设备。'],
  help: ['使用指南', '帮助', '按建站、创作、发布和恢复任务组织指引。'],
} as const;

function fieldScope(entry: CatalogEntry) {
  if (entry.kind === 'file') return '文件配置';
  if (entry.file === 'Markdown') return '文稿属性';
  return entry.localized ? '可按语言覆盖' : '全站共享';
}

function FieldList({ fields }: { fields: CatalogEntry[] }) {
  return <div className="card spec-fields">
    {fields.map(entry => {
      const parent = destinations.find(item => item.id === entry.destination);
      return <details key={entry.file + entry.path}>
        <ContentGroupSummary>
          <strong>{entry.label}</strong>
          <span className="spec-scope">{entry.file === 'Markdown' ? '内容编辑器' : parent?.label} · {fieldScope(entry)}</span>
          <code>{entry.path}</code>
        </ContentGroupSummary>
        <p>{entry.hint}</p>
        <p>{entry.file}　/　{entry.sources.join('、')}</p>
      </details>;
    })}
  </div>;
}

function Catalog() {
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState('全部');
  const options = ['全部', '表单', '重复入口', '文件配置', '文稿属性'];
  const fields = [...catalog, ...metadata].filter(entry => {
    if (mode === '重复入口' && entry.sources.length === 1) return false;
    if (mode === '表单' && !studioFields.includes(entry)) return false;
    if (['文件配置', '文稿属性'].includes(mode) && mode !== fieldScope(entry)) return false;
    const parent = destinations.find(item => item.id === entry.destination);
    return [entry.path, entry.label, entry.file, ...entry.sources, parent?.label, parent?.group]
      .join(' ').toLowerCase().includes(query.trim().toLowerCase());
  });
  return <main className="spec-page">
    <TaskHeader title="配置索引" scope="新菜单归属 · 展开查看现有入口和文件" />
    <p>共 {studioFields.length} 个独立表单字段，{metadata.length} 个文稿属性。结构化列表按容器计，文件配置取自主题默认值、演示站和渲染器。</p>
    <label className="ws-search"><Icon name="search" size={18} />
      <input aria-label="搜索配置" placeholder="搜索标签、原入口、路径或文件" type="search"
        value={query} onChange={event => setQuery(event.target.value)} />
    </label>
    <div className="row">{options.map(option =>
      <Action key={option} aria-pressed={mode === option} tone={mode === option ? 'primary' : 'secondary'}
        onClick={() => setMode(option)}>{option}</Action>)}</div>
    <p role="status">{fields.length} 项</p>
    <FieldList fields={fields} />
  </main>;
}

function Studio({ start = 'home' }: { start?: Destination }) {
  const [current, setCurrent] = useState(start);
  const [menuOpen, setMenuOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const focus = useRef<HTMLElement>(null);
  const destination = destinations.find(item => item.id === current)!;
  const fields = catalog.filter(entry => entry.destination === current);
  const task = current in content ? content[current as keyof typeof content] : null;
  function navigate(id: Destination) {
    setCurrent(id);
    setMenuOpen(false);
    setCreating(false);
    requestAnimationFrame(() => {
      focus.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    });
  }
  const menu = <StudioMenu key={destination.group} current={current} onNavigate={navigate} />;
  return <div className="spec-shell">
    <aside>
      <div className="spec-brand"><BrandMark /><span>WonderShine<br />Studio</span></div>
      {menu}
    </aside>
    <div className="spec-canvas">
      <div className="spec-bar">
        <Action className="spec-mobile" tone="quiet" icon="menu" onClick={() => setMenuOpen(true)}>菜单</Action>
        <span>{destination.group} / {destination.label}</span>
        <small>演示站点</small>
      </div>
      <main ref={focus} tabIndex={-1} className="spec-page">
        {current === 'home' ? <>
          <TaskHeader title="工作台" scope="个人博客 · 简体中文">
            <Action tone="primary" icon="plus" onClick={() => setCreating(true)}>新建内容</Action>
          </TaskHeader>
          <div className="spec-grid">
            <section>
              <h2>继续创作</h2>
              <div className="card">
                <TaskRow title="留一个地方，安放想法" detail="文章 · 今天 10:32" status="草稿" onClick={() => navigate('article')} />
                <TaskRow title="河畔散步" detail="动态 · 昨天 16:45" status="需要检查" onClick={() => navigate('thread')} />
                <TaskRow title="使用手册" detail="合集 · 3 个章节" onClick={() => navigate('collection')} />
              </div>
            </section>
            <section>
              <h2>发布前检查</h2>
              <div className="card spec-note">
                <Icon name="sync" size={22} /><h3>2 个文件已保存</h3>
                <p>改动仍在工作区，线上内容没有变化。</p>
                <Action onClick={() => navigate('workspace')}>查看待发布文件</Action>
              </div>
            </section>
          </div>
          <h2>维护站点</h2>
          <div className="card">
            <TaskRow title="首页与推荐" detail="调整首页展示的文章与推荐卡片" onClick={() => navigate('recommendations')} />
            <TaskRow title="博客外观" detail="为读者设置主题色、字体和显示效果" onClick={() => navigate('style')} />
          </div>
        </> : <>
          <TaskHeader title={destination.label} scope={task?.[1] || '菜单方案 · 归属与影响范围'} />
          {task && <p>{task[2]}</p>}
          {current === 'page' && <div className="card">{destinations.filter(item =>
            ['about', 'friends', 'equipment', 'music', 'wechat', 'sidebar'].includes(item.id)).map(item =>
            <TaskRow key={item.id} title={item.label} detail="查看共享设置" onClick={() => navigate(item.id)} />)}</div>}
          {current === 'article' && <FieldList fields={metadata} />}
          {fields.length > 0 && <FieldList fields={fields} />}
          <Action className="spec-return" icon="chevron-left" onClick={() => navigate('home')}>返回工作台</Action>
        </>}
      </main>
    </div>
    {menuOpen && <Modal className="spec-modal" label="选择菜单" onCancel={() => setMenuOpen(false)}>
      <Action tone="quiet" icon="close" onClick={() => setMenuOpen(false)}>关闭菜单</Action>{menu}
    </Modal>}
    {creating && <Modal className="spec-modal" label="新建内容" onCancel={() => setCreating(false)}>
      <h2>新建内容</h2>
      <TaskRow title="文章" detail="长文、摘要和封面" onClick={() => navigate('article')} />
      <TaskRow title="动态" detail="短文、图片和话题" onClick={() => navigate('thread')} />
      <TaskRow title="页面" detail="独立正文或模板" onClick={() => navigate('page')} />
      <Action tone="quiet" onClick={() => setCreating(false)}>取消</Action>
    </Modal>}
  </div>;
}

export const Workbench: Story = { name: '工作台与菜单方案', render: () => <Studio /> };
export const Inventory: Story = { name: '主题与内容配置索引', render: () => <Catalog /> };
export const Mobile: Story = {
  name: '手机 · 页面与布局', globals: { viewport: { value: '390', isRotated: false } },
  render: () => <Studio start="page" />,
};
