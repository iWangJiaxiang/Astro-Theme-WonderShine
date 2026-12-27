import { useState } from 'react';
import {
  orderedSocialLinks, socialPositions, socialProfileUrl, socialWebUrl,
  type SocialDirectory, type SocialLink, type SocialPosition,
} from '../../../../packages/theme/src/lib/social';
import type { Json, Settings } from '../../shared/types';
import { languageName, useTranslation } from '../i18n';
import { Action, SwitchField } from './design/Controls';
import { useStudioPrompt } from './design/Prompt';
import Modal from './Modal';
import SelectionField from './SelectionField';
import FormField from './FormField';

const positionLabels = {
  sidebar: '侧栏资料卡',
  footer_left: '页脚 Logo 左侧',
  footer_right: '页脚 Logo 右侧',
  geo: 'GEO',
};

type Props = {
  settings: Settings;
  values: Record<string, Json>;
  onChange(changes: Record<string, Json>): void;
};

type LinkDraft = {
  link: SocialLink;
  positions: SocialPosition[];
  translations: Record<string, string>;
};

export default function SocialLinksField({ settings, values, onChange }: Props) {
  const t = useTranslation();
  const { prompt, showPrompt } = useStudioPrompt();
  const [filter, setFilter] = useState<SocialPosition | 'all'>('all');
  const [draft, setDraft] = useState<LinkDraft>();
  const directory = values['extra.social'] as SocialDirectory;
  const info = settings.social;
  const translations = settings.fields.filter(field => field.path.endsWith('.social.labels'));
  const visible = filter === 'all' ? directory.links : orderedSocialLinks(directory, filter);
  const positions = (id: string) => socialPositions.filter(position => directory[position].includes(id));

  function edit(link?: SocialLink) {
    const entry = link ?? { id: 'link-' + Date.now().toString(36), name: '', url: '', icon: 'icon-link' };
    const names: Record<string, string> = {};
    for (const field of translations) {
      const labels = values[field.path] as Record<string, string>;
      names[field.path] = labels?.[entry.id] ?? '';
    }
    setDraft({
      link: entry,
      positions: link ? positions(link.id) : filter === 'all' ? [] : [filter],
      translations: names,
    });
  }

  function move(position: SocialPosition, index: number, offset: number) {
    const order = [...directory[position]];
    const [id] = order.splice(index, 1);
    order.splice(index + offset, 0, id);
    onChange({ 'extra.social': { ...directory, [position]: order } });
  }

  function apply(change: LinkDraft, remove = false) {
    const { link } = change;
    const id = link.id;
    const publicPage = Boolean(socialProfileUrl(link.url));
    const item = {
      ...link, url: link.url.trim(), name: link.name.trim(),
      author_profile: publicPage && !!link.author_profile,
    };
    const links = [...directory.links];
    const index = links.findIndex(entry => entry.id === id);
    if (remove) links.splice(index, 1);
    else if (index < 0) links.push(item);
    else links[index] = item;

    const next = { ...directory, links };
    for (const position of socialPositions) {
      const selected = !remove && change.positions.includes(position) && (position !== 'geo' || publicPage);
      if (!selected) next[position] = directory[position].filter(entry => entry !== id);
      else if (!directory[position].includes(id)) next[position] = [...directory[position], id];
    }
    const updates: Record<string, Json> = { 'extra.social': next };
    for (const [path, name] of Object.entries(change.translations)) {
      const labels = { ...values[path] as Record<string, string> };
      if (!remove && name.trim()) labels[id] = name.trim();
      else delete labels[id];
      updates[path] = labels;
    }
    onChange(updates);
    setDraft(undefined);
  }

  function editor(change: LinkDraft) {
    const { link } = change;
    const original = directory.links.find(entry => entry.id === link.id);
    const title = original ? t('编辑社交链接') : t('添加社交链接');
    const address = socialWebUrl(link.url);
    const publicPage = !!socialProfileUrl(link.url);
    const duplicated = address && directory.links.some(entry => entry.id !== link.id && socialWebUrl(entry.url) === address);
    const custom = link.option_social_data === 'custom';
    const iconError = !custom && link.icon !== original?.icon && !/^[\w -]*$/.test(link.icon ?? '');
    let error = '';
    if (!link.name.trim()) error = t('请填写链接名称。');
    else if (!address) error = t('请填写不含凭据的 HTTP(S) 地址、站内路径或 mailto 邮箱。');
    else if (duplicated) error = t('该网址已经存在，请直接编辑已有链接。');
    else if (iconError) error = t('请填写图标类名。');

    function updateLink(fields: Partial<SocialLink>) {
      setDraft({ ...change, link: { ...link, ...fields } });
    }
    function remove() {
      const targets = positions(link.id).map(position => t(positionLabels[position]));
      if (original?.author_profile) targets.push(t('作者本人主页'));
      showPrompt({
        title: t('删除「{title}」？', { title: original?.name || link.name }),
        message: targets.length ? t('将同时移除以下位置的引用和名称翻译。{positions}', { positions: targets.join(' / ') }) : undefined,
        action: t('删除'), destructive: true, onConfirm: () => apply(change, true),
      });
    }

    return (
      <Modal className="creation-modal entry-dialog" label={title} initialFocus="input" onCancel={() => setDraft(undefined)}>
        <header>
          <h2>{title}</h2>
          <Action tone="quiet" onClick={() => setDraft(undefined)}>{t('取消')}</Action>
        </header>
        <div className="entry-fields social-fields">
          <FormField name="social.name" label={t('默认名称')} value={link.name} onChange={value => updateLink({ name: String(value) })} />
          {translations.map(field => (
            <FormField key={field.path} name={field.path} value={change.translations[field.path]}
              label={t('{language}名称（可选）', { language: languageName(field.label) })}
              onChange={value => setDraft({ ...change, translations: { ...change.translations, [field.path]: String(value) } })} />
          ))}
          <FormField name="social.address" label={t('链接地址')} value={link.url} onChange={value => updateLink({ url: String(value) })} />
          {custom ? <small>{t('保留原有的自定义页脚图标。')}</small> : (
            <FormField name="social.icon" label={t('图标')} value={link.icon ?? ''} onChange={value => updateLink({ icon: String(value) })} />
          )}
          {socialPositions.map(position => (
            <SwitchField key={position} name={'social.' + position}
              label={position === 'geo' ? t('选入 GEO 社交媒体区') : t(positionLabels[position])}
              checked={change.positions.includes(position) && (position !== 'geo' || publicPage)}
              disabled={position === 'geo' && !publicPage}
              onChange={enabled => setDraft({
                ...change, positions: enabled ? [...change.positions, position] : change.positions.filter(item => item !== position),
              })} />
          ))}
          <SwitchField name="social.author_profile" label={t('作者本人主页')} checked={publicPage && !!link.author_profile}
            disabled={!publicPage} hint={t('写入网页的 Person.sameAs。订阅源、项目仓库和分享短链不代表作者身份。')}
            onChange={enabled => updateLink({ author_profile: enabled })} />
          {address && !publicPage && <small>{t('该地址仅用于网页，应用后将取消 GEO 和本人主页标记。')}</small>}
        </div>
        <footer>
          <small role="status">{error || t('应用后请在页面保存更改。')}</small>
          {original && <Action tone="quiet" className="danger" icon="trash" onClick={remove}>{t('删除')}</Action>}
          <Action tone="primary" className="apply-entry" disabled={!!error} onClick={() => apply(change)}>{t('应用更改')}</Action>
        </footer>
      </Modal>
    );
  }

  return (
    <div className="full-width social-links">
      {info?.oldVersion && <p className="notice small">{t('当前主题 {version} 不支持共享社交链接。请先升级主题，旧版仍读取原字段。', { version: info.oldVersion })}</p>}
      {info?.legacy && <p className="notice small">{t('正在沿用旧配置。修改链接并保存时会统一管理，保留原字段。请先升级主题。')}</p>}
      {!!info?.overrides.length && <p className="notice small">{t('以下语言仍沿用自己的网页链接。{languages}', { languages: info.overrides.join(', ') })}</p>}
      {info?.geoEnabled === false && <p className="muted small">{t('GEO 或全站抓取已关闭，恢复后才会生成社交区。')}</p>}
      <div className="social-tools">
        <SelectionField name="social.position" label={t('展示位置')} value={filter}
          options={[{ value: 'all', label: t('全部链接') }, ...socialPositions.map(position => ({ value: position, label: t(positionLabels[position]) }))]}
          onChange={value => setFilter(value as typeof filter)} />
        <Action icon="plus" aria-haspopup="dialog" onClick={() => edit()}>{t('添加社交链接')}</Action>
      </div>
      <small className="muted">{t('按展示位置筛选后可以单独排序。点击名称可编辑链接和作者身份。')}</small>
      {visible.map((record, index) => {
        const link = directory.links.find(entry => entry.id === record.id)!;
        const targets = positions(link.id).map(position => t(positionLabels[position]));
        if (link.author_profile) targets.push(t('作者本人主页'));
        return (
          <div className="social-row" key={link.id}>
            <Action tone="quiet" className="social-name" aria-haspopup="dialog" onClick={() => edit(link)}>
              <span><strong>{link.name}</strong><small>{link.url}</small><small>{targets.join(' / ') || t('未选择展示位置')}</small></span>
            </Action>
            {filter !== 'all' && visible.length > 1 && (
              <div className="friend-order">
                <Action tone="quiet" icon="moveUp" aria-label={t('上移「{title}」', { title: link.name })}
                  disabled={index === 0} onClick={() => move(filter, index, -1)} />
                <Action tone="quiet" icon="moveDown" aria-label={t('下移「{title}」', { title: link.name })}
                  disabled={index === visible.length - 1} onClick={() => move(filter, index, 1)} />
              </div>
            )}
          </div>
        );
      })}
      {!visible.length && <p className="muted small">{t('这个位置还没有链接。')}</p>}
      {values['extra.geo.show_social_links'] === true && !directory.geo.length && (
        <p className="notice small">{t('没有选入 GEO 的链接，主题将省略社交区。')}</p>
      )}
      {draft && editor(draft)}
      {prompt}
    </div>
  );
}
