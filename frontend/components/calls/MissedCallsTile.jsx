'use client';

import { useEffect, useState } from 'react';
import api from '../../services/api';
import { useT } from '../../contexts/LocaleContext';
import { StripCell } from '../dashboard/StatementStrip';

export default function MissedCallsTile({ role }) {
  const t = useT();
  const [counts, setCounts] = useState(null);
  const [failed, setFailed] = useState(false);
  const today = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    let cancelled = false;
    const get = (status) =>
      api.get('/calls', { params: { status, date_from: today, date_to: today, limit: 1 } });
    Promise.all([get('missed'), get('abandoned')])
      .then(([m, a]) => {
        if (!cancelled) setCounts({ missed: m.data.total || 0, abandoned: a.data.total || 0 });
      })
      .catch(() => { if (!cancelled) { setCounts(null); setFailed(true); } });
    return () => { cancelled = true; };
  }, [today]);

  const missed = counts ? counts.missed : 0;
  let hint;
  if (failed) hint = t('Could not load. Open the calls page to check.');
  else if (counts) {
    hint = (
      <>
        <span>{`${t('Abandoned')}: ${counts.abandoned}`}</span>
        {missed > 0 && <span className="mt-0.5 block font-medium text-accent">{t('See who to call back')}</span>}
      </>
    );
  }
  return (
    <StripCell
      label={t('Missed calls today')}
      value={counts ? String(counts.missed) : '–'}
      hint={hint}
      tone={missed > 0 ? 'error' : undefined}
      href={`/${role}/calls?status=missed&date_from=${today}&date_to=${today}`}
    />
  );
}
