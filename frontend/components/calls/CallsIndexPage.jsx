'use client';

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { format } from 'date-fns';
import { ChevronLeft, ChevronRight, Phone, Play } from 'lucide-react';
import api from '../../services/api';
import { useT } from '../../contexts/LocaleContext';
import { leadsHomePath, clientsHomePath } from '../../lib/objectPaths.cjs';
import Skeleton from '../shared/Skeleton';
import Segmented from '../ui/Segmented';
import { CallStatusBadge, CallDepartmentBadge, CallDirectionIcon, formatDuration } from './CallBadges';
import { CallStatusLabel } from './CallStatusPicker';
import CallRecordingPlayer from './CallRecordingPlayer';

const PAGE_SIZE = 50;

function isoDay(date) {
  return format(date, 'yyyy-MM-dd');
}

function defaultRange() {
  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - 6);
  return { from: isoDay(from), to: isoDay(to) };
}

function NotesCell({ call, onSaved }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(call.notes || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const res = await api.patch(`/calls/${call.id}`, { notes: value });
      onSaved(call.id, res.data?.notes ?? value);
      setEditing(false);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : t('Could not save note'));
    } finally {
      setSaving(false);
    }
  };

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => { setValue(call.notes || ''); setEditing(true); }}
        className="text-left text-[14px] w-full max-w-[260px] truncate hover:text-primary text-secondary"
        title={call.notes || t('Add note')}
      >
        {call.notes || <span className="text-muted">{t('Add note')}</span>}
      </button>
    );
  }
  return (
    <div className="w-[260px] space-y-1.5">
      <textarea
        autoFocus
        rows={2}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        aria-label={t('Call notes')}
        className="input text-[13px]"
      />
      {error && <p className="text-[12px] text-error">{error}</p>}
      <div className="flex gap-1.5">
        <button type="button" onClick={save} disabled={saving} className="btn btn-primary">
          {saving ? t('Saving…') : t('Save')}
        </button>
        <button type="button" onClick={() => setEditing(false)} disabled={saving} className="btn btn-ghost">
          {t('Cancel')}
        </button>
      </div>
    </div>
  );
}

export default function CallsIndexPage() {
  const t = useT();
  const pathname = usePathname();
  const params = useSearchParams();
  const initial = useMemo(() => {
    const d = defaultRange();
    return {
      from: params.get('date_from') || d.from,
      to: params.get('date_to') || d.to,
      department: params.get('department') || '',
      status: params.get('status') || '',
      direction: params.get('direction') || '',
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [dateFrom, setDateFrom] = useState(initial.from);
  const [dateTo, setDateTo] = useState(initial.to);
  const [department, setDepartment] = useState(initial.department);
  const [status, setStatus] = useState(initial.status);
  const [direction, setDirection] = useState(initial.direction);
  const [page, setPage] = useState(0);

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [playingId, setPlayingId] = useState(null);
  const [error, setError] = useState('');

  const baseParams = useCallback(() => {
    const p = {};
    if (dateFrom) p.date_from = dateFrom;
    if (dateTo) p.date_to = dateTo;
    if (department) p.department = department;
    if (direction) p.direction = direction;
    return p;
  }, [dateFrom, dateTo, department, direction]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const p = { ...baseParams(), skip: page * PAGE_SIZE, limit: PAGE_SIZE };
      if (status) p.status = status;
      const res = await api.get('/calls', { params: p });
      setItems(res.data.items || []);
      setTotal(res.data.total || 0);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : t('Could not load calls'));
    } finally {
      setLoading(false);
    }
  }, [baseParams, status, page, t]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const results = await Promise.all(
          ['answered', 'missed', 'abandoned'].map((s) =>
            api.get('/calls', { params: { ...baseParams(), status: s, limit: 1 } }),
          ),
        );
        if (!cancelled) {
          setCounts({
            answered: results[0].data.total || 0,
            missed: results[1].data.total || 0,
            abandoned: results[2].data.total || 0,
          });
        }
      } catch {
        if (!cancelled) setCounts(null);
      }
    };
    run();
    return () => { cancelled = true; };
  }, [baseParams]);

  const onSaved = (id, notes) => {
    setItems((prev) => prev.map((c) => (c.id === id ? { ...c, notes } : c)));
  };

  const change = (setter) => (e) => { setter(e.target.value); setPage(0); };
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const callerCell = (c) => {
    if (c.lead_id && c.lead_name) {
      return <Link href={`${leadsHomePath(pathname)}/${c.lead_id}`} className="font-medium text-primary hover:text-accent hover:underline">{c.lead_name}</Link>;
    }
    if (c.client_id && c.client_name) {
      return <Link href={`${clientsHomePath(pathname)}/${c.client_id}`} className="font-medium text-primary hover:text-accent hover:underline">{c.client_name}</Link>;
    }
    const num = c.direction === 'outbound' ? c.to_phone : c.from_phone;
    return <span className="text-primary tabular-nums">{num || t('Unknown caller')}</span>;
  };

  const summary = [
    { key: 'answered', label: 'Answered', color: 'text-success' },
    { key: 'missed', label: 'Missed', color: 'text-error' },
    { key: 'abandoned', label: 'Abandoned', color: 'text-secondary' },
  ];

  const pick = (setter) => (value) => { setter(value); setPage(0); };

  return (
    <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('Calls')}</h1>
          <p className="page-subtitle">{t('Every call in and out, with who called and why')}</p>
        </div>
        <dl className="flex items-stretch rounded-lg border border-border bg-surface divide-x divide-border">
          {summary.map((s) => (
            <div key={s.key} className="px-5 py-2 min-w-[96px]">
              <dd className={`text-[22px] leading-tight font-semibold tabular-nums ${s.color}`}>
                {counts ? counts[s.key] : '–'}
              </dd>
              <dt className="text-[13px] text-muted">{t(s.label)}</dt>
            </div>
          ))}
        </dl>
      </div>

      <div className="page-body space-y-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Segmented
            label={t('Outcome')}
            value={status}
            onChange={pick(setStatus)}
            options={[
              { id: '', label: t('All calls') },
              { id: 'answered', label: t('Answered') },
              { id: 'missed', label: t('Missed') },
              { id: 'abandoned', label: t('Abandoned') },
              { id: 'live', label: t('Live') },
            ]}
          />
          <Segmented
            label={t('Pressed')}
            value={department}
            onChange={pick(setDepartment)}
            options={[
              { id: '', label: t('Any') },
              { id: 'sales', label: t('Sales') },
              { id: 'support', label: t('Support') },
            ]}
          />
          <Segmented
            label={t('Direction')}
            value={direction}
            onChange={pick(setDirection)}
            options={[
              { id: '', label: t('Any') },
              { id: 'inbound', label: t('Inbound') },
              { id: 'outbound', label: t('Outbound') },
            ]}
          />
          <div className="flex items-center gap-2 sm:ml-auto text-[13px] text-muted">
            <label className="flex items-center gap-2">
              {t('From')}
              <input type="date" value={dateFrom} max={dateTo || undefined} onChange={change(setDateFrom)} className="h-9 px-2 text-[13px] border border-border-strong rounded-md bg-surface text-primary" />
            </label>
            <label className="flex items-center gap-2">
              {t('To')}
              <input type="date" value={dateTo} min={dateFrom || undefined} onChange={change(setDateTo)} className="h-9 px-2 text-[13px] border border-border-strong rounded-md bg-surface text-primary" />
            </label>
          </div>
        </div>

        <div className="panel">
          {error ? (
            <div className="px-4 py-10 text-center">
              <p className="text-[13px] text-error mb-3">{error}</p>
              <button type="button" onClick={load} className="btn btn-primary">{t('Retry')}</button>
            </div>
          ) : loading ? (
            <div className="divide-y divide-border-subtle">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="flex items-center gap-4 px-5 h-[52px]">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-5 w-16 rounded-full" />
                  <Skeleton className="h-4 w-40" />
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <Phone className="mx-auto mb-2 text-muted" size={20} />
              <p className="text-sm font-medium text-primary">{t('No calls found')}</p>
              <p className="text-[13px] text-muted mt-1">{t('No calls in this period. Widen the dates or clear the filters. Calls appear here as soon as someone rings your business number.')}</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[14px]">
                <thead>
                  <tr className="bg-surface-elevated border-b border-border text-[13px] text-muted">
                    <th className="pl-5 pr-3 h-10 font-normal whitespace-nowrap">{t('Time')}</th>
                    <th className="px-3 font-normal">{t('Caller')}</th>
                    <th className="px-3 font-normal whitespace-nowrap">{t('Pressed')}</th>
                    <th className="px-3 font-normal whitespace-nowrap">{t('Outcome')}</th>
                    <th className="px-3 font-normal whitespace-nowrap">{t('Agent')}</th>
                    <th className="px-3 font-normal text-right whitespace-nowrap">{t('Duration')}</th>
                    <th className="pl-3 pr-5 font-normal">{t('Notes')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {items.map((c) => {
                    const when = c.started_at || c.logged_at;
                    const number = c.direction === 'outbound' ? c.to_phone : c.from_phone;
                    const named = (c.lead_id && c.lead_name) || (c.client_id && c.client_name);
                    return (
                      <Fragment key={c.id}>
                      <tr className="hover:bg-surface-elevated align-middle min-h-[52px]">
                        <td className="pl-5 pr-3 py-2 whitespace-nowrap text-secondary tabular-nums">
                          {when ? format(new Date(when.endsWith('Z') || /[+-]\d\d:?\d\d$/.test(when) ? when : `${when}Z`), 'd MMM, h:mm a') : '–'}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2.5">
                            <CallDirectionIcon call={c} />
                            <div className="min-w-0">
                              <div className="leading-tight">{callerCell(c)}</div>
                              {named && number && <div className="text-[13px] text-muted tabular-nums">{number}</div>}
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          {c.department ? <CallDepartmentBadge department={c.department} /> : <span className="text-muted">–</span>}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <CallStatusBadge status={c.status} />
                          {!c.status && c.call_status && <CallStatusLabel status={c.call_status} />}
                          {!c.status && !c.call_status && <span className="text-muted capitalize">{t(c.direction === 'outbound' ? 'Outbound' : 'Inbound')}</span>}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap text-secondary">{c.agent_name || <span className="text-muted">–</span>}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-secondary">
                          <div>{formatDuration(c.duration_seconds)}</div>
                          {c.has_recording && (
                            <button
                              type="button"
                              onClick={() => setPlayingId((id) => (id === c.id ? null : c.id))}
                              aria-expanded={playingId === c.id}
                              aria-label={t('Play recording')}
                              className="btn btn-ghost h-7 px-2 mt-1 text-[13px] gap-1"
                            >
                              <Play size={13} aria-hidden="true" />
                              {t('Play')}
                            </button>
                          )}
                        </td>
                        <td className="pl-3 pr-5 py-2"><NotesCell call={c} onSaved={onSaved} /></td>
                      </tr>
                      {playingId === c.id && (
                        <tr className="bg-surface-elevated">
                          <td colSpan={7} className="pl-5 pr-5 py-2.5">
                            <CallRecordingPlayer call={c} autoLoad />
                          </td>
                        </tr>
                      )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {!error && total > 0 && (
            <div className="flex items-center justify-between px-5 py-2.5 border-t border-border text-[13px] text-muted">
              <span>{total} {t('calls')}</span>
              <div className="flex items-center gap-2">
                <button type="button" className="btn btn-ghost" disabled={page === 0} onClick={() => setPage((p) => p - 1)} aria-label={t('Previous')}>
                  <ChevronLeft size={14} />
                </button>
                <span className="tabular-nums">{page + 1} / {pages}</span>
                <button type="button" className="btn btn-ghost" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)} aria-label={t('Next')}>
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
