'use client';

import { useState } from 'react';
import { Loader2, Phone } from 'lucide-react';
import api from '../../services/api';
import { CALL_STATUSES } from '../calls/CallStatusPicker';
import { useT } from '../../contexts/LocaleContext';

export default function CallLogPanel({ parentType, parentId, onChanged }) {
  const t = useT();
  const [direction, setDirection] = useState('outbound');
  const [duration, setDuration] = useState('');
  const [callStatus, setCallStatus] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = {
        direction,
        call_status: direction === 'outbound' && callStatus ? callStatus : null,
        notes: notes || null,
        [`${parentType}_id`]: Number(parentId),
      };
      if (duration !== '') payload.duration_seconds = Number(duration);
      await api.post('/calls', payload);
      setCallStatus('');
      setNotes('');
      setDuration('');
      if (onChanged) onChanged();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : t('Could not log call'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel px-5 py-4">
      <form onSubmit={save} className="space-y-2">
        <h2 className="mb-2 text-[16px] font-semibold text-primary">{t('Call log')}</h2>
        <label className="block">
          <span className="sr-only">{t('Direction')}</span>
          <select value={direction} onChange={(e) => setDirection(e.target.value)} className="input">
            <option value="outbound">{t('Outgoing call')}</option>
            <option value="inbound">{t('Incoming call')}</option>
          </select>
        </label>
        <label className="block">
          <span className="sr-only">{t('Duration (seconds)')}</span>
          <input
            type="number"
            min="0"
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
            placeholder={t('Duration (seconds)')}
            className="input"
          />
        </label>
        {direction === 'outbound' && (
          <label className="block">
            <span className="sr-only">{t('Call status')}</span>
            <select value={callStatus} onChange={(e) => setCallStatus(e.target.value)} className="input">
              <option value="">{t('Call status (optional)')}</option>
              {CALL_STATUSES.map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
            </select>
          </label>
        )}
        <label className="block">
          <span className="sr-only">{t('Notes')}</span>
          <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('Notes')} className="input" />
        </label>
        {error && <p role="alert" className="text-[13px] text-error">{error}</p>}
        <button type="submit" disabled={saving || !parentId} className="btn btn-primary disabled:opacity-50">
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Phone size={14} />}
          {t('Log call')}
        </button>
      </form>
    </section>
  );
}
