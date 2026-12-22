'use client';

import { useEffect, useMemo, useState } from 'react';
import api from '@/services/api';
import { useT } from '@/contexts/LocaleContext';
import { useAuth } from '@/contexts/AuthContext';

const CATEGORY_META = {
  general: { label: 'General', description: 'Account and system notices. Always on.' },
  tasks: { label: 'Tasks', description: 'New, due and finished tasks.' },
  leads: { label: 'Leads', description: 'Leads given to you and status changes.' },
  finance: { label: 'Finance', description: 'Invoices and ledger entries.' },
  leave: { label: 'Leave', description: 'Leave requests and approvals.' },
  approvals: { label: 'Approvals', description: 'Transfers and other approvals.' },
  admin: { label: 'Admin', description: 'Changes made by admins.' },
};

function Switch({ checked, disabled, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      disabled={disabled}
      className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors ${
        checked ? 'bg-accent' : 'bg-border'
      } disabled:cursor-not-allowed disabled:opacity-50`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

export default function NotificationPreferencesPanel() {
  const t = useT();
  const { user } = useAuth();
  const hidden = new Set(user?.role === 'purchase' ? ['inventory'] : ['inventory', 'finance']);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [prefs, setPrefs] = useState({ available_categories: [], muted_categories: [] });

  const mutedSet = useMemo(() => new Set(prefs.muted_categories || []), [prefs.muted_categories]);

  useEffect(() => {
    api.get('/notifications/preferences')
      .then((res) => setPrefs({
        available_categories: Array.isArray(res.data?.available_categories) ? res.data.available_categories : [],
        muted_categories: Array.isArray(res.data?.muted_categories) ? res.data.muted_categories : [],
      }))
      .catch((err) => setError(err?.response?.data?.detail || 'Could not load your notification settings.'))
      .finally(() => setLoading(false));
  }, []);

  const toggleCategory = async (category) => {
    if (category === 'general') return;
    const nextMuted = new Set(mutedSet);
    if (nextMuted.has(category)) nextMuted.delete(category);
    else nextMuted.add(category);
    const optimistic = Array.from(nextMuted).sort();
    const previous = prefs.muted_categories;
    setPrefs((prev) => ({ ...prev, muted_categories: optimistic }));
    setError('');
    setSaving(true);
    try {
      await api.put('/notifications/preferences', { muted_categories: optimistic });
    } catch (err) {
      setPrefs((prev) => ({ ...prev, muted_categories: previous }));
      setError(err?.response?.data?.detail || 'Could not save. Try again.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="panel divide-y divide-border-subtle" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center justify-between px-5 py-4">
            <div className="h-4 w-40 rounded bg-surface-elevated" />
            <div className="h-6 w-10 rounded-full bg-surface-elevated" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {error && <p role="alert" className="text-[13px] text-error">{t(error)}</p>}
      <ul className="panel divide-y divide-border-subtle">
        {prefs.available_categories.filter((category) => !hidden.has(category)).map((category) => {
          const meta = CATEGORY_META[category] || { label: category, description: '' };
          const label = t(meta.label);
          return (
            <li key={category} className="flex items-center justify-between gap-4 px-5 py-3.5">
              <div className="min-w-0">
                <p className="text-[14px] font-medium text-primary">{label}</p>
                {meta.description && <p className="text-[13px] text-muted">{t(meta.description)}</p>}
              </div>
              <Switch
                checked={!mutedSet.has(category)}
                disabled={saving || category === 'general'}
                onChange={() => toggleCategory(category)}
                label={label}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
