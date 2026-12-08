'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Phone } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { useT } from '../../contexts/LocaleContext';
import { leadsHomePath, clientsHomePath } from '../../lib/objectPaths.cjs';

const POLL_MS = 5000;
const RINGING_WINDOW_MS = 3 * 60 * 1000;
const ROLES = ['sales', 'manager', 'md', 'admin'];

export default function LiveCallBanner() {
  const { user } = useAuth();
  const t = useT();
  const pathname = usePathname();
  const [calls, setCalls] = useState([]);
  const [dismissed, setDismissed] = useState(() => new Set());

  const enabled = Boolean(user) && ROLES.includes(user.role);

  useEffect(() => {
    if (!enabled) {
      setCalls([]);
      return undefined;
    }
    let cancelled = false;
    const poll = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const res = await api.get('/calls', { params: { status: 'live', limit: 5 } });
        if (!cancelled) setCalls(res.data.items || []);
      } catch {
        if (!cancelled) setCalls([]);
      }
    };
    poll();
    const timer = setInterval(poll, POLL_MS);
    document.addEventListener('visibilitychange', poll);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [enabled]);

  if (!enabled) return null;
  const now = Date.now();
  const visible = calls.filter((c) => {
    const started = Date.parse(c.started_at || c.logged_at);
    return !dismissed.has(c.id) && Number.isFinite(started) && now - started <= RINGING_WINDOW_MS;
  });
  if (visible.length === 0) return null;

  const dismiss = (id) => setDismissed((prev) => new Set(prev).add(id));

  return (
    <div className="fixed bottom-6 right-6 z-[60] flex flex-col-reverse gap-3 w-[340px] max-w-[calc(100vw-2rem)]" aria-live="polite">
      {visible.map((c) => {
        const dept = c.department === 'sales' ? t('Sales') : c.department === 'support' ? t('Support') : t('choosing option');
        const name = c.lead_name || c.client_name || t('Unknown caller');
        const href = c.lead_id
          ? `${leadsHomePath(pathname)}/${c.lead_id}`
          : c.client_id
            ? `${clientsHomePath(pathname)}/${c.client_id}`
            : null;
        return (
          <div key={c.id} className="bg-ink text-white rounded-xl shadow-pop p-4">
            <div className="flex items-center justify-between gap-3">
              <p className="flex items-center gap-2 text-[13px] font-medium !text-white/75">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="absolute inset-0 rounded-full bg-brass-400 opacity-60 animate-ping" />
                  <span className="relative h-2.5 w-2.5 rounded-full bg-brass-400" />
                </span>
                <Phone size={14} aria-hidden="true" />
                {t('Incoming call')}
              </p>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[12px] font-medium text-white/90 first-letter:uppercase">{dept}</span>
            </div>
            <div className="mt-3 min-w-0">
              <p className="text-[22px] font-semibold leading-tight truncate !text-white" style={{ fontStretch: '92%' }}>{name}</p>
              <p className="mt-0.5 text-[15px] !text-white/70 tabular-nums">{c.from_phone}</p>
              {c.lead_id && (c.lead_status || c.lead_source) && (
                <p className="mt-2 text-[13px] !text-white/85">
                  {[c.lead_status, c.lead_source].filter(Boolean).join(', ')}
                </p>
              )}
              {c.lead_note && (
                <p className="mt-0.5 text-[13px] !text-white/60 truncate" title={c.lead_note}>{c.lead_note}</p>
              )}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => dismiss(c.id)} className="h-9 px-3.5 rounded-md text-[14px] font-medium text-white/80 hover:bg-white/10 hover:text-white transition-colors">{t('Dismiss')}</button>
              {href && (
                <Link href={href} className="inline-flex h-9 items-center px-4 rounded-md bg-white text-ink hover:bg-white/90 hover:text-ink text-[14px] font-semibold transition-colors">
                  {c.lead_id ? t('Open lead') : t('Open client')}
                </Link>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
