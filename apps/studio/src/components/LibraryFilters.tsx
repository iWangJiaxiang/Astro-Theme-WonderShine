import { Select } from 'radix-ui';
import { languageName, t, useTranslation } from '../i18n';
import { menuItemFocus } from '../ui';
import { nonDraftStatusLabel, useSaving } from '../save-preferences';
import type { LibraryKind, LibrarySort } from '../library-state';
import { Glass } from './glass/glass';
import { Action } from './design/Controls';
import Icon from './Icon';

export interface FilterProps {
  kind: LibraryKind;
  languages?: string[];
  language: string;
  status: string;
  sort: LibrarySort;
  onLanguage(value: string): void;
  onStatus(value: string): void;
  onSort(value: LibrarySort): void;
}

interface SelectProps {
  name: string;
  label: string;
  icon: string;
  value: string;
  tone?: string;
  options: { value: string; label: string }[];
  onSelect(value: string): void;
}

function FilterSelect({ name, label, icon, value, tone, options, onSelect }: SelectProps) {
  const selected = options.find((option) => option.value === value);
  return (
    <Select.Root value={value} onValueChange={onSelect}>
      <Select.Trigger data-field={name} data-tone={tone} aria-label={label} disabled={!options.length}>
        <Icon name={icon} size={16} />
        <Select.Value placeholder={label}>{selected?.label || label}</Select.Value>
        <Icon name="chevron-down" size={14} />
      </Select.Trigger>
      <Select.Portal>
        <Glass asChild variant="liquid" className="library-filter-menu">
          <Select.Content position="popper" align="start" sideOffset={6} collisionPadding={8}>
            <Select.Viewport>
              {options.map((option) => (
                <Select.Item key={option.value} value={option.value} data-value={option.value} {...menuItemFocus}>
                  <Select.ItemText>{option.label}</Select.ItemText>
                  <Select.ItemIndicator>
                    <Icon name="check" size={16} />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.Viewport>
          </Select.Content>
        </Glass>
      </Select.Portal>
    </Select.Root>
  );
}

export default function LibraryFilters(props: FilterProps) {
  useTranslation();
  useSaving();
  const localized = props.kind === 'thread' || props.kind === 'topic';
  const languageField = localized ? 'thread-language' : 'library-language';
  const statusField = localized ? 'thread-status' : 'status';
  const published = nonDraftStatusLabel();
  const tones: Record<string, string> = {
    draft: 'draft',
    published: published === '可发布' ? 'ready' : 'success',
    scheduled: 'neutral',
    parentDraft: 'draft',
    disabled: 'neutral',
    invalid: 'alert',
    group: 'neutral',
  };
  const directory = props.kind === 'collection';
  const pages = props.kind === 'page';
  const defaultOrder = directory ? '目录顺序' : pages ? '标题升序' : '最新优先';
  const statuses = [
    { value: 'all', label: t('全部状态') },
    { value: 'draft', label: t('草稿') },
    { value: 'published', label: t(published) },
  ];
  statuses.push({ value: 'parentDraft', label: t('上级为草稿') });
  statuses.push({ value: 'scheduled', label: t('未到发布时间') });
  if (props.kind === 'thread' || props.kind === 'topic') statuses.push({ value: 'disabled', label: t('动态已关闭') });
  if (directory) statuses.push({ value: 'group', label: t('仅作分组') });
  statuses.push({ value: 'invalid', label: t('文件异常') });

  const orders = [{ value: 'default', label: t(defaultOrder) }];
  if (props.kind === 'topic') orders.push({ value: 'updated', label: t('最近更新') });
  if (directory || pages) orders.push({ value: 'newest', label: t('最新优先') });
  orders.push({ value: 'oldest', label: t('最早优先') });
  if (!pages) orders.push({ value: 'title', label: t('标题升序') });
  orders.push({ value: 'title-desc', label: t('标题降序') });

  return (
    <div className="library-filters" role="group" aria-label={t('筛选')}>
      <FilterSelect
        name={languageField}
        label={t('内容语言')}
        icon="globe"
        value={props.language}
        options={(props.languages || []).map((code) => ({ value: code, label: languageName(code) }))}
        onSelect={props.onLanguage}
      />
      <FilterSelect
        name={statusField}
        label={t('筛选状态')}
        icon="sliders"
        value={props.status}
        tone={tones[props.status]}
        options={statuses}
        onSelect={props.onStatus}
      />
      <FilterSelect
        name="sort"
        label={t('排序方式')}
        icon="sort"
        value={props.sort}
        options={orders}
        onSelect={(value) => props.onSort(value as LibrarySort)}
      />
    </div>
  );
}

export function ClearLibraryFilters({ searchId, onClear }: { searchId: string; onClear: () => void }) {
  useTranslation();
  useSaving();
  return (
    <Action
      tone="quiet"
      className="secondary clear-filters"
      onClick={(event) => {
        const search = document.getElementById(searchId);
        const status = event.currentTarget.closest('.list-card')
          ?.querySelector<HTMLElement>('[data-field="status"], [data-field="thread-status"]');
        const usedSearch = search instanceof HTMLInputElement && search.value.trim() !== '';
        onClear();
        if (usedSearch || !status) search?.focus();
        else status.focus();
      }}
    >
      {t('清除筛选')}
    </Action>
  );
}
