import { useEffect, useState, type ReactNode } from 'react';
import type { WorkspaceStatus } from '../../shared/workspace';
import { blogStyleFields } from '../../shared/settings';
import { NativeAiSettings } from '../../platform/NativeAiSettings';
import { api, pendingMutations } from '../api';
import {
  Action,
  ContentGroupSummary,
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

type Props = {
  ready: boolean;
  nativeAi: boolean;
  updateControls?: ReactNode;
  onSwitchWorkspace?: () => void;
  workspace?: boolean;
  onDirty: (dirty: boolean) => void;
};

export function AppearanceSettings({ ready, nativeAi, updateControls, onSwitchWorkspace, workspace, onDirty }: Props) {
  const t = useTranslation();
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
  function renderAppearanceField(field: (typeof blogStyleFields)[number]) {
    return (
      <FormField
        key={field.path}
        name={field.path}
        label={field.label}
        value={values[field.path]}
        onChange={(value) => change(field.path, String(value))}
      />
    );
  }
  return (
    <section className="settings-page studio-settings" data-settings-group="appearance">
      <div className="page-heading">
        <h1>{t('设置')}</h1>
      </div>
      <div className="settings-groups">
        <SettingsSection title={t('界面设置')}>
          <div className="settings-language">
            <span>{t('界面语言')}</span>
            <LanguageSwitcher />
          </div>
          {blogStyleFields.filter((field) => field.path === schemePath).map(renderAppearanceField)}
          <details className="studio-preferences">
            <ContentGroupSummary chevron>{t('外观样式')}</ContentGroupSummary>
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
              <Action tone="quiet" icon="reset" disabled={!customized} onClick={reset}>
                {t('恢复 Studio 默认外观')}
              </Action>
            </div>
          </details>
          {failed && (
            <Toast inline severity="error">
              {t('无法保存设备外观设置。当前会话仍可使用。')}
            </Toast>
          )}
        </SettingsSection>
        {ready && <NativeAiSettings nativeAi={nativeAi} app={!!onSwitchWorkspace} onDirty={onDirty} />}
        <SettingsSection title={t('高级设置')}>
          {workspace && (
            <p className="muted small">
              {status && t('分支 {branch}，本地修改 {changes} 项，待推送 {ahead} 个提交', {
                branch: status.branch, changes: status.changes, ahead: status.ahead,
              })}{' '}
              {t('切换设备、清理数据或卸载前，请先同步并备份。切换工作区不会自动推送。')}
            </p>
          )}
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
