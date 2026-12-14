import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Action, TaskHeader } from '../src/components/design/Controls';
import { LibraryExample, prepareLibrary } from './LibraryExample';
import FormField from '../src/components/FormField';
import { settingsSchemas } from '../shared/settings';
import type { Json } from '../shared/types';
import './studio.css';

const meta = { title: 'Patterns/Flows' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const activity = settingsSchemas.find(group => group.id === 'activity')!;
const introductions = activity.fields.filter(field => field.path.startsWith('extra.activity.'));

function ScopeExample() {
  const [saved, setSaved] = useState<Record<string, Json>>({});
  const [values, setValues] = useState(saved);
  const dirty = introductions.some(field => (saved[field.path] ?? '') !== (values[field.path] ?? ''));
  return <main className="spec-page">
    <TaskHeader scope="页面与布局 / 简体中文" title="动态与时间线" />
    <div className="spec-stack card spec-note">
      <h2>页面说明</h2>
      <p>只影响简体中文的三个列表页。动态正文在「创作 / 动态」中编辑，订阅标题在「站点设置 / 订阅与分发」中维护。</p>
      {introductions.map(field => <FormField key={field.path} name={field.path} label={field.label}
        kind={field.kind} modelValue={values[field.path] ?? ''}
        onUpdateModelValue={value => setValues({ ...values, [field.path]: value })} />)}
      <div className="row">
        <Action tone="primary" disabled={!dirty} onClick={() => setSaved(values)}>保存页面说明</Action>
        <Action disabled={!dirty} onClick={() => setValues(saved)}>撤销修改</Action>
        <small role="status">{dirty ? '有未保存的更改' : '演示数据 · 仅本次有效'}</small>
      </div>
    </div>
  </main>;
}
export const Library: Story = { name: '文章列表与空状态', beforeEach: () => prepareLibrary('article'), render: () => <LibraryExample kind="article" /> };
export const Scope: Story = { name: '页面设置与保存范围', render: () => <ScopeExample /> };
