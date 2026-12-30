import {
  Action,
  ContentGroupSummary,
  DebugSettings,
  ContentGroupToggle,
  DateTimeInput,
  ErrorNotice,
  FormField,
  Glass,
  SwitchField,
  LoadingState,
  Modal,
  PublicationDateField,
  RecommendationField,
  SaveButton,
  SelectionField,
  SettingsSection,
  SectionNav,
  StudioMenu,
  TaskHeader,
  TaskRow,
  Toast,
  useStudioPrompt,
  ValueEditor,
  WorkspaceFiles,
} from '../src/components';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { studioMenuGroups } from '../src/components/design/navigation';
import type { Json } from '../shared/types';
import type { MergeChoices } from '../shared/workspace';
import type { SaveMode } from '../shared/save';
import { blogStyleFields, settingsSchemas } from '../shared/settings';
import './studio.css';

const meta = {
  title: 'Components/Library',
  decorators: [
    (Story) => (
      <main className="spec-page">
        <Story />
      </main>
    ),
  ],
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Button = {
  name: '操作按钮',
  component: Action,
  args: { tone: 'primary', icon: 'plus', children: '新建内容', disabled: false, busy: false },
  argTypes: { tone: { control: 'select', options: ['primary', 'secondary', 'danger', 'quiet'] } },
  render: (args: React.ComponentProps<typeof Action>) => <Action {...args} />,
};

function MaterialExample() {
  const [strong, setStrong] = useState(false);
  return (
    <div className="spec-stack">
      <Glass className="spec-note" intensity={strong ? 'strong' : 'default'}>
        <SwitchField label="增强内容对比度" checked={strong} onChange={setStrong} />
      </Glass>
      <Glass variant="liquid" className="spec-note row">
        <Action tone="quiet" icon="pen" onClick={() => setStrong(false)}>默认</Action>
        <Action tone="quiet" icon="eye" onClick={() => setStrong(true)}>增强</Action>
      </Glass>
    </div>
  );
}

export const Material: Story = { name: '玻璃材质与对比度', render: () => <MaterialExample /> };

function MenuExample() {
  const [current, setCurrent] = useState('home');
  const groups = studioMenuGroups({ groups: settingsSchemas, workspace: true });
  return (
    <div className="spec-menu-sample card ws-menu">
      <StudioMenu groups={groups} current={current} onNavigate={setCurrent} />
    </div>
  );
}
export const Menu: Story = { name: '菜单、子菜单与搜索', render: () => <MenuExample /> };

function DisclosureExample() {
  const [choices, setChoices] = useState<MergeChoices>({});
  const path = 'content/articles/first-post/index.zh-CN.md';
  const [labels, setLabels] = useState<Json>(['喜欢记录城市里的散步路线']);
  const [groups, setGroups] = useState<Json>([
    { display_name: '独立博客', links: [{ display_name: '潮汐笔记', url: 'https://tide.example.com' }] },
  ]);
  const [menu, setMenu] = useState<Json>([
    { name: '探索', menus: [{ name: '时间线', href: '/timeline/' }] },
  ]);
  const [open, setOpen] = useState(false);
  return (
    <div className="spec-stack">
      <details className="card spec-note">
        <ContentGroupSummary>发布说明</ContentGroupSummary>
        <p>草稿会保留草稿状态。提交后仍需部署。</p>
        <WorkspaceFiles paths={[
          'content/articles/first-post/index.md',
          'content/articles/first-post/index.zh-CN.md',
          'content/collections/travel-notes/沿海骑行的第一天.md',
          'config.toml',
        ]} />
      </details>
      <details className="card spec-note">
        <ContentGroupSummary>处理合并冲突</ContentGroupSummary>
        <WorkspaceFiles
          changes={[{ path, line: 5, before: '清晨出发，沿河骑行。', after: '午后出发，经过旧车站。' }]}
          merge={{ files: [{ path, local: true, remote: true }], choices, onChange: setChoices }}
        />
      </details>
      <details className="card spec-note">
        <ContentGroupSummary chevron>WonderShine Studio</ContentGroupSummary>
        <DebugSettings inline />
      </details>
      <ContentGroupToggle expanded={open} aria-controls="sample-panel" onClick={() => setOpen(!open)}>
        更多属性
      </ContentGroupToggle>
      <ValueEditor name="groups" label="友链分组" value={groups} onChange={setGroups} />
      <ValueEditor name="extra.about.author_info_right_tags" label="右侧个人标签" value={labels} onChange={setLabels} />
      <div id="sample-panel" hidden={!open}>
        <ValueEditor name="menu.nav_menu" label="顶部导航" value={menu} onChange={setMenu} />
      </div>
    </div>
  );
}
function RecommendationExample() {
  const [paths, setPaths] = useState(['first.md', 'draft.md', 'old.md']);
  const article = { date: '2025-01-01', draft: false, kind: 'article' as const, tags: [], categories: [] };
  return (
    <RecommendationField name="geo.recommend_posts" paths={paths} geo language="zh-CN" onChange={setPaths}
      posts={[
        { ...article, path: 'first.md', title: 'First chapter', lang: 'en', translationKey: 'first' },
        { ...article, path: 'first.zh-CN.md', title: '第一章', lang: 'zh-CN', translationKey: 'first' },
        { ...article, path: 'draft.md', title: '海边的夏天', draft: true },
        { ...article, path: 'next.md', title: '旅行计划' },
      ]} />
  );
}

export const Recommendations: Story = { name: '推荐选文', render: () => <RecommendationExample /> };
export const Disclosure: Story = { name: '折叠区域', render: () => <DisclosureExample /> };

function FieldExample() {
  const [friend, setFriend] = useState<Json>({ logo: 'https://example.org/avatar.png' });
  const [values, setValues] = useState<Record<string, Json>>({});
  return (
    <div className="settings-groups">
      <SettingsSection title="博客样式">
        {blogStyleFields.map((field) => (
          <FormField
            key={field.path}
            name={field.path}
            label={field.label}
            kind={field.kind}
            value={values[field.path] ?? field.default}
            onChange={(value) => setValues({ ...values, [field.path]: value })}
          />
        ))}
      </SettingsSection>
      <SettingsSection title="友链图标">
        <ValueEditor name="groups.0.links.0" label="友链" value={friend} onChange={setFriend} />
      </SettingsSection>
    </div>
  );
}
export const Fields: Story = { name: '主题色、字体与模式', render: () => <FieldExample /> };

function SelectionExample() {
  const [tags, setTags] = useState<string | string[]>(['design']);
  const [newTags, setNewTags] = useState<string[]>([]);
  return (
    <SelectionField
      label="标签"
      name="taxonomies.tags"
      multiple
      value={tags}
      onChange={setTags}
      unsavedValues={newTags}
      createOption={async value => {
        setNewTags(previous => [...new Set([...previous, value])]);
        return { value, label: value };
      }}
      options={[
        { value: 'design', label: '设计' },
        { value: 'travel', label: '旅行' },
        { value: 'writing', label: '写作与编辑工作流中的长标签示例' },
      ]}
    />
  );
}
export const Selection: Story = { name: '多选与长标签', render: () => <SelectionExample /> };

function DateInputsExample() {
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  return (
    <div className="date-inputs">
      <div className="field">
        <small>日期（可尝试 2 月 30 日并修正）</small>
        <DateTimeInput type="date" aria-label="日期" value={date} onChange={setDate} />
      </div>
      <div className="field">
        <small>时间（输入时分，秒默认为 00）</small>
        <DateTimeInput type="time" aria-label="时间" value={time} onChange={setTime} />
        <small>{time || '未设置时间'}</small>
      </div>
    </div>
  );
}
export const DateInputs: Story = { name: '日期与时间输入', render: () => <DateInputsExample /> };

function DateExample() {
  const [date, setDate] = useState('2026-12-01T04:00:00Z');
  return <PublicationDateField value={date} onChange={setDate} />;
}
export const DateField: Story = { name: '发布时间', render: () => <DateExample /> };

function SaveExample() {
  const [mode, setMode] = useState<SaveMode>('local');
  const [saved, setSaved] = useState('博客');
  const [draft, setDraft] = useState('我的博客');
  return (
    <div className="spec-stack">
      <TaskHeader title="基本信息" scope="示例 / Ctrl+S 或 ⌘S 仅保存到本次演示" />
      <label className="field">
        站点名称
        <input value={draft} onChange={(event) => setDraft(event.target.value)} />
      </label>
      <SaveButton
        mode={mode}
        onModeChange={setMode}
        dirty={draft !== saved}
        disabled={!draft.trim() || draft === saved}
        onSave={() => setSaved(draft)}
      />
      <p role="status">{draft === saved ? '已保存到演示工作区' : '尚未保存'} / 线上内容没有变化</p>
    </div>
  );
}
export const Save: Story = { name: '保存与脏状态', render: () => <SaveExample /> };

function DeleteExample() {
  const { prompt, showPrompt } = useStudioPrompt();
  const [title, setTitle] = useState('河畔散步');
  function rename() {
    showPrompt({
      title: '修改标题',
      input: { label: '标题', value: title },
      action: '确定',
      onConfirm: setTitle,
    });
  }
  const [open, setOpen] = useState(false);
  const [removed, setRemoved] = useState(false);
  if (removed)
    return (
      <div className="spec-stack">
        <p role="status">已从示例中移除简体中文版本。</p>
        <Action onClick={() => setRemoved(false)}>还原示例</Action>
      </div>
    );
  return (
    <>
      {prompt}
      <p>{title}</p>
      <Action onClick={rename}>修改标题</Action>
      <Action tone="danger" onClick={() => setOpen(true)}>
        删除当前译文
      </Action>
      {open && (
        <Modal
          label="删除当前译文"
          className="spec-modal"
          onCancel={() => setOpen(false)}
          initialFocus=".cancel-delete"
        >
          <h2>删除《{title}》的简体中文译文？</h2>
          <p>保留英文原文和媒体文件。</p>
          <div className="row">
            <Action className="cancel-delete" onClick={() => setOpen(false)}>取消</Action>
            <Action
              tone="danger"
              onClick={() => {
                setRemoved(true);
                setOpen(false);
              }}
            >
              删除译文
            </Action>
          </div>
        </Modal>
      )}
    </>
  );
}
export const Confirmation: Story = { name: '删除范围与确认', render: () => <DeleteExample /> };

export const Loading = {
  name: '启动页、骨架屏与操作等待状态',
  render: (args: React.ComponentProps<typeof LoadingState>) => args.layout?.startsWith('composer')
    ? <section className="card thread-composer"><LoadingState {...args} /></section>
    : <LoadingState {...args} />,
  args: { layout: 'launch', label: '正在打开创作中心…', compact: false },
  argTypes: {
    layout: {
      control: 'select',
      options: [
        'launch', 'menu', 'language', 'recent', 'list', 'media', 'composer', 'composer-recovery', 'editor',
        'detail', 'text', 'settings', 'fields', 'workspace', 'login', 'operation',
      ],
    },
  },
};

function OperationExample() {
  const [waiting, setWaiting] = useState(true);
  return (
    <div className="spec-stack">
      <LoadingState layout="operation" label="正在发布…" />
      <LoadingState layout="operation" label={{ key: '正在同步分支 {branch}…', params: { branch: 'main' } }} />
      {waiting ? (
        <LoadingState layout="operation" label="正在翻译并保存正文…" onStop={() => setWaiting(false)} />
      ) : (
        <Action onClick={() => setWaiting(true)}>重新翻译</Action>
      )}
    </div>
  );
}

export const Operation: Story = { name: '发布、同步与翻译进度', render: () => <OperationExample /> };

function StatusExample() {
  const [state, setState] = useState('加载中');
  return (
    <div className="spec-stack">
      <div className="row">
        {['加载中', '空列表', '加载失败', '正常'].map((label) => (
          <Action
            key={label}
            tone={label === state ? 'primary' : 'secondary'}
            aria-pressed={label === state}
            onClick={() => setState(label)}
          >
            {label}
          </Action>
        ))}
      </div>
      {state === '加载中' && <LoadingState label="正在加载站点…" compact />}
      {state === '空列表' && <p role="status">没有匹配的文章，请调整搜索条件。</p>}
      {state === '加载失败' && (
        <>
          <ErrorNotice message="请求失败，请稍后再试" source="文章" />
          <Action onClick={() => setState('正常')}>重试</Action>
        </>
      )}
      {state === '正常' && (
        <div className="card">
          <Toast>内容已加载</Toast>
          <TaskRow
            icon="folder"
            title="从写作到发布，一个非常长的标题也应在窄屏完整换行"
            detail="简体中文"
            status="草稿"
            onClick={() => setState('加载中')}
          />
        </div>
      )}
    </div>
  );
}
export const Feedback: Story = { name: '加载、空、错误与恢复', render: () => <StatusExample /> };

function SettingsExample() {
  const [title, setTitle] = useState<Json>('WonderShine');
  const [description, setDescription] = useState<Json>('记录日常与灵感。');
  const [draft, setDraft] = useState<Json>(true);
  return (
    <div className="settings-groups">
      <SettingsSection title="基本信息">
        <FormField name="title" label="站点名称" value={title} onChange={setTitle} />
        <FormField name="author" label="作者" disabled value="Alex" onChange={() => {}} />
        <FormField
          name="description"
          label="站点简介"
          kind="textarea"
          className="full-width"
          value={description}
          onChange={setDescription}
        />
      </SettingsSection>
      <SettingsSection title="内容属性" collapsible>
        <FormField
          name="draft"
          label="保留为草稿"
          kind="boolean"
          hint="草稿不会出现在公开页面。"
          value={draft}
          onChange={setDraft}
        />
      </SettingsSection>
    </div>
  );
}

export const Settings: Story = { name: '设置分组、输入框和开关', render: () => <SettingsExample /> };

function SectionExample() {
  const [current, select] = useState('site');
  const items = [
    { id: 'site', label: '基本信息' },
    { id: 'author', label: '作者身份', changed: true },
    { id: 'copyright', label: '文章版权' },
    { id: 'brand', label: '站点视觉' },
    { id: 'contact', label: '联系与备案' },
  ];
  return (
    <div className="spec-stack">
      <SectionNav label="站点信息" items={items} current={current} onSelect={select} describedBy="section-note" />
      <div id="section-note">{items.find(item => item.id === current)?.label}</div>
    </div>
  );
}
export const SectionNavigation: Story = { name: '页内导航', render: () => <SectionExample /> };
