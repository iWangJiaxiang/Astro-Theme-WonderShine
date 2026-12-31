import { useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import type { WorkspaceStatus } from '../../shared/workspace';
import { blogStyleFields } from '../../shared/settings';
import { RefreshHost } from '../navigation-refresh';
import { usePageSection } from '../page-sections';
import { WorkspaceSettings } from '../../platform/GitFailure';
import { NativeAiSettings } from '../../platform/NativeAiSettings';
import { api, pendingMutations } from '../api';
import {
  Action,
  SectionNav,
  DebugSettings,
  FormField,
  LanguageSwitcher,
  SelectionField,
  SettingsSection,
  Toast,
} from '../components';
import { translateOptions, useTranslation } from '../i18n';
import { backdropChoices, backdropPath, schemePath } from './appearance';
import { useAppearance } from './StudioTheme';
import { isAccentColor } from '../../../../packages/theme/src/lib/accent';

type Props = {
  ready: boolean;
  nativeAi: boolean;
  initialSection?: string;
  updateControls?: ReactNode;
  onSwitchWorkspace?: () => void;
  workspace?: boolean;
  onDirty: (dirty: boolean) => void;
};

export function AppearanceSettings({ ready, nativeAi, initialSection, updateControls, onSwitchWorkspace, workspace, onDirty }: Props) {
  const t = useTranslation();
  const refreshHost = useContext(RefreshHost);
  const [current, select] = usePageSection('appearance', initialSection ?? 'interface');
  const [aiDirty, setAiDirty] = useState(false);
  useLayoutEffect(() => onDirty(aiDirty), [aiDirty, onDirty]);
  const [status, setStatus] = useState<WorkspaceStatus>();
  useEffect(() => {
    if (!workspace) return;
    let active = true;
    void api<WorkspaceStatus>('/workspace').then(result => {
      if (active) setStatus(result);
    }).catch(() => {
      // Keep the switcher available even if the checkout is unavailable.
    });
    return () => { active = false; };
  }, [workspace]);
  const { values, failed, customized, reset, change } = useAppearance();
  const [unfinishedColors, setUnfinishedColors] = useState<Record<string, string>>({});
  function updateAppearance(path: string, value: string) {
    // An incomplete color belongs to this input, never to the device theme.
    if (path.endsWith('_skin') && !isAccentColor(value)) {
      setUnfinishedColors({ ...unfinishedColors, [path]: value });
      return;
    }
    if (path in unfinishedColors) {
      const remaining = { ...unfinishedColors };
      delete remaining[path];
      setUnfinishedColors(remaining);
    }
    change(path, value);
  }
  function renderAppearanceField(field: (typeof blogStyleFields)[number]) {
    return (
      <FormField
        key={field.path}
        name={field.path}
        label={field.label}
        value={unfinishedColors[field.path] ?? values[field.path]}
        onChange={(value) => updateAppearance(field.path, String(value))}
      />
    );
  }
  return (
    <section className="settings-page studio-settings" data-settings-group="appearance">
      <div className="page-heading">
        <h1>{t('设置')}</h1>
      </div>
      <SectionNav
        label="设置"
        items={[
          { id: 'interface', label: '界面设置' },
          { id: 'ai', label: 'AI 接口', changed: aiDirty, disabled: !ready },
          { id: 'advanced', label: '高级设置' },
        ]}
        current={current}
        onSelect={select}
      />
      <div className="settings-groups">
        <SettingsSection panel="界面设置" hidden={current !== 'interface'}>
          <p className="muted small">{t('这些设置只影响本机的 Studio。读者看到的外观请在「主题维护」中调整。')}</p>
          <div className="settings-language">
            <span>{t('界面语言')}</span>
            <LanguageSwitcher />
          </div>
          {blogStyleFields.filter((field) => field.path === schemePath).map(renderAppearanceField)}
          <div className="appearance-fields">
            <SelectionField
              name={backdropPath}
              label={t('海岸背景遮罩')}
              hint={t('工作台不受影响。档位越高，背景越淡、越模糊。')}
              value={values[backdropPath]}
              options={translateOptions(backdropChoices)}
              onChange={value => change(backdropPath, String(value))}
            />
            {blogStyleFields.filter((field) => field.path !== schemePath).map(renderAppearanceField)}
            <Action
              tone="quiet"
              icon="reset"
              disabled={!customized && !Object.keys(unfinishedColors).length}
              onClick={() => {
                setUnfinishedColors({});
                reset();
              }}
            >
              {t('恢复 Studio 默认外观')}
            </Action>
          </div>
          {failed && (
            <Toast inline severity="error">
              {t('无法保存设备外观设置。当前会话仍可使用。')}
            </Toast>
          )}
        </SettingsSection>
        <div hidden={current !== 'ai'} data-section-panel="ai">
          <RefreshHost.Provider value={current === 'ai' ? refreshHost : null}>
            {ready && <NativeAiSettings nativeAi={nativeAi} app={!!onSwitchWorkspace} onDirty={setAiDirty} />}
          </RefreshHost.Provider>
        </div>
        <SettingsSection panel="高级设置" hidden={current !== 'advanced'}>
          {workspace && (
            <p className="muted small">
              {status && t('分支 {branch}，本地修改 {changes} 项，待推送 {ahead} 个提交', {
                branch: status.branch, changes: status.changes, ahead: status.ahead,
              })}{' '}
              {t('切换设备、清理数据或卸载前，请先同步并备份。切换工作区不会自动推送。')}
            </p>
          )}
          {workspace && <WorkspaceSettings disabled={pendingMutations.value > 0} />}
          {onSwitchWorkspace && (
            <Action
              tone="quiet"
              icon="switchWorkspace"
              disabled={pendingMutations.value > 0}
              onClick={onSwitchWorkspace}
            >
              {t('切换工作区')}
            </Action>
          )}
          <DebugSettings inline />
          {updateControls}
        </SettingsSection>
      </div>
    </section>
  );
}
