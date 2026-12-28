import { useRef } from 'react';
import { localizedPostChoices } from '../recommendations';
import type { ArticleSummary } from '../../shared/types';
import { useTranslation } from '../i18n';
import { isPublishedContent } from '../thread-detail';
import { Action, OrderButtons } from './design/Controls';
import SelectionField from './SelectionField';

type Props = {
  name: string;
  paths: string[];
  posts: ArticleSummary[];
  language?: string;
  timezone?: string;
  geo?: boolean;
  onChange(paths: string[]): void;
};

export default function RecommendationField({ name, paths, posts, language, timezone, geo, onChange }: Props) {
  const t = useTranslation();
  const list = useRef<HTMLDivElement>(null);
  const choices = localizedPostChoices(posts, language, timezone);
  const chosen = new Set<ArticleSummary>();
  const seen = new Set<string>();
  const now = Date.now();
  let eligible = 0;
  const rows = paths.map(path => {
    const target = choices.resolve(path);
    const key = target?.path ?? path;
    let issue = '';
    if (!path) issue = t('未选择作品');
    else if (!choices.byPath.has(path)) issue = t('找不到原文件');
    else if (!target) issue = t('缺少当前语言的译文');
    else if (seen.has(key)) issue = t('重复选择了同一作品');
    else if (target.parentDraft && !target.draft) issue = t('上级公开后才会显示');
    else if (!isPublishedContent(target, now, timezone)) issue = geo ? t('发布后才可收录') : t('发布后才会显示');
    else if (geo && target.excludeMarkdown) issue = t('该页禁止抓取或没有可收录的正文');
    else if (geo && eligible >= 6) issue = t('超出前 6 篇');
    else eligible++;
    if (target) chosen.add(target);
    seen.add(key);
    const option = target ? choices.choice(target, path) : { value: path, label: path };
    return { path, issue, option };
  });
  const available = choices.options().filter(choice => !chosen.has(choices.resolve(choice.value)!));
  const addLabel = geo ? t('添加文章与章节') : t('添加推荐文章');

  function focusRow(index: number) {
    requestAnimationFrame(() => {
      const root = list.current;
      const button = root?.querySelectorAll<HTMLButtonElement>('.recommendation-row .choice-trigger')[index]
        ?? root?.querySelector<HTMLButtonElement>('.recommendation-add .choice-trigger');
      button?.focus({ preventScroll: true });
      button?.scrollIntoView({ block: 'center' });
    });
  }

  function select(value: string | string[], index: number) {
    if (typeof value !== 'string' || !available.some(option => option.value === value)) return;
    const next = [...paths];
    next[index] = value;
    onChange(next);
    focusRow(index);
  }

  return (
    <div className="recommendations" ref={list}>
      <small className="muted" role="status">
        {geo ? t('手选可收录 {count}/6 篇，其余按发布日期补足。', { count: eligible })
          : t('推荐列表为空或主题使用最新文章模式时，首页会展示当前语言的最新文章。')}
      </small>
      {rows.map(({ path, issue, option }, index) => {
        const title = option.label || t('未选择作品');
        return (
          <div className="recommendation-row" key={index}>
            <SelectionField compact name={name + '.' + index} label={t('第 {count} 篇', { count: index + 1 })}
              options={path ? [option, ...available] : available} value={path} allowCustomValues={false}
              onChange={value => select(value, index)} />
            <OrderButtons title={title} index={index} count={paths.length}
              findRow={position => list.current?.querySelectorAll('.recommendation-row')[position]}
              onMove={position => {
                const next = [...paths];
                next.splice(index, 1);
                next.splice(position, 0, path);
                onChange(next);
              }} />
            <Action tone="quiet" icon="trash" aria-label={t('移除「{title}」', { title })}
              onClick={() => {
                onChange(paths.filter((_, position) => position !== index));
                focusRow(Math.min(index, paths.length - 2));
              }} />
            {issue && <small className="danger">{issue}</small>}
          </div>
        );
      })}
      <div className="recommendation-add">
        {available.length ? (
          <SelectionField compact icon="plus" name={name + '.add'} label={addLabel} value=""
            allowCustomValues={false} options={available} onChange={value => select(value, paths.length)} />
        ) : <small className="muted">{t('当前语言没有更多可选作品。')}</small>}
      </div>
    </div>
  );
}
