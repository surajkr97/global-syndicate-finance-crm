'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { format } from 'date-fns';
import { ChevronLeft, ChevronRight, Phone } from 'lucide-react';
import api from '../../services/api';
import { useT } from '../../contexts/LocaleContext';
import { leadsHomePath, clientsHomePath } from '../../lib/objectPaths.cjs';
import Skeleton from '../shared/Skeleton';
import { CallStatusBadge, CallDepartmentBadge, formatDuration } from './CallBadges';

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
        className="text-left text-[13px] w-full max-w-[260px] truncate hover:text-primary text-secondary"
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
      return <Link href={`${leadsHomePath(pathname)}/${c.lead_id}`} className="font-medium text-primary hover:underline">{c.lead_name}</Link>;
    }
    if (c.client_id && c.client_name) {
      return <Link href={`${clientsHomePath(pathname)}/${c.client_id}`} className="font-medium text-primary hover:underline">{c.client_name}</Link>;
    }
    const num = c.direction === 'outbound' ? c.to_phone : c.from_phone;
    return <span className="text-secondary">{num || t('Unknown caller')}</span>;
  };

  const summary = [
    { key: 'answered', label: 'Answered', color: 'text-success' },
    { key: 'missed', label: 'Missed', color: 'text-error' },
    { key: 'abandoned', label: 'Abandoned', color: 'text-warning' },
  ];

  return (
    <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('Calls')}</h1>
          <p className="page-subtitle">{t('Every inbound and outbound call, with who called and why')}</p>
        </div>
      </div>

      <div className="page-body space-y-4">
        <div className="grid grid-cols-3 gap-3">
          {summary.map((s) => (
            <div key={s.key} className="bg-surface border border-border rounded-md p-3">
              <div className="text-[12px] font-medium text-muted">{t(s.label)}</div>
              <div className={`font-mono text-[22px] font-semibold tabular-nums ${s.color}`}>
                {counts ? counts[s.key] : '–'}
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <label className="text-[12px] text-muted">
            {t('From')}
            <input type="date" value={dateFrom} max={dateTo || undefined} onChange={change(setDateFrom)} className="input mt-1" />
          </label>
          <label className="text-[12px] text-muted">
            {t('To')}
            <input type="date" value={dateTo} min={dateFrom || undefined} onChange={change(setDateTo)} className="input mt-1" />
          </label>
          <label className="text-[12px] text-muted">
            {t('Department')}
            <select value={department} onChange={change(setDepartment)} className="input mt-1">
              <option value="">{t('All')}</option>
              <option value="sales">{t('Sales')}</option>
              <option value="support">{t('Support')}</option>
            </select>
          </label>
          <label className="text-[12px] text-muted">
            {t('Status')}
            <select value={status} onChange={change(setStatus)} className="input mt-1">
              <option value="">{t('All')}</option>
              <option value="answered">{t('Answered')}</option>
              <option value="missed">{t('Missed')}</option>
              <option value="abandoned">{t('Abandoned')}</option>
              <option value="live">{t('Live')}</option>
            </select>
          </label>
          <label className="text-[12px] text-muted">
            {t('Direction')}
            <select value={direction} onChange={change(setDirection)} className="input mt-1">
              <option value="">{t('All')}</option>
              <option value="inbound">{t('Inbound')}</option>
              <option value="outbound">{t('Outbound')}</option>
            </select>
          </label>
        </div>

        <div className="panel">
          {error ? (
            <div className="px-4 py-10 text-center">
              <p className="text-[13px] text-error mb-3">{error}</p>
              <button type="button" onClick={load} className="btn btn-primary">{t('Retry')}</button>
            </div>
          ) : loading ? (
            <div className="divide-y divide-border">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="flex items-center gap-4 px-4 py-3">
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
              <p className="text-[13px] text-muted mt-1">{t('Try a wider date range or different filters.')}</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead>
                  <tr className="border-b border-border text-[12px] text-muted">
                    {['Time', 'Caller', 'Number', 'Department', 'Agent', 'Duration', 'Status', 'Notes'].map((h) => (
                      <th key={h} className="px-4 py-2.5 font-medium whitespace-nowrap">{t(h)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {items.map((c) => {
                    const when = c.started_at || c.logged_at;
                    const number = c.direction === 'outbound' ? c.to_phone : c.from_phone;
                    return (
                      <tr key={c.id} className="hover:bg-surface-elevated align-top">
                        <td className="px-4 py-2.5 whitespace-nowrap text-secondary tabular-nums">
                          {when ? format(new Date(when.endsWith('Z') || /[+-]\d\d:?\d\d$/.test(when) ? when : `${when}Z`), 'd MMM, h:mm a') : '–'}
                        </td>
                        <td className="px-4 py-2.5">{callerCell(c)}</td>
                        <td className="px-4 py-2.5 whitespace-nowrap font-mono text-secondary">{number || '–'}</td>
                        <td className="px-4 py-2.5"><CallDepartmentBadge department={c.department} /></td>
                        <td className="px-4 py-2.5 whitespace-nowrap text-secondary">{c.agent_name || '–'}</td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-secondary">{formatDuration(c.duration_seconds)}</td>
                        <td className="px-4 py-2.5">
                          <CallStatusBadge status={c.status} />
                          {!c.status && <span className="text-muted capitalize">{c.direction}</span>}
                        </td>
                        <td className="px-4 py-2.5"><NotesCell call={c} onSaved={onSaved} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {!error && total > 0 && (
            <div className="flex items-center justify-between px-4 py-2.5 border-t border-border text-[12px] text-muted">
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
