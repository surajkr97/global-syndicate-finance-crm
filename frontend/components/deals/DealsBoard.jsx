'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { dealsHomePath } from '../../lib/leadsPaths';
import api from '../../services/api';
import { useNotification } from '../../contexts/NotificationContext';
import { useAuth } from '../../contexts/AuthContext';
import { useT } from '../../contexts/LocaleContext';
import Skeleton from '../shared/Skeleton';
import { Plus, Upload, Undo2 } from 'lucide-react';
import Segmented from '../ui/Segmented';
import CsvImportModal, { useImportUndo } from '../shared/CsvImportModal';
import StageEditor from './StageEditor';

function formatMoney(value) {
  const n = Number(value);
  if (Number.isNaN(n)) return value ?? '—';
  return n.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
}

function roleOf(user) {
  return String(user?.role || '').toLowerCase();
}

const ALLOWED_REQUIRED_FIELDS = ['title', 'amount', 'expected_close', 'client_id', 'probability'];

function parseMoveErrorDetail(detail, fallback = 'Request failed') {
  if (!detail) return fallback;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    const msgs = detail.map((e) => e?.msg).filter(Boolean);
    return msgs.length ? msgs.join('; ') : fallback;
  }
  if (typeof detail === 'object' && detail.message) {
    const missing = detail.missing_fields;
    if (missing?.length) return `${detail.message}: ${missing.join(', ')}`;
    return detail.message;
  }
  return fallback;
}

// Won and Lost are separate stages underneath (reports count them apart) but one "Closed" column on screen.
function boardColumns(stages) {
  const open = [];
  const closed = { key: 'closed', closed: true, deals: [], total: 0 };
  for (const stage of stages) {
    const deals = (stage.deals || []).map((deal) => ({ ...deal, stage_type: stage.stage_type }));
    if (stage.stage_type === 'open') {
      open.push({ ...stage, key: `stage-${stage.stage_id}`, deals });
    } else {
      closed.deals.push(...deals);
      closed.total += Number(stage.stage_total) || 0;
    }
  }
  return stages.some((s) => s.stage_type !== 'open') ? [...open, closed] : open;
}

export default function DealsBoard() {
  const [board, setBoard] = useState(null);
  const [stages, setStages] = useState([]);
  const [pipelines, setPipelines] = useState([]);
  const [pipelineId, setPipelineId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [creating, setCreating] = useState(false);
  const [movingId, setMovingId] = useState(null);
  const [togglingBlueprint, setTogglingBlueprint] = useState(false);
  const [view, setView] = useState('');
  const [savedFilters, setSavedFilters] = useState([]);
  const [savingFilter, setSavingFilter] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [moreRight, setMoreRight] = useState(false);
  const [editingStages, setEditingStages] = useState(false);
  const boardRef = useRef(null);

  const basePath = dealsHomePath(usePathname());
  const { showToast } = useNotification();
  const { user } = useAuth();
  const t = useT();
  const canConfigure = ['admin', 'md'].includes(roleOf(user));

  useEffect(() => {
    fetchPipelines();
    api.get('/saved-filters')
      .then((res) => setSavedFilters(res.data?.items ?? []))
      .catch(() => setSavedFilters([]));
  }, []);

  useEffect(() => {
    if (pipelineId == null) return;
    fetchBoard(pipelineId, view);
  }, [pipelineId, view]);

  const fetchPipelines = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/deals/pipelines');
      const items = res.data.items || [];
      setPipelines(items);
      const current = items.find((p) => p.is_default) || items[0];
      setPipelineId(current ? current.id : null);
      if (!current) setLoading(false);
    } catch (err) {
      console.error('Failed to fetch pipelines', err);
      setError('Unable to load deals. Please try again.');
      setLoading(false);
    }
  };

  const fetchBoard = async (pid, boardView = view) => {
    setLoading(true);
    setError(null);
    try {
      const params = { pipeline_id: pid };
      if (boardView) params.view = boardView;
      const [boardRes, stagesRes] = await Promise.all([
        api.get('/deals/board', { params }),
        api.get('/deals/stages', { params: { pipeline_id: pid } }),
      ]);
      setBoard(boardRes.data);
      const rawStages = stagesRes.data?.items ?? stagesRes.data;
      setStages(Array.isArray(rawStages) ? rawStages : []);
    } catch (err) {
      console.error('Failed to fetch deals board', err);
      setError('Unable to load deals. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const refreshBoard = () => {
    if (pipelineId != null) fetchBoard(pipelineId, view);
  };

  const { canUndo, undo, undoing, refreshBatch } = useImportUndo('deal', refreshBoard);

  const handleCreateDeal = async () => {
    const title = window.prompt('Deal title:');
    if (!title) return;
    const amountStr = window.prompt('Amount:', '0');
    if (amountStr === null) return;
    const amount = Number(amountStr);
    if (Number.isNaN(amount)) {
      showToast('Amount must be a number', 'error');
      return;
    }
    setCreating(true);
    try {
      const payload = { title, amount };
      if (pipelineId != null) payload.pipeline_id = pipelineId;
      await api.post('/deals', payload);
      showToast('Deal created', 'success');
      await fetchBoard(pipelineId, view);
    } catch (err) {
      console.error('Failed to create deal', err);
      showToast(err.response?.data?.detail || 'Failed to create deal', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleSaveFilter = async () => {
    const name = window.prompt('Name this view:');
    if (!name || !name.trim()) return;
    setSavingFilter(true);
    try {
      const filters = {};
      if (view) filters.view = view;
      if (pipelineId != null) filters.pipeline_id = pipelineId;
      const res = await api.post('/saved-filters', {
        name: name.trim(),
        object_type: 'deal',
        filters,
      });
      setSavedFilters((prev) => [...prev, res.data].sort((a, b) => a.name.localeCompare(b.name)));
      showToast('View saved', 'success');
    } catch (err) {
      showToast(err.response?.data?.detail || 'Could not save view', 'error');
    } finally {
      setSavingFilter(false);
    }
  };

  const applySavedFilter = (id) => {
    const row = savedFilters.find((f) => String(f.id) === String(id));
    if (!row) return;
    const filters = row.filters || {};
    setView(filters.view || '');
    if (filters.pipeline_id) setPipelineId(filters.pipeline_id);
  };

  const handleNewPipeline = async () => {
    const name = window.prompt('Pipeline name:');
    if (!name) return;
    try {
      const res = await api.post('/deals/pipelines', { name });
      showToast('Pipeline created', 'success');
      const itemsRes = await api.get('/deals/pipelines');
      const items = itemsRes.data.items || [];
      setPipelines(items);
      setPipelineId(res.data.id);
    } catch (err) {
      showToast(err.response?.data?.detail || 'Failed to create pipeline', 'error');
    }
  };

  const handleBlueprintToggle = async (enabled) => {
    if (pipelineId == null) return;
    setTogglingBlueprint(true);
    try {
      await api.patch(`/deals/pipelines/${pipelineId}`, { blueprint_enabled: enabled });
      const itemsRes = await api.get('/deals/pipelines');
      setPipelines(itemsRes.data.items || []);
      await fetchBoard(pipelineId, view);
    } catch (err) {
      console.error('Failed to toggle blueprint', err);
      showToast(parseMoveErrorDetail(err.response?.data?.detail, 'Failed to update blueprint'), 'error');
    } finally {
      setTogglingBlueprint(false);
    }
  };

  const handleRequiredFieldsChange = async (stageId, keys) => {
    try {
      await api.patch(`/deals/stages/${stageId}`, { required_fields: keys });
      await fetchBoard(pipelineId, view);
    } catch (err) {
      console.error('Failed to update required fields', err);
      showToast(parseMoveErrorDetail(err.response?.data?.detail, 'Failed to update required fields'), 'error');
    }
  };

  const handleMoveStage = async (dealId, newStageId) => {
    const target = stages.find((s) => s.id === newStageId);
    const payload = { stage_id: newStageId };
    if (target?.stage_type === 'lost') {
      const reason = window.prompt(t('Why was this file lost? (optional)'), '');
      if (reason === null) {
        await fetchBoard(pipelineId, view);
        return;
      }
      payload.lost_reason = reason;
    }
    setMovingId(dealId);
    try {
      await api.patch(`/deals/${dealId}/stage`, payload);
      await fetchBoard(pipelineId, view);
    } catch (err) {
      console.error('Failed to move deal', err);
      showToast(parseMoveErrorDetail(err.response?.data?.detail), 'error');
      await fetchBoard(pipelineId, view);
    } finally {
      setMovingId(null);
    }
  };

  const handleDecision = async (deal, result) => {
    if (result === 'rejected' && !window.confirm(t('Mark as rejected? The file closes as Lost.'))) return;
    setMovingId(deal.id);
    try {
      await api.post(`/deals/${deal.id}/decision`, { result });
      showToast(result === 'approved' ? t('Approved. Moved to the next stage.') : t('Rejected. The file is closed as Lost.'), 'success');
      await fetchBoard(pipelineId, view);
    } catch (err) {
      showToast(parseMoveErrorDetail(err.response?.data?.detail), 'error');
    } finally {
      setMovingId(null);
    }
  };

  const stageLabel = (stage) => {
    if (stage.stage_type === 'won') return `${t('Closed')} · ${t('Won')}`;
    if (stage.stage_type === 'lost') return `${t('Closed')} · ${t('Lost')}`;
    return stage.name;
  };

  const moveOptions = (currentId) => stages
    .filter((s) => s.is_active !== false || s.id === currentId)
    .sort((a, b) => (a.stage_type === 'open' ? 0 : 1) - (b.stage_type === 'open' ? 0 : 1) || a.position - b.position);

  const updateEdge = useCallback(() => {
    const el = boardRef.current;
    setMoreRight(Boolean(el) && el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);

  useEffect(() => {
    updateEdge();
    window.addEventListener('resize', updateEdge);
    return () => window.removeEventListener('resize', updateEdge);
  }, [updateEdge, board]);

  const totalDeals = (board?.stages || []).reduce((sum, s) => sum + (s.deals?.length || 0), 0);
  const columns = boardColumns(board?.stages || []);
  const selected = pipelines.find((p) => p.id === pipelineId);

  if (loading && !board) {
    return (
      <div className="min-h-[calc(100vh-56px)] bg-page">
        <div className="bg-surface border-b border-border px-6 py-4">
          <div className="max-w-[1400px] mx-auto flex items-center justify-between">
            <div className="space-y-2">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-4 w-32 opacity-60" />
            </div>
          </div>
        </div>
        <div className="max-w-[1400px] mx-auto px-6 py-8 grid grid-flow-col auto-cols-[minmax(11.5rem,1fr)] gap-3 overflow-x-auto">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="space-y-3">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-56px)] bg-page">
        <div className="flex flex-col items-center gap-3">
          <p className="text-[14px] text-error">{t(error)}</p>
          <button type="button" onClick={() => (pipelineId != null ? fetchBoard(pipelineId, view) : fetchPipelines())} className="btn btn-secondary">{t('Try again')}</button>
        </div>
      </div>
    );
  }

  const selectClass = 'h-9 text-[14px] bg-surface border border-border-strong rounded-md pl-3 text-primary focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20';

  return (
    <div className="min-h-[calc(100vh-56px)] bg-page flex flex-col">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('Deals')}</h1>
          <p className="page-subtitle">
            {selected?.name || board?.pipeline_name || t('Deals by stage')}
          </p>
        </div>
        <div className="flex items-stretch gap-6 flex-wrap justify-end">
          <dl className="hidden sm:flex items-stretch rounded-lg border border-border bg-surface divide-x divide-border">
            <div className="px-5 py-2">
              <dt className="text-[13px] text-muted">{t('Open forecast')}</dt>
              <dd className="text-[19px] leading-tight text-primary tabular-nums">{formatMoney(board?.open_forecast)}</dd>
            </div>
            <div className="px-5 py-2">
              <dt className="text-[13px] text-muted">{t('Won')}</dt>
              <dd className="text-[19px] leading-tight text-success tabular-nums">{formatMoney(board?.won_value)}</dd>
            </div>
          </dl>
          <div className="flex items-center gap-2">
            {canUndo && (
              <button type="button" onClick={undo} disabled={undoing} className="btn btn-ghost disabled:opacity-50">
                <Undo2 size={14} aria-hidden="true" /> {t('Undo last import')}
              </button>
            )}
            <button type="button" onClick={() => setImportOpen(true)} className="btn btn-secondary">
              <Upload size={14} aria-hidden="true" /> {t('Import CSV')}
            </button>
            <button onClick={handleCreateDeal} disabled={creating} className="btn btn-primary disabled:opacity-50">
              <Plus size={14} strokeWidth={2.25} aria-hidden="true" /> {t('New Deal')}
            </button>
          </div>
        </div>
      </div>

      <div className="page-body flex-1 w-full">
        <div className="flex items-center gap-x-3 gap-y-2 flex-wrap mb-4">
          <Segmented
            label={t('Deal view')}
            value={view}
            onChange={setView}
            options={[
              { id: '', label: t('All') },
              { id: 'due_today', label: t('Due today') },
              { id: 'rotting', label: t('Rotting') },
            ]}
          />
          <label>
            <span className="sr-only">Pipeline</span>
            <select value={pipelineId ?? ''} onChange={(e) => setPipelineId(Number(e.target.value))} className={selectClass}>
              {pipelines.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}{p.is_default ? ' (default)' : ''}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="sr-only">Saved views</span>
            <select
              value=""
              onChange={(e) => {
                if (e.target.value) applySavedFilter(e.target.value);
                e.target.value = '';
              }}
              className={selectClass}
            >
              <option value="">{t('Saved views')}</option>
              {savedFilters.map((f) => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
            </select>
          </label>
          <button type="button" onClick={handleSaveFilter} disabled={savingFilter} className="btn btn-ghost disabled:opacity-50">
            {t('Save view')}
          </button>
          {canConfigure && pipelineId != null && selected && (
            <label className="flex items-center gap-2 text-[14px] text-secondary">
              <input
                type="checkbox"
                checked={Boolean(selected.blueprint_enabled)}
                onChange={(e) => handleBlueprintToggle(e.target.checked)}
                disabled={togglingBlueprint}
                className="rounded border-border-strong accent-[var(--color-accent)]"
              />
              {t('Enforce blueprint')}
            </label>
          )}
          {canConfigure && pipelineId != null && (
            <button type="button" onClick={() => setEditingStages(true)} className="btn btn-ghost">
              {t('Edit stages')}
            </button>
          )}
          {canConfigure && (
            <button type="button" onClick={handleNewPipeline} className="btn btn-ghost">
              {t('New pipeline')}
            </button>
          )}
        </div>

        {totalDeals === 0 && (
          <p className="text-[14px] text-muted mb-4">
            {view === 'due_today'
              ? t('No deals due today.')
              : view === 'rotting'
                ? t('No rotting deals.')
                : t('No deals in this pipeline yet.')}
          </p>
        )}
        <div className="relative">
        <div ref={boardRef} onScroll={updateEdge} className="grid grid-flow-col auto-cols-[minmax(11.5rem,1fr)] gap-3 overflow-x-auto overscroll-x-contain pb-4 items-start">
          {columns.map((stage) => (
            <section key={stage.key} aria-label={stage.closed ? t('Closed') : stage.name} className="min-w-0 flex flex-col rounded-[10px] bg-surface-elevated">
              <div className="px-3.5 pt-3 pb-3">
                <h2 className="flex items-baseline gap-2 text-[14px] font-medium text-secondary">
                  <span className="truncate">{stage.closed ? t('Closed') : stage.name}</span>
                  <span className="text-[13px] font-normal text-muted tabular-nums">{stage.deals.length}</span>
                </h2>
                <p className="mt-1 text-[18px] leading-tight text-primary tabular-nums">{formatMoney(stage.closed ? stage.total : stage.stage_total)}</p>
                {stage.closed ? (
                  <p className="text-[13px] text-muted">{t('Won')} / {t('Lost')}</p>
                ) : (
                  <p className="text-[13px] text-muted tabular-nums">{t('Weighted')} {formatMoney(stage.weighted_value)}</p>
                )}
                {stage.decision && <p className="mt-1 text-[13px] text-muted">{t('Ends in Approved or Rejected')}</p>}
                {!stage.closed && stage.is_active === false && <p className="mt-1 text-[13px] text-muted">{t('Hidden stage')}</p>}
                {stage.required_fields?.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {stage.required_fields.map((field) => (
                      <span key={field} className="badge badge-info">{field}</span>
                    ))}
                  </div>
                )}
                {!stage.closed && canConfigure && selected?.blueprint_enabled && (
                  <label className="mt-2 block">
                    <span className="text-[13px] text-muted">{t('Required to leave')}</span>
                    <select
                      multiple
                      value={stage.required_fields || []}
                      onChange={(e) => {
                        const keys = Array.from(e.target.selectedOptions, (o) => o.value);
                        handleRequiredFieldsChange(stage.stage_id, keys);
                      }}
                      className="mt-1 w-full text-[13px] bg-surface border border-border-strong rounded-md px-1.5 py-1 text-primary focus:outline-none focus:border-accent"
                      size={3}
                    >
                      {ALLOWED_REQUIRED_FIELDS.map((field) => (
                        <option key={field} value={field}>{field}</option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              <div className="px-1.5 pb-1.5 space-y-1.5 min-h-[72px]">
                {stage.deals.length === 0 ? (
                  <p className="text-[13px] text-muted text-center py-5">{t('No deals in this stage')}</p>
                ) : (
                  stage.deals.map((deal) => (
                    <div key={deal.id} className="bg-surface border border-border-subtle rounded-lg p-3 transition-colors duration-150 hover:border-border-strong">
                      <Link href={`${basePath}/${deal.id}`} className="block focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent rounded">
                        <p className="text-[14px] text-primary leading-snug line-clamp-2">{deal.title}</p>
                        <p className="mt-1.5 text-[17px] leading-none font-medium text-primary tabular-nums">{formatMoney(deal.amount)}</p>
                        <div className="mt-2 flex items-center justify-between gap-2 min-h-[22px]">
                          {deal.stage_type === 'won' && <span className="badge badge-success">{t('Won')}</span>}
                          {deal.stage_type === 'lost' && <span className="badge badge-neutral">{t('Lost')}</span>}
                          {deal.stage_type === 'open' && (
                            <span className="text-[13px] text-muted tabular-nums">
                              {deal.effective_probability != null ? `${deal.effective_probability}% ${t('likely')}` : ''}
                            </span>
                          )}
                          {deal.missing_next_activity && (
                            <span className="badge badge-warning shrink-0">{t('No next step')}</span>
                          )}
                        </div>
                        {deal.lost_reason && <p className="mt-1.5 text-[13px] text-secondary line-clamp-2">{deal.lost_reason}</p>}
                      </Link>
                      {stage.decision && (
                        <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                          <button type="button" disabled={movingId === deal.id} onClick={() => handleDecision(deal, 'approved')} className="btn btn-secondary h-8 px-2 text-[13px] disabled:opacity-50">
                            {t('Approved')}
                          </button>
                          <button type="button" disabled={movingId === deal.id} onClick={() => handleDecision(deal, 'rejected')} className="btn btn-ghost h-8 px-2 text-[13px] text-error disabled:opacity-50">
                            {t('Rejected')}
                          </button>
                        </div>
                      )}
                      <select
                        value={deal.stage_id}
                        disabled={movingId === deal.id}
                        onChange={(e) => handleMoveStage(deal.id, Number(e.target.value))}
                        aria-label={`${t('Move to stage')}: ${deal.title}`}
                        className="mt-2.5 w-full h-8 text-[13px] bg-surface-elevated border border-transparent rounded-md pl-2.5 text-secondary hover:border-border focus:outline-none focus:border-accent disabled:opacity-50"
                      >
                        {moveOptions(deal.stage_id).map((s) => (
                          <option key={s.id} value={s.id}>{stageLabel(s)}</option>
                        ))}
                      </select>
                    </div>
                  ))
                )}
              </div>
            </section>
          ))}
        </div>
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-0 right-0 w-14 bg-gradient-to-l from-page to-transparent transition-opacity duration-200 ${moreRight ? 'opacity-100' : 'opacity-0'}`}
          />
        </div>
      </div>
      {editingStages && (
        <StageEditor
          pipelineId={pipelineId}
          stages={stages}
          onClose={() => setEditingStages(false)}
          onChanged={() => fetchBoard(pipelineId, view)}
        />
      )}
      <CsvImportModal
        entity="deals"
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        onRefresh={() => { refreshBoard(); refreshBatch(); }}
      />
    </div>
  );
}
