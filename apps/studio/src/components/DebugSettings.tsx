import { Action, SwitchField } from './design/Controls';
import {useTranslation} from '../i18n';
import {useDebugLog} from '../debug-log';
import { useState } from 'react';
import { debugBusy, debugEnabled, debugError, nativeDebug, readDebugLog, setDebugEnabled } from '../debug-log';
import { t } from '../i18n';
import { ContentGroupSummary } from './ContentGroup';
import { Toast } from './Toast';

export default function DebugSettings({ inline = false }: { inline?: boolean }) {
  useTranslation();
  useDebugLog();
  const [log, setLog] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  async function viewLog() {
    setNotice('');
    try { setLog(await readDebugLog()); }
    catch { setNotice('无法读取调试日志'); }
  }

  async function copyLog() {
    if (log === null) return;
    setNotice('');
    try {
      await navigator.clipboard.writeText(log);
      setNotice('日志已复制');
    } catch { setNotice('请选择日志文字手动复制'); }
  }

  const settings = (
    <div className="debug-settings">
      <SwitchField
        label={t('调试模式')}
        checked={debugEnabled.value}
        disabled={debugBusy.value}
        onChange={enabled => {
          setLog(null);
          setNotice('');
          void setDebugEnabled(enabled);
        }}
      />
      {debugEnabled.value && (nativeDebug ? <>
        <small>{t('关闭调试模式会删除日志文件。')}</small>
        <div className="row">
          <Action type="button" className="secondary" onClick={viewLog}>{t('查看日志')}</Action>
          {log !== null && <Action tone="quiet" type="button" className="text-button" onClick={copyLog}>{t('复制日志')}</Action>}
        </div>
        {log !== null && <textarea aria-label={t('调试日志')} readOnly value={log} rows={5}
          onFocus={event => event.target.select()} />}
      </> : <small>{t('在浏览器控制台筛选 [Studio] 查看日志。')}</small>)}
      {debugError.value && <Toast key={debugError.value} severity="error">{t(debugError.value)}</Toast>}
      {notice && <Toast key={notice} severity={notice === '日志已复制' ? 'success' : 'error'}>{t(notice)}</Toast>}
    </div>
  );
  if (inline) return settings;
  return <details className="debug-advanced">
    <ContentGroupSummary chevron>{t('高级设置')}</ContentGroupSummary>
    {settings}
  </details>;
}
