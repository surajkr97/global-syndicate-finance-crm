'use client';

import { useEffect, useState } from 'react';
import api from '../../services/api';
import { useT } from '../../contexts/LocaleContext';
import StatementStrip from './StatementStrip';

// Today so far, from the same counts as the EOD report: a rep's own, a manager's team, everyone for MD and admin.
export default function TodayStrip({ links = {} }) {
  const t = useT();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    api.get('/eod/today')
      .then((res) => { if (!cancelled) setData(res.data); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [tick]);

  if (failed) {
    return (
      <section className="panel">
        <div className="panel-head">
          <h2 className="text-[15px] font-semibold text-primary">{t('Today')}</h2>
        </div>
        <div className="flex items-center justify-between gap-3 px-5 py-4">
          <p className="text-[14px] text-error">{t("Today's counts could not be loaded.")}</p>
          <button type="button" onClick={() => setTick((n) => n + 1)} className="btn btn-secondary">{t('Retry')}</button>
        </div>
      </section>
    );
  }

  const value = (key) => (data ? data[key] : '–');
  const items = [
    {
      key: 'calls',
      label: t('Calls made'),
      hint: data ? `${data.leads_contacted} ${t('leads contacted')}` : undefined,
      value: value('calls_made'),
      href: links.calls,
    },
    { key: 'sent', label: t('Emails sent'), value: value('emails_sent'), href: links.email },
    { key: 'received', label: t('Emails received'), value: value('emails_received'), href: links.email },
    { key: 'leads', label: t('New leads'), value: value('new_leads'), href: links.leads },
    { key: 'files', label: t('Files opened'), value: value('files_opened'), href: links.files },
    { key: 'follow-ups', label: t('Follow-ups done'), value: value('follow_ups_completed'), href: links.followUps },
  ];

  return <StatementStrip title={t('Today')} asOf={data ? t('So far today') : t('Loading…')} items={items} />;
}
