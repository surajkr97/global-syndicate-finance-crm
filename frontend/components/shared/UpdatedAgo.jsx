'use client';

import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useT } from '../../contexts/LocaleContext';

// "Updated 3 min ago · Refresh", for figures that refresh by themselves.
export default function UpdatedAgo({ at, onRefresh, busy = false }) {
  const t = useT();
  const [, setTick] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), 30 * 1000);
    return () => clearInterval(timer);
  }, []);

  if (!at) return null;
  const minutes = Math.floor((Date.now() - at) / 60000);
  const text = minutes < 1 ? t('Updated just now') : t('Updated {n} min ago').replace('{n}', String(minutes));
  return (
    <span className="inline-flex items-center gap-2">
      <span>{text}</span>
      <button type="button" onClick={onRefresh} disabled={busy}
        className="inline-flex items-center gap-1 text-accent hover:underline disabled:opacity-50">
        <RefreshCw size={12} className={busy ? 'animate-spin' : ''} aria-hidden="true" />
        {t('Refresh')}
      </button>
    </span>
  );
}
