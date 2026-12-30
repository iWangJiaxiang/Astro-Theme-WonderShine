import { useEffect, useState } from 'react';
import { parameterErrors, promotionSettings, type Campaign, type Promotion } from '../../../../packages/theme/src/lib/promotion';
import type { Settings } from '../../shared/types';
import { api, errorMessage } from '../api';
import { fieldValidation } from '../form-context';
import { useTranslation, type Message } from '../i18n';
import { Action } from './design/Controls';
import { CampaignFields, CampaignLinks } from './CampaignTools';
import { ErrorNotice } from './ErrorNotice';
import Modal from './Modal';

export default function ArticlePromotion({ address, language }: { address: string; language?: string }) {
  const t = useTranslation();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<Message>('');
  const [attempt, setAttempt] = useState(0);
  const [settings, setSettings] = useState<Promotion>();
  const [campaign, setCampaign] = useState<Campaign>({ utm: {}, parameters: [] });
  useEffect(() => {
    if (!open) return;
    let active = true;
    setError('');
    setSettings(undefined);
    api<Settings>('/settings/promotion').then(result => {
      if (active) setSettings(promotionSettings(result.values.shortlinks as Promotion));
    }).catch(reason => {
      if (active) setError(errorMessage(reason));
    });
    return () => { active = false; };
  }, [open, attempt]);

  return (
    <>
      <Action icon="link" onClick={() => setOpen(true)}>{t('分享与推广')}</Action>
      {open && (
        <Modal className="creation-modal" label={t('分享与推广')} onCancel={() => setOpen(false)}>
          <div className="modal promotion-stack">
            <h3>{t('分享与推广')}</h3>
            {error ? (
              <ErrorNotice source="ArticlePromotion" message={error}>
                <Action tone="quiet" onClick={event => {
                  event.currentTarget.closest('dialog')?.focus({ preventScroll: true });
                  setAttempt(previous => previous + 1);
                }}>{t('重试')}</Action>
              </ErrorNotice>
            ) : settings ? (
              <>
                <CampaignLinks address={address} language={language} settings={settings} campaign={campaign} />
                <fieldValidation.Provider value={{ errors: parameterErrors(settings.aliases, campaign.parameters) }}>
                  <CampaignFields campaign={campaign} onChange={setCampaign} />
                </fieldValidation.Provider>
                <small className="muted">{t('使用已保存的文章网址。推广参数仅用于本次分享，不会更改原文。')}</small>
              </>
            ) : <p role="status">{t('加载中…')}</p>}
            <Action onClick={() => setOpen(false)}>{t('关闭')}</Action>
          </div>
        </Modal>
      )}
    </>
  );
}
