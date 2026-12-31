import {
  Action,
  StatusBadge,
  TaskHeader,
  TaskRow,
  type StatusLabel,
} from '../src/components';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import './studio.css';

const meta = { title: 'Components/Status' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const groups: { title: string; states: StatusLabel[] }[] = [
  { title: '内容状态', states: ['已发布', '已上线', '草稿', '可发布', '未到发布时间', '上级为草稿', '动态已关闭', '仅作分组'] },
  { title: '待保存的状态变化', states: ['保存后转为草稿', '保存后排期', '保存后设为已发布', '保存后设为可发布'] },
  { title: '校对与异常', states: ['待处理', '已检查', '未校对', '已校对', '需要检查', '日期或时间未填完', '缓存摘要'] },
  { title: '保存进度', states: ['尚未保存', '未保存', '正在保存…', '已保存', '已保存到本地'] },
  { title: '草稿恢复', states: ['有未保存的更改', '未保存，已在浏览器备份'] },
];

function BadgeGallery() {
  return (
    <main className="spec-page spec-stack">
      <TaskHeader title="状态标签" scope="Studio / 组件规范" />
      <p>内容状态说明稿件是否允许发布。保存进度说明改动是否已写入。网站上线还需完成部署。</p>
      <div className="card spec-status-groups">
        {groups.map((group) => (
          <section key={group.title}>
            <h2>{group.title}</h2>
            <div className="row">
              {group.states.map((status) => (
                <StatusBadge key={status} status={status} />
              ))}
            </div>
          </section>
        ))}
      </div>
      <div className="row">
        <StatusBadge compact status="未保存" />
        <StatusBadge compact status="未保存，已在浏览器备份" />
        <StatusBadge compact status="正在保存…" />
        <StatusBadge compact status="已保存到本地" />
      </div>
      <p>点按保存图标，或用 Tab 选中后按回车查看说明。按 Esc 关闭。时钟和文件都表示未保存，文件表示浏览器已有备份。</p>
    </main>
  );
}

function PublicationExample() {
  const [draft, setDraft] = useState(true);
  const [savedDraft, setSavedDraft] = useState(true);
  const changed = draft !== savedDraft;
  return (
    <main className="spec-page spec-stack">
      <TaskHeader title="切换稿件状态" scope="Studio / 演示文稿" />
      <p>点击第一行切换草稿状态，保存后再核对列表。此示例仅修改当前页面的演示数据。</p>
      <div className="card">
        <TaskRow
          title="清晨的渡口"
          detail="文章 / 简体中文"
          status={savedDraft ? '草稿' : '已发布'}
          onClick={() => setDraft(!draft)}
        />
      </div>
      <div className="row" role="status">
        <StatusBadge status={changed ? '未保存' : '已保存'} />
        {changed && <StatusBadge status={draft ? '保存后转为草稿' : '保存后设为已发布'} />}
      </div>
      <div className="row">
        <Action disabled={!changed} onClick={() => setDraft(savedDraft)}>
          撤销更改
        </Action>
        <Action tone="primary" disabled={!changed} onClick={() => setSavedDraft(draft)}>
          保存更改
        </Action>
      </div>
    </main>
  );
}

export const Gallery: Story = { name: '颜色、图标与文字', render: () => <BadgeGallery /> };
export const Publication: Story = { name: '已保存与已发布', render: () => <PublicationExample /> };
