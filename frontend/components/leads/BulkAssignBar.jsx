'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import api from '../../services/api';
import { announceLeadsChanged } from '../../lib/useLiveRefresh';
import { useNotification } from '../../contexts/NotificationContext';
import { useT } from '../../contexts/LocaleContext';

export function canBulkAssign(role) {
  return role === 'manager' || role === 'md';
}

export function SelectBox({ checked, onChange, label, indeterminate = false }) {
  return (
    <label className="flex items-center justify-center w-9 h-9 shrink-0 cursor-pointer">
      <input
        type="checkbox"
        checked={checked}
        ref={(el) => { if (el) el.indeterminate = indeterminate; }}
        onChange={(e) => onChange(e.target.checked)}
        aria-label={label}
        className="h-4 w-4 rounded border-border-strong accent-[var(--color-accent)]"
      />
    </label>
  );
}

export default function BulkAssignBar({ selectedIds, onClear, onDone }) {
  const t = useT();
  const { showToast } = useNotification();
  const [members, setMembers] = useState([]);
  const [membersError, setMembersError] = useState(false);
  const [assigneeId, setAssigneeId] = useState('');
  const [saving, setSaving] = useState(false);
  const [skipped, setSkipped] = useState([]);

  useEffect(() => {
    let cancelled = false;
    api.get('/leads/team-members')
      .then((res) => { if (!cancelled) setMembers(Array.isArray(res.data?.members) ? res.data.members : []); })
      .catch(() => { if (!cancelled) setMembersError(true); });
    return () => { cancelled = true; };
  }, []);

  const count = selectedIds.length;
  if (count === 0 && skipped.length === 0) return null;

  const assign = async () => {
    if (!assigneeId) return;
    setSaving(true);
    try {
      const res = await api.post('/leads/bulk-assign', {
        lead_ids: selectedIds,
        assigned_to_id: Number(assigneeId),
      });
      const assigned = Number(res.data?.assigned) || 0;
      setSkipped(Array.isArray(res.data?.skipped) ? res.data.skipped : []);
      if (assigned > 0) {
        showToast(assigned === 1 ? t('1 lead assigned.') : t('{n} leads assigned.').replace('{n}', assigned), 'success');
      }
      onDone();
      announceLeadsChanged();
    } catch (err) {
      const detail = err?.response?.data?.detail;
      showToast(typeof detail === 'string' ? t(detail) : t('Could not assign leads.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={skipped.length > 0 ? 'mt-4' : ''}>
      {count > 0 && (
        <div className="fixed inset-x-0 bottom-4 z-30 flex justify-center px-4 pointer-events-none">
          <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-lg bg-surface shadow-lg px-4 py-2">
            <span className="text-[14px] font-medium text-primary tabular-nums mr-2">
              {t('{n} selected').replace('{n}', count)}
            </span>
            {membersError ? (
              <span className="text-[13px] text-error">{t('Could not load teammates.')}</span>
            ) : (
              <select
                aria-label={t('Assign to')}
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                className="h-9 text-[14px] border border-border-strong rounded-md px-2 bg-surface text-primary min-w-[180px]"
              >
                <option value="">{t('Assign to')}</option>
                {members.map((member) => (
                  <option key={member.id} value={member.id}>{member.full_name || member.email}</option>
                ))}
              </select>
            )}
            <button
              type="button"
              className="btn btn-primary disabled:opacity-50"
              disabled={!assigneeId || saving || membersError}
              onClick={assign}
            >
              {saving ? <Loader2 size={14} className="animate-spin" aria-label={t('Loading')} /> : t('Assign')}
            </button>
            <button type="button" className="btn btn-ghost" onClick={onClear} disabled={saving}>
              {t('Clear selection')}
            </button>
          </div>
        </div>
      )}
      {skipped.length > 0 && (
        <div role="status" className="rounded-lg border border-border bg-surface px-4 py-3">
          <div className="flex items-center justify-between gap-4">
            <p className="text-[14px] font-medium text-primary">
              {t('{n} not moved').replace('{n}', skipped.length)}
            </p>
            <button type="button" className="btn btn-ghost" onClick={() => setSkipped([])}>
              {t('Dismiss')}
            </button>
          </div>
          <ul className="mt-1 space-y-0.5">
            {skipped.map((row) => (
              <li key={row.id} className="text-[13px] text-secondary">
                {row.name || `#${row.id}`} — {t(row.reason)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
