'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import api from '../../services/api';
import { leadsHomePath } from '../../lib/leadsPaths';
import { announceLeadsChanged, useLiveRefresh } from '../../lib/useLiveRefresh';
import { useAuth } from '../../contexts/AuthContext';
import { useT } from '../../contexts/LocaleContext';
import BulkAssignBar, { SelectBox } from './BulkAssignBar';

function apiDetail(err, fallback) {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  return fallback;
}

const PAGE_SIZE = 50;

function teamLabel(lead) {
  if (!lead || typeof lead !== 'object') return null;
  if (Object.prototype.hasOwnProperty.call(lead, 'team_name') && lead.team_name) {
    return String(lead.team_name);
  }
  if (!Object.prototype.hasOwnProperty.call(lead, 'team') || lead.team == null || lead.team === '') {
    return null;
  }
  if (typeof lead.team === 'string') return lead.team;
  if (typeof lead.team === 'object' && lead.team.name) return String(lead.team.name);
  return null;
}

export default function UnassignedPoolPage() {
  const pathname = usePathname();
  const leadsHome = leadsHomePath(pathname);
  const { user } = useAuth();
  const t = useT();
  const role = user?.role;
  const canClaim = role === 'sales';
  const canAssign = role === 'manager' || role === 'md';

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [members, setMembers] = useState([]);
  const [membersError, setMembersError] = useState(null);
  const [membersLoading, setMembersLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [noticeKind, setNoticeKind] = useState('success');
  const [busyId, setBusyId] = useState(null);
  const [assignees, setAssignees] = useState({});
  const [selected, setSelected] = useState([]);

  const load = useCallback(async ({ silent } = {}) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await api.get('/leads', {
        params: { unassigned: true, limit: PAGE_SIZE, skip: page * PAGE_SIZE },
      });
      const data = res.data || {};
      const rows = Array.isArray(data.items) ? data.items : [];
      const count = Number(data.total) || 0;
      if (rows.length === 0 && page > 0) {
        setPage(Math.max(0, Math.ceil(count / PAGE_SIZE) - 1));
        return;
      }
      setItems(rows);
      setTotal(count);
    } catch (err) {
      setError(apiDetail(err, t('Could not load the pool.')));
      setItems([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [t, page]);

  const loadMembers = useCallback(async () => {
    if (!canAssign) return;
    setMembersLoading(true);
    setMembersError(null);
    try {
      const res = await api.get('/leads/team-members');
      setMembers(Array.isArray(res.data?.members) ? res.data.members : []);
    } catch (err) {
      setMembers([]);
      setMembersError(apiDetail(err, t('Could not load teammates.')));
    } finally {
      setMembersLoading(false);
    }
  }, [canAssign, t]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setSelected([]);
  }, [page]);

  useLiveRefresh(() => load({ silent: true }));

  useEffect(() => {
    if (canAssign) loadMembers();
  }, [canAssign, loadMembers]);

  const onClaim = async (id) => {
    setBusyId(id);
    setNotice(null);
    try {
      await api.post(`/leads/${id}/claim`);
      setNoticeKind('success');
      setNotice(t('Lead claimed.'));
    } catch (err) {
      setNoticeKind('error');
      setNotice(apiDetail(err, t('Could not claim lead.')));
    } finally {
      setBusyId(null);
      announceLeadsChanged();
    }
  };

  const onAssign = async (id) => {
    const assignedToId = Number(assignees[id]);
    if (!assignedToId) {
      setNoticeKind('error');
      setNotice(t('Select a teammate first.'));
      return;
    }
    setBusyId(id);
    setNotice(null);
    try {
      await api.put(`/leads/${id}`, { assigned_to_id: assignedToId, only_if_unassigned: true });
      setNoticeKind('success');
      setNotice(t('Lead assigned.'));
      setAssignees((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    } catch (err) {
      setNoticeKind('error');
      setNotice(apiDetail(err, t('Could not assign lead.')));
    } finally {
      setBusyId(null);
      announceLeadsChanged();
    }
  };

  return (
    <div className="min-h-[calc(100vh-56px)] bg-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('Unassigned Pool')}</h1>
          <p className="page-subtitle">{t('Leads with no owner')}</p>
        </div>
        <dl className="rounded-lg border border-border bg-surface px-5 py-2 min-w-[96px]">
          <dd className="text-[22px] leading-tight font-semibold text-primary tabular-nums">{loading ? '—' : total}</dd>
          <dt className="text-[13px] text-muted">{t('Total')}</dt>
        </dl>
      </div>

      <div className={`page-body space-y-4 ${selected.length ? 'pb-24' : ''}`}>
        {notice && (
          <p role="status" className={`text-[14px] ${noticeKind === 'error' ? 'text-error' : 'text-success'}`}>
            {notice}
          </p>
        )}

        {canAssign && membersError && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-[14px] text-error">{membersError}</p>
            <button type="button" onClick={() => loadMembers()} className="btn btn-secondary" disabled={membersLoading}>
              {membersLoading ? <Loader2 size={14} className="animate-spin" /> : t('Retry')}
            </button>
          </div>
        )}

        {loading && (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-accent" aria-label={t('Loading')} />
          </div>
        )}

        {!loading && error && (
          <div className="flex flex-col items-center gap-3 py-12">
            <p className="text-[14px] text-error">{error}</p>
            <button type="button" onClick={() => load()} className="btn btn-secondary">
              {t('Retry')}
            </button>
          </div>
        )}

        {!loading && !error && items.length === 0 && (
          <p className="py-16 text-center text-muted text-[14px]">{t('Pool is clear. New leads without an owner will show up here.')}</p>
        )}

        {canAssign && (
          <BulkAssignBar
            selectedIds={selected}
            onClear={() => setSelected([])}
            onDone={() => { setSelected([]); load({ silent: true }); }}
          />
        )}

        {!loading && !error && items.length > 0 && (
          <div className="panel">
            <div className={`hidden lg:flex items-center gap-4 ${canAssign ? 'pl-3' : 'pl-5'} pr-5 h-10 bg-surface-elevated border-b border-border text-[13px] text-muted`}>
              {canAssign && (
                <SelectBox
                  checked={items.every((lead) => selected.includes(lead.id))}
                  indeterminate={selected.length > 0 && !items.every((lead) => selected.includes(lead.id))}
                  onChange={(on) => setSelected(on ? items.map((lead) => lead.id) : [])}
                  label={t('Select all on this page')}
                />
              )}
              <div className="w-[24%]">{t('Name')}</div>
              <div className="w-[16%]">{t('Phone')}</div>
              <div className="w-[16%]">{t('Source')}</div>
              <div className="w-[14%]">{t('Created')}</div>
              <div className="flex-1">{t('Actions')}</div>
            </div>
            <ul className="divide-y divide-border-subtle">
              {items.map((lead) => {
                const team = teamLabel(lead);
                return (
                  <li key={lead.id} className={`flex flex-col lg:flex-row lg:items-center gap-2 lg:gap-4 ${canAssign ? 'pl-3' : 'pl-5'} pr-5 py-2.5 min-h-[56px] ${selected.includes(lead.id) ? 'bg-surface-elevated' : ''}`}>
                    {canAssign && (
                      <SelectBox
                        checked={selected.includes(lead.id)}
                        onChange={(on) => setSelected((prev) => (on ? [...prev, lead.id] : prev.filter((x) => x !== lead.id)))}
                        label={`${t('Select')} ${lead.name}`}
                      />
                    )}
                    <div className="w-full lg:w-[24%] min-w-0">
                      <Link href={`${leadsHome}/${lead.id}`} className="text-[14px] font-medium text-primary hover:text-accent truncate block">
                        {lead.name}
                      </Link>
                      {team && <p className="text-[13px] text-muted truncate">{team}</p>}
                    </div>
                    <div className="w-full lg:w-[16%] text-[14px] text-secondary tabular-nums">{lead.phone || '—'}</div>
                    <div className="w-full lg:w-[16%] text-[14px] text-secondary">{lead.source || '—'}</div>
                    <div className="w-full lg:w-[14%] text-[14px] text-muted tabular-nums">{lead.created_at || '—'}</div>
                    <div className="flex-1 flex items-center gap-2">
                      {canClaim && (
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={busyId === lead.id}
                          onClick={() => onClaim(lead.id)}
                        >
                          {busyId === lead.id ? <Loader2 size={14} className="animate-spin" /> : t('Claim')}
                        </button>
                      )}
                      {canAssign && !membersError && (
                        <>
                          <select
                            aria-label={t('Assign')}
                            value={assignees[lead.id] || ''}
                            onChange={(e) => setAssignees((prev) => ({ ...prev, [lead.id]: e.target.value }))}
                            className="h-9 text-[14px] border border-border-strong rounded-md px-2 bg-surface text-primary max-w-[180px]"
                            disabled={membersLoading}
                          >
                            <option value="">{membersLoading ? t('Loading') : t('Select')}</option>
                            {members.map((member) => (
                              <option key={member.id} value={member.id}>
                                {member.full_name || member.email}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className="btn btn-primary"
                            disabled={busyId === lead.id || membersLoading || !assignees[lead.id]}
                            onClick={() => onAssign(lead.id)}
                          >
                            {busyId === lead.id ? <Loader2 size={14} className="animate-spin" /> : t('Assign')}
                          </button>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {!loading && !error && total > PAGE_SIZE && (
          <div className="flex items-center justify-between">
            <span className="text-[13px] text-muted tabular-nums">
              {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, total)} / {total}
            </span>
            <div className="flex items-center gap-2">
              <button type="button" className="btn btn-secondary disabled:opacity-50" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                {t('Previous')}
              </button>
              <button type="button" className="btn btn-secondary disabled:opacity-50" disabled={(page + 1) * PAGE_SIZE >= total} onClick={() => setPage((p) => p + 1)}>
                {t('Next')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
