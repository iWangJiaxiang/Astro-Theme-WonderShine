import { useState } from 'react';
import { debugBusy, debugEnabled, debugError, nativeDebug, readDebugLog, setDebugEnabled } from '../debug-log';
import { t } from '../i18n';
import { useSignals } from '../reactivity';

export default function DebugSettings() {
  useSignals();
  const [log, setLog] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  return <div className="debug-settings">
    <label className="field checkbox-field"><input type="checkbox" checked={debugEnabled.value} disabled={debugBusy.value}
      onChange={event => { setLog(null); setNotice(''); void setDebugEnabled(event.currentTarget.checked); }} />
      <span>{t('调试模式')}</span></label>
    {debugEnabled.value && (nativeDebug ? <>
      <small>{t('关闭调试模式会删除日志文件。')}</small>
      <button type="button" className="secondary" onClick={async () => {
        try { setLog(await readDebugLog()); setNotice(''); }
        catch { setNotice('无法读取调试日志'); }
      }}>{t('查看日志')}</button>
      {log !== null && <><textarea aria-label={t('调试日志')} readOnly value={log} rows={5} onFocus={event => event.target.select()} />
        <button className="text-button" type="button" onClick={async () => {
          try { await navigator.clipboard.writeText(log); setNotice('日志已复制'); }
          catch { setNotice('请选择日志文字手动复制'); }
        }}>{t('复制日志')}</button></>}
    </> : <small>{t('在浏览器控制台筛选 [Studio] 查看日志。')}</small>)}
    {debugError.value && <span role="alert">{t(debugError.value)}</span>}
    {notice && <span role="status">{t(notice)}</span>}
  </div>;
}
