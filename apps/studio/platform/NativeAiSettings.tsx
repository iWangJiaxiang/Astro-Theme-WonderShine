import { useEffect, useState, type FormEvent } from 'react';
import { Action, ErrorNotice, LoadingState, SelectionField, SettingsSection, Toast } from '../src/components';
import SaveBar from '../src/components/SaveBar';
import { NavigationRefresh } from '../src/navigation-refresh';
import { api, errorMessage } from '../src/api';
import { useTranslation, type Message } from '../src/i18n';
import {
  emptyPreferences,
  imageSizes,
  type NativeAiConfiguration,
  type NativeAiPreferences,
} from '../shared/native-ai';
import type { AiCapabilities } from '../shared/ai';

type Configuration = NativeAiConfiguration & { source?: 'device' | 'server' };
type Props = { nativeAi: boolean; app: boolean; onDirty: (dirty: boolean) => void };

export function NativeAiSettings({ nativeAi, app, onDirty }: Props) {
  const t = useTranslation();
  const [settings, setSettings] = useState<Configuration>();
  const [server, setServer] = useState<AiCapabilities>();
  const [key, setKey] = useState('');
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [baseline, setBaseline] = useState<Configuration>();
  const [deviceLoaded, setDeviceLoaded] = useState(false);
  const [error, setError] = useState<Message>('');
  const [notice, setNotice] = useState('');
  const [readFailed, setReadFailed] = useState(false);
  const local = settings?.source !== 'server';
  const dirty = !!settings && (
    key !== '' ||
    settings.source !== baseline?.source ||
    settings.baseUrl !== baseline?.baseUrl ||
    settings.model !== baseline?.model ||
    settings.imageModel !== baseline?.imageModel ||
    settings.imageSize !== baseline?.imageSize
  );

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    setNotice('');
    setReadFailed(false);
    api<Configuration>('/native-ai')
      .then((value) => {
        if (!live) return;
        setSettings(value);
        setBaseline(value);
        setDeviceLoaded(value.source !== 'server');
      })
      .catch((reason) => {
        if (!live) return;
        setReadFailed(true);
        setSettings({ ...emptyPreferences(), source: 'device', hasKey: false });
        setError(errorMessage(reason));
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    if (!nativeAi) {
      api<AiCapabilities>('/ai/config?source=server')
        .then((value) => {
          if (live) setServer(value);
        })
        .catch(() => {
          if (live) setServer(undefined);
        });
    }
    return () => {
      live = false;
    };
  }, [attempt, nativeAi]);
  useEffect(() => {
    onDirty(dirty || busy);
  }, [dirty, busy, onDirty]);

  async function changeSource(value: string) {
    setNotice('');
    setError('');
    setReadFailed(false);
    if (value === 'server' || deviceLoaded || key) {
      setSettings((current) => current && { ...current, source: value === 'server' ? 'server' : 'device' });
      return;
    }
    setLoading(true);
    try {
      const device = await api<Configuration>('/native-ai?device=1');
      setSettings(device);
      // Loading saved device fields does not change the selected source on disk.
      setBaseline((current) => current && { ...device, source: current.source });
      setDeviceLoaded(true);
    } catch (reason) {
      setReadFailed(true);
      setSettings({ ...emptyPreferences(), source: 'device', hasKey: false });
      setError(errorMessage(reason));
    } finally {
      setLoading(false);
    }
  }

  function update(field: keyof NativeAiPreferences, value: string) {
    setSettings((current) => current && { ...current, [field]: value });
    setNotice('');
    setError('');
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!settings || !dirty || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const body = local ? { ...settings, apiKey: key } : { source: 'server' };
      const saved = await api<Configuration>('/native-ai', 'PUT', body);
      setReadFailed(false);
      setSettings(saved);
      setKey('');
      setBaseline(saved);
      setDeviceLoaded(saved.source !== 'server');
      setNotice(local ? '已保存本机配置。' : '已切换到服务端配置。');
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  async function clearKey() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api('/native-ai', 'DELETE');
      setSettings((current) => current && { ...current, hasKey: false });
      setKey('');
      setReadFailed(false);
      setNotice('已清除当前 API Key。');
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="native-ai-settings">
      <NavigationRefresh
        label="刷新页面"
        busy={loading || busy}
        blocked={dirty}
        onRefresh={() => setAttempt((value) => value + 1)}
      />
      <SettingsSection title={t('AI 接口')}>
        {!settings && loading && <LoadingState label="正在读取配置…" layout="fields" />}
        {readFailed && <Action onClick={() => setAttempt((value) => value + 1)}>{t('重试')}</Action>}
        {settings && (
          <form className="native-ai-form" onSubmit={save}>
            <fieldset disabled={busy || loading}>
              <legend className="sr-only">{t('接口与模型')}</legend>
              {!nativeAi && (
                <SelectionField
                  name="ai-source"
                  value={settings.source}
                  label={t('密钥来源')}
                  options={[
                    { value: 'server', label: t('环境变量') },
                    { value: 'device', label: t(app ? '此设备' : '此浏览器') },
                  ]}
                  onChange={(value) => void changeSource(String(value))}
                />
              )}
              {local ? (
                <>
                  <label className="field">
                    <span>{t('API 地址')}</span>
                    <input
                      type="url"
                      required
                      value={settings.baseUrl}
                      placeholder="https://api.example.com/v1"
                      onChange={(event) => update('baseUrl', event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>API Key</span>
                    <input
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      value={key}
                      placeholder={settings.hasKey ? t('已配置；留空保留当前密钥') : t('请输入 API Key')}
                      aria-describedby="native-key-lifetime"
                      onChange={(event) => {
                        setKey(event.target.value);
                        setNotice('');
                      }}
                    />
                  </label>
                  <small id="native-key-lifetime" className="muted">
                    {t(
                      app ? '密钥保存在系统凭据库中。' : '密钥在此浏览器加密保存，直接连接支持跨域请求的接口。',
                    )}
                  </small>
                  <small id="native-model-requirement" className="muted">
                    {t('请至少填写一个文本模型或图片模型')}
                  </small>
                  <label className="field">
                    <span>{t('文本模型')}</span>
                    <input
                      aria-describedby="native-model-requirement"
                      value={settings.model}
                      maxLength={200}
                      placeholder={t('用于摘要和翻译')}
                      onChange={(event) => update('model', event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>{t('图片模型（可选）')}</span>
                    <input
                      aria-describedby="native-model-requirement"
                      value={settings.imageModel}
                      placeholder={t('留空关闭图片生成')}
                      maxLength={200}
                      onChange={(event) => update('imageModel', event.target.value)}
                    />
                  </label>
                  {settings.imageModel.trim() && (
                    <label className="field">
                      <span>{t('生成图片尺寸')}</span>
                      <select
                        value={settings.imageSize}
                        onChange={(event) => update('imageSize', event.target.value)}
                      >
                        {imageSizes.map((size) => (
                          <option key={size} value={size}>
                            {size}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <div className="row native-ai-actions">
                    <span className="muted small" role="status">
                      {t(settings.hasKey ? '已保存密钥' : '尚未配置密钥')}
                    </span>
                    {(settings.hasKey || readFailed) && (
                      <Action tone="quiet" onClick={clearKey}>
                        {t('清除密钥')}
                      </Action>
                    )}
                  </div>
                </>
              ) : (
                <div className="server-ai-status">
                  <p className="muted small">{t('云函数和自建服务从环境变量读取密钥。')}</p>
                  {server ? (
                    <dl>
                      <div>
                        <dt>{t('摘要与翻译')}</dt>
                        <dd>{t(server.text ? '已配置' : '未配置')}</dd>
                      </div>
                      <div>
                        <dt>{t('图片生成')}</dt>
                        <dd>{t(server.image ? '已配置' : '未配置')}</dd>
                      </div>
                    </dl>
                  ) : (
                    <small className="muted">{t('暂时无法读取服务端配置')}</small>
                  )}
                </div>
              )}
              {(local || dirty) && (
                <div className="settings-save-actions">
                  <SaveBar active={dirty} busy={busy}>
                    <Action
                      tone="primary"
                      type="submit"
                      className="primary save-api"
                      disabled={!dirty || busy || loading}
                    >
                      {busy ? t('正在保存…') : t('保存 API 配置')}
                    </Action>
                  </SaveBar>
                </div>
              )}
            </fieldset>
          </form>
        )}
        {error && <ErrorNotice source="NativeAiSettings" message={error} />}
        {notice && (
          <Toast inline key={notice}>
            {t(notice)}
          </Toast>
        )}
      </SettingsSection>
    </div>
  );
}
