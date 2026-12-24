'use client';

import { useEffect, useState } from 'react';
import api from '../../services/api';
import { useT } from '../../contexts/LocaleContext';

export const CALL_STATUSES = [
  ['contacted', 'Contacted'],
  ['not_answering', 'Not answering'],
  ['not_reachable', 'Not reachable'],
];

const LABEL = Object.fromEntries(CALL_STATUSES);
const TONE = { contacted: 'badge-success', not_answering: 'badge-warning', not_reachable: 'badge-error' };

export function CallStatusLabel({ status }) {
  const t = useT();
  if (!LABEL[status]) return null;
  return <span className={`badge ${TONE[status]}`}>{t(LABEL[status])}</span>;
}

// What happened on an outgoing call, picked by the rep: shown as a label once set, with Change.
export default function CallStatusPicker({ callId, value }) {
  const t = useT();
  const [status, setStatus] = useState(value || null);
  const [editing, setEditing] = useState(!value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setStatus(value || null);
    setEditing(!value);
  }, [value]);

  const save = async (next) => {
    setSaving(true);
    setError('');
    try {
      const res = await api.patch(`/calls/${callId}`, { call_status: next });
      setStatus(res.data.call_status);
      setEditing(false);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(err.response?.status === 404 ? t('You cannot change this call.') : typeof detail === 'string' ? t(detail) : t('Could not save the call status.'));
    } finally {
      setSaving(false);
    }
  };

  if (status && !editing) {
    return (
      <div className="mt-1.5 flex items-center gap-2">
        <CallStatusLabel status={status} />
        <button type="button" onClick={() => setEditing(true)} className="text-[13px] font-medium text-accent hover:underline">
          {t('Change')}
        </button>
      </div>
    );
  }

  return (
    <div className="mt-1.5">
      <div role="group" aria-label={t('Call status')} className="flex flex-wrap items-center gap-1.5">
        <span className="text-[13px] text-muted">{t('Call status')}:</span>
        {CALL_STATUSES.map(([key, label]) => (
          <button
            key={key}
            type="button"
            disabled={saving}
            aria-pressed={status === key}
            onClick={() => save(key)}
            className={`btn btn-secondary h-7 px-2.5 text-[13px] disabled:opacity-50 ${status === key ? 'border-accent text-accent' : ''}`}
          >
            {t(label)}
          </button>
        ))}
        {status && (
          <button type="button" onClick={() => { setEditing(false); setError(''); }} className="text-[13px] text-muted hover:underline">
            {t('Cancel')}
          </button>
        )}
      </div>
      {error && <p role="alert" className="mt-1 text-[13px] text-error">{error}</p>}
    </div>
  );
}
