'use client';

import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Loader2, X } from 'lucide-react';
import api from '../../services/api';
import { useT } from '../../contexts/LocaleContext';

function apiDetail(err, fallback) {
  const detail = err?.response?.data?.detail;
  return typeof detail === 'string' && detail.trim() ? detail : fallback;
}

export default function StageEditor({ pipelineId, stages, onClose, onChanged }) {
  const t = useT();
  const [names, setNames] = useState({});
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const ordered = [...stages].sort((a, b) => a.position - b.position || a.id - b.id);
  const open = ordered.filter((s) => s.stage_type === 'open');
  const closed = ordered.filter((s) => s.stage_type !== 'open');

  useEffect(() => {
    setNames(Object.fromEntries(stages.map((s) => [s.id, s.name])));
  }, [stages]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const run = async (action) => {
    setBusy(true);
    setError('');
    try {
      await action();
      await onChanged();
    } catch (err) {
      setError(apiDetail(err, t('Could not save the change.')));
    } finally {
      setBusy(false);
    }
  };

  const saveOrder = (openIds) => api.put(`/deals/pipelines/${pipelineId}/stage-order`, {
    stage_ids: [...openIds, ...closed.map((s) => s.id)],
  });

  const rename = (stage) => {
    const name = (names[stage.id] || '').trim();
    if (!name || name === stage.name) {
      setNames((prev) => ({ ...prev, [stage.id]: stage.name }));
      return;
    }
    run(() => api.patch(`/deals/stages/${stage.id}`, { name }));
  };

  const move = (index, step) => {
    const ids = open.map((s) => s.id);
    const [id] = ids.splice(index, 1);
    ids.splice(index + step, 0, id);
    run(() => saveOrder(ids));
  };

  const add = (e) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    run(async () => {
      const last = open[open.length - 1];
      const res = await api.post('/deals/stages', {
        pipeline_id: pipelineId,
        name,
        position: (ordered[ordered.length - 1]?.position || 0) + 1,
        stage_type: 'open',
        default_probability: last ? Math.min(99, last.default_probability || 0) : 10,
      });
      await saveOrder([...open.map((s) => s.id), res.data.id]);
      setNewName('');
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 p-4 pt-[8vh]" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="stage-editor-title"
        className="w-full max-w-lg overflow-hidden rounded-lg border border-border bg-surface shadow-xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <h2 id="stage-editor-title" className="text-[16px] font-semibold text-primary">{t('Edit stages')}</h2>
          <button type="button" onClick={onClose} className="btn btn-ghost px-2" aria-label={t('Close')}>
            <X size={16} />
          </button>
        </div>
        <div className="max-h-[65vh] overflow-y-auto px-5 py-4">
          <p className="text-[13px] text-muted">
            {t('Rename, reorder or hide stages. A hidden stage stays on the board while files are in it.')}
          </p>
          <ol className="mt-3 space-y-2">
            {open.map((stage, index) => (
              <li key={stage.id} className={`flex items-center gap-2 ${stage.is_active ? '' : 'opacity-60'}`}>
                <input
                  value={names[stage.id] ?? ''}
                  onChange={(e) => setNames((prev) => ({ ...prev, [stage.id]: e.target.value }))}
                  onBlur={() => rename(stage)}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                  aria-label={t('Stage name')}
                  maxLength={255}
                  disabled={busy}
                  className="input min-w-0 flex-1"
                />
                {stage.decision && <span className="badge badge-info shrink-0">{t('Approve / Reject')}</span>}
                <button type="button" className="btn btn-ghost px-2" disabled={busy || index === 0} onClick={() => move(index, -1)} aria-label={`${t('Move up')}: ${stage.name}`}>
                  <ArrowUp size={14} />
                </button>
                <button type="button" className="btn btn-ghost px-2" disabled={busy || index === open.length - 1} onClick={() => move(index, 1)} aria-label={`${t('Move down')}: ${stage.name}`}>
                  <ArrowDown size={14} />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost w-16 shrink-0"
                  disabled={busy}
                  onClick={() => run(() => api.patch(`/deals/stages/${stage.id}`, { is_active: !stage.is_active }))}
                >
                  {stage.is_active ? t('Hide') : t('Show')}
                </button>
              </li>
            ))}
            {closed.length > 0 && (
              <li className="flex items-center gap-2 rounded-md bg-surface-elevated px-3 py-2 text-[14px] text-secondary">
                {t('Closed')} <span className="text-muted">({t('Won')} / {t('Lost')})</span>
                <span className="ml-auto text-[13px] text-muted">{t('Always last')}</span>
              </li>
            )}
          </ol>
          <form onSubmit={add} className="mt-4 flex gap-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t('New stage name')}
              aria-label={t('New stage name')}
              maxLength={255}
              disabled={busy}
              className="input min-w-0 flex-1"
            />
            <button type="submit" className="btn btn-secondary" disabled={busy || !newName.trim()}>
              {t('Add stage')}
            </button>
          </form>
          {error && <p role="alert" className="mt-3 text-[13px] text-error">{error}</p>}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
          {busy && <Loader2 size={16} className="animate-spin text-muted" aria-label={t('Saving')} />}
          <button type="button" className="btn btn-primary" onClick={onClose}>{t('Done')}</button>
        </div>
      </div>
    </div>
  );
}
