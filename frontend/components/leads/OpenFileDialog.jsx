'use client';

import { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import api from '../../services/api';
import { useT } from '../../contexts/LocaleContext';

export default function OpenFileDialog({ lead, onClose, onOpened }) {
  const t = useT();
  const [title, setTitle] = useState([lead.name, lead.company].filter(Boolean).join(' · '));
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = async (e) => {
    e.preventDefault();
    const value = amount.trim() === '' ? 0 : Number(amount);
    if (!title.trim()) {
      setError(t('Enter a name for the file.'));
      return;
    }
    if (Number.isNaN(value) || value < 0) {
      setError(t('Loan amount must be a number.'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await api.post('/deals', {
        title: title.trim(),
        amount: value,
        lead_id: lead.id,
        assigned_to_id: lead.assigned_to_id ?? null,
        team_id: lead.team_id ?? null,
      });
      onOpened(res.data);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : t('Could not open the file.'));
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 p-4 pt-[12vh]" onMouseDown={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="open-file-title"
        onSubmit={submit}
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-lg border border-border bg-surface shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <h2 id="open-file-title" className="text-[16px] font-semibold text-primary">{t('Open loan file')}</h2>
          <button type="button" onClick={onClose} className="btn btn-ghost px-2" aria-label={t('Close')}>
            <X size={16} />
          </button>
        </div>
        <div className="space-y-3 px-5 py-4">
          <p className="text-[13px] text-muted">{t('The file starts at Documents Received on the Loan files board.')}</p>
          <label className="block">
            <span className="mb-1 block text-[13px] text-muted">{t('File name')}</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={255} className="input" autoFocus />
          </label>
          <label className="block">
            <span className="mb-1 block text-[13px] text-muted">{t('Loan amount (₹)')}</span>
            <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0" className="input" />
          </label>
          {error && <p role="alert" className="text-[13px] text-error">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
          <button type="button" onClick={onClose} className="btn btn-ghost">{t('Cancel')}</button>
          <button type="submit" disabled={busy} className="btn btn-primary disabled:opacity-50">
            {busy && <Loader2 size={14} className="animate-spin" />}
            {t('Open file')}
          </button>
        </div>
      </form>
    </div>
  );
}
