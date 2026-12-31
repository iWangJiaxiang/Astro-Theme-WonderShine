import type { Choice } from '../shared/choices';
import { displayTitle, isSection } from '../shared/library';
import { translationLocation } from '../shared/translation';
import type { ArticleSummary, ContentLanguages } from '../shared/types';
import { languageName, t } from './i18n';

export function collectionDraftParents(parent: string, items: ArticleSummary[], language: string, config?: ContentLanguages) {
  if (!parent || !config?.languages.includes(language) || config.languages.length < 2) return [];
  const sections = new Map(items.filter(isSection).map(item => [item.path, item]));
  const missing: string[] = [];
  let directory = 'content/collections';
  for (const folder of parent.split('/')) {
    directory += '/' + folder;
    const base = directory + '/_index.md';
    if (sections.has(translationLocation(base, language, config).path)) continue;
    // Match localeSectionWrites: copy the first available language, skipping routing-only indexes for drafts.
    for (const sourceLanguage of config.languages) {
      const source = sections.get(translationLocation(base, sourceLanguage, config).path);
      if (!source) continue;
      if (!source.error && source.render !== false) missing.push(displayTitle(source));
      break;
    }
  }
  return missing;
}

export function collectionDraftHint(missing: string[], language: string) {
  if (!missing.length) return;
  return t('保存时会为「{parents}」新建{language}草稿，沿用原标题和摘要，正文留空。上级公开后，读者才能看到此内容。', {
    count: missing.length,
    parents: missing.join(' / '),
    language: languageName(language),
  });
}

export const documentChoices: Record<string, Choice[]> = {
  layout: [
    { value: 'post', label: '文章' },
    { value: 'empty', label: '普通页面' },
    { value: 'about', label: '关于' },
    { value: 'friends', label: '友链' },
    { value: 'music', label: '音乐' },
    { value: 'equipment', label: '装备' },
    { value: 'wechat', label: '微信' },
    { value: 'archives', label: '归档' },
    { value: 'collection-list', label: '合集分组' },
    { value: 'collection-detail', label: '系列 / 专辑详情' },
    { value: 'collection-content', label: '章节 / 曲目' },
    { value: 'collection-category', label: '合集分类' },
  ],
  generate_feeds: [
    { value: 'inherit', label: '跟随主题默认设置' },
    { value: 'true', label: '启用' },
    { value: 'false', label: '停用' },
  ],
  child_layout: [
    { value: 'collection-content', label: '章节 / 曲目' },
    { value: 'post', label: '文章' },
    { value: 'empty', label: '普通页面' },
  ],
  insert_anchor_links: [
    { value: 'none', label: '不显示' },
    { value: 'left', label: '标题左侧' },
    { value: 'right', label: '标题右侧' },
    { value: 'heading', label: '整个标题' },
  ],
};
