'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import api from '../../services/api';
import { useT } from '../../contexts/LocaleContext';
import KPICard from '../shared/KPICard';

export default function MissedCallsTile({ role, variant }) {
  const t = useT();
  const router = useRouter();
  const [counts, setCounts] = useState(null);
  const today = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    let cancelled = false;
    const get = (status) =>
      api.get('/calls', { params: { status, date_from: today, date_to: today, limit: 1 } });
    Promise.all([get('missed'), get('abandoned')])
      .then(([m, a]) => {
        if (!cancelled) setCounts({ missed: m.data.total || 0, abandoned: a.data.total || 0 });
      })
      .catch(() => { if (!cancelled) setCounts(null); });
    return () => { cancelled = true; };
  }, [today]);

  return (
    <KPICard
      label={t('Missed calls today')}
      value={counts ? String(counts.missed) : '–'}
      subValue={counts ? `${t('Abandoned')}: ${counts.abandoned}` : undefined}
      variant={variant}
      color={counts && counts.missed > 0 ? 'text-error' : 'text-primary'}
      onClick={() => router.push(`/${role}/calls?status=missed&date_from=${today}&date_to=${today}`)}
    />
  );
}
