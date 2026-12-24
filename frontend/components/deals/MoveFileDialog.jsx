'use client';

import { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import api from '../../services/api';
import { useT } from '../../contexts/LocaleContext';

// Pass `stage` to confirm one move, or `choices` to let the person pick the stage first.
export default function MoveFileDialog({ deal, stage: fixedStage, choices = null, onClose, onMoved }) {
  const t = useT();
  const [picked, setPicked] = useState(null);
  const stage = fixedStage || choices?.find((s) => s.id === Number(picked)) || null;
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lost = stage?.stage_type === 'lost';
  const won = stage?.stage_type === 'won';
  const canNote = lost || Boolean(deal.lead_id || deal.client_id);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const title = choices ? t('Move to stage') : won ? t('Close as Won') : lost ? t('Close as Lost') : `${t('Move to')} ${stage.name}`;

  const submit = async (e) => {
    e.preventDefault();
    if (!stage) return;
    setBusy(true);
    setError('');
    const payload = { stage_id: stage.id };
    const value = text.trim();
    if (value && lost) payload.lost_reason = value;
    else if (value && canNote) payload.note = value;
    try {
      await api.patch(`/deals/${deal.id}/stage`, payload);
      onMoved();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : detail?.message || t('Could not move the deal.'));
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 p-4 pt-[12vh]" onMouseDown={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="move-file-title"
        onSubmit={submit}
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-lg border border-border bg-surface shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <h2 id="move-file-title" className="text-[16px] font-semibold text-primary">{title}</h2>
          <button type="button" onClick={onClose} className="btn btn-ghost px-2" aria-label={t('Close')}>
            <X size={16} />
          </button>
        </div>
        <div className="space-y-3 px-5 py-4">
          <p className="text-[14px] text-primary">{deal.title}</p>
          {choices && (
            <label className="block">
              <span className="mb-1 block text-[13px] text-muted">{t('Stage')}</span>
              <select required value={picked ?? ''} onChange={(e) => setPicked(Number(e.target.value))} className="input">
                <option value="" disabled>{t('Choose a stage')}</option>
                {choices.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
          )}
          {won && <p className="text-[13px] text-muted">{t('The lead becomes a client.')}</p>}
          {canNote && (
            <label className="block">
              <span className="mb-1 block text-[13px] text-muted">
                {lost ? t('Why was this deal lost? (optional)') : t('Note (optional)')}
              </span>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={2000}
                rows={3}
                className="input min-h-[5rem] py-2"
                autoFocus={!choices}
              />
            </label>
          )}
          {error && <p role="alert" className="text-[13px] text-error">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
          <button type="button" onClick={onClose} className="btn btn-ghost">{t('Cancel')}</button>
          <button type="submit" disabled={busy || !stage} className="btn btn-primary disabled:opacity-50">
            {busy && <Loader2 size={14} className="animate-spin" />}
            {won ? t('Close as Won') : lost ? t('Close as Lost') : t('Move')}
          </button>
        </div>
      </form>
    </div>
  );
}
