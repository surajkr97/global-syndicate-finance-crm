'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import api from '../../../services/api';
import { useT } from '../../../contexts/LocaleContext';
import PersonalSettings, { SettingsRow } from '../../../components/settings/PersonalSettings';

const STATUS_DOT = { online: 'bg-success', away: 'bg-warning', offline: 'bg-border' };

function TeamSection() {
  const t = useT();
  const [members, setMembers] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/manager/monitoring')
      .then((res) => setMembers(res.data?.team_members || []))
      .catch((err) => {
        setMembers([]);
        setError(err?.response?.data?.detail || 'Could not load your team.');
      });
  }, []);

  return (
    <SettingsRow title={t('Your team')}>
      <div className="panel">
        {members === null ? (
          <p className="px-5 py-4 text-[13px] text-muted" aria-busy="true">{t('Loading…')}</p>
        ) : error ? (
          <p role="alert" className="px-5 py-4 text-[13px] text-error">{t(error)}</p>
        ) : members.length === 0 ? (
          <p className="px-5 py-4 text-[13px] text-muted">{t('No one is in this team yet.')}</p>
        ) : (
          <ul className="divide-y divide-border-subtle">
            {members.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-4 px-5 py-3">
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[m.status] || STATUS_DOT.offline}`} aria-hidden="true" />
                  <span className="truncate text-sm font-medium text-primary">{m.name}</span>
                  <span className="sr-only">{t(m.status === 'online' ? 'Online' : m.status === 'away' ? 'Away' : 'Offline')}</span>
                </span>
                <span className="shrink-0 text-[13px] text-muted tabular-nums">
                  {t('Open tasks')} {m.pending_tasks ?? 0}
                  {m.overdue_tasks > 0 && <span className="text-error"> · {t('Overdue')} {m.overdue_tasks}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle px-5 py-3 text-[13px] text-muted">
          <span>{t('Only an admin can add or move people between teams.')}</span>
          <Link href="/manager/team" className="font-medium text-accent hover:underline">{t('Open team page')}</Link>
        </p>
      </div>
    </SettingsRow>
  );
}

export default function ManagerSettingsPage() {
  return (
    <PersonalSettings>
      <TeamSection />
    </PersonalSettings>
  );
}
