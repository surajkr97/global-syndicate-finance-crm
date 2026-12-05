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
  const visible = calls.filter((c) => !dismissed.has(c.id));
  if (visible.length === 0) return null;

  const dismiss = (id) => setDismissed((prev) => new Set(prev).add(id));

  return (
    <div className="fixed top-16 right-4 z-[60] flex flex-col gap-2 w-[340px] max-w-[calc(100vw-2rem)]" aria-live="polite">
      {visible.map((c) => {
        const dept = c.department === 'sales' ? t('Sales') : c.department === 'support' ? t('Support') : null;
        const title = dept ? `${t('Incoming call')} · ${dept}` : `${t('Incoming call')} · ${t('choosing option')}`;
        const name = c.lead_name || c.client_name || t('Unknown caller');
        const href = c.lead_id
          ? `${leadsHomePath(pathname)}/${c.lead_id}`
          : c.client_id
            ? `${clientsHomePath(pathname)}/${c.client_id}`
            : null;
        return (
          <div key={c.id} className="bg-surface border border-border rounded-md shadow-lg p-3">
            <div className="flex items-start gap-3">
              <span className="relative flex h-9 w-9 shrink-0 items-center justify-center">
                <span className="absolute inset-0 rounded-full bg-info opacity-25 animate-ping" />
                <span className="badge-info relative flex h-9 w-9 items-center justify-center rounded-full">
                  <Phone size={16} />
                </span>
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[12px] font-medium text-info">{title}</p>
                <p className="text-sm font-semibold text-primary truncate">{name}</p>
                <p className="font-mono text-[12px] text-muted">{c.from_phone}</p>
                {c.lead_id && (c.lead_status || c.lead_source) && (
                  <p className="text-[12px] text-secondary mt-1">
                    {[c.lead_status, c.lead_source].filter(Boolean).join(' · ')}
                  </p>
                )}
                {c.lead_note && (
                  <p className="text-[12px] text-muted truncate" title={c.lead_note}>{c.lead_note}</p>
                )}
              </div>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" onClick={() => dismiss(c.id)} className="btn btn-ghost">{t('Dismiss')}</button>
              {href && (
                <Link href={href} className="btn btn-primary">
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
