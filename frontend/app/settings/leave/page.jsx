'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import api from '../../../services/api';
import { useAuth } from '../../../contexts/AuthContext';
import { useT } from '../../../contexts/LocaleContext';
import { SettingsSection, Field, FormError } from '../../../components/settings/SettingsParts';

const LEAVE_TYPES = ['Annual', 'Sick', 'Compassionate', 'Unpaid'];
const TYPE_LABEL = { Annual: 'Annual leave', Sick: 'Sick leave', Compassionate: 'Compassionate leave', Unpaid: 'Unpaid leave' };
const STATUS_BADGE = { Approved: 'badge-success', Rejected: 'badge-error', Pending: 'badge-warning' };
const APPROVERS = ['manager', 'admin', 'md'];
const REQUESTERS = ['sales', 'manager', 'purchase'];
const EMPTY_FORM = { type: 'Annual', start: '', end: '', reason: '' };

function fmtDay(value) {
  if (!value) return '–';
  const d = new Date(String(value).length === 10 ? `${value}T00:00:00` : value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function DateRange({ from, to }) {
  return <span className="tabular-nums">{fmtDay(from)} – {fmtDay(to)}</span>;
}

const TH = 'px-5 py-2.5 text-left text-[13px] font-medium text-muted';
const TD = 'px-5 py-3 align-middle';

function RequestForm({ onSubmit, saving }) {
  const t = useT();
  const [form, setForm] = useState(EMPTY_FORM);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    if (await onSubmit(form)) setForm(EMPTY_FORM);
  };

  return (
    <form onSubmit={submit}>
      <SettingsSection
        title={t('Ask for leave')}
        help={t('Your manager or an admin approves it. You will get a notification either way.')}
        footer={(
          <button type="submit" disabled={saving} className="btn btn-primary">
            {saving ? t('Sending…') : t('Send request')}
          </button>
        )}
      >
        <Field label={t('Type')}>
          <select className="input w-full sm:max-w-xs" value={form.type} onChange={set('type')} required>
            {LEAVE_TYPES.map((type) => <option key={type} value={type}>{t(TYPE_LABEL[type])}</option>)}
          </select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('From')}>
            <input type="date" className="input w-full" value={form.start} onChange={set('start')} required />
          </Field>
          <Field label={t('To')}>
            <input type="date" className="input w-full" value={form.end} min={form.start || undefined} onChange={set('end')} required />
          </Field>
        </div>
        <Field label={t('Reason (optional)')}>
          <textarea rows={3} className="input w-full resize-none py-2" value={form.reason} onChange={set('reason')}
            placeholder={t('For example, family wedding')} />
        </Field>
      </SettingsSection>
    </form>
  );
}

function ApprovalTable({ requests, onAction, busyId }) {
  const t = useT();
  return (
    <section className="panel overflow-hidden">
      <h2 className="flex items-center gap-2 px-5 py-4 text-[15px] font-semibold text-primary">
        {t('Waiting for you')}
        <span className="badge badge-warning tabular-nums">{requests.length}</span>
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full whitespace-nowrap text-sm">
          <thead className="border-y border-border-subtle bg-surface-elevated">
            <tr>
              <th className={TH}>{t('Person')}</th>
              <th className={TH}>{t('Reason')}</th>
              <th className={TH}>{t('Dates')}</th>
              <th className={`${TH} text-right`}><span className="sr-only">{t('Actions')}</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle">
            {requests.map((req) => (
              <tr key={req.id}>
                <td className={`${TD} font-medium text-primary`}>{req.user_name}</td>
                <td className={`${TD} text-secondary`}>{req.reason}</td>
                <td className={`${TD} text-secondary`}><DateRange from={req.from_date} to={req.to_date} /></td>
                <td className={`${TD} text-right`}>
                  <div className="inline-flex gap-2">
                    <button type="button" disabled={busyId === req.id} onClick={() => onAction(req.id, 'Approved')} className="btn btn-primary">
                      {t('Approve')}
                    </button>
                    <button type="button" disabled={busyId === req.id} onClick={() => onAction(req.id, 'Rejected')} className="btn btn-secondary">
                      {t('Reject')}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function HistoryTable({ requests, showPerson }) {
  const t = useT();
  return (
    <section className="panel overflow-hidden">
      <h2 className="px-5 py-4 text-[15px] font-semibold text-primary">{t('History')}</h2>
      {requests.length === 0 ? (
        <p className="border-t border-border-subtle px-5 py-8 text-center text-[13px] text-muted">{t('No leave requests yet.')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full whitespace-nowrap text-sm">
            <thead className="border-y border-border-subtle bg-surface-elevated">
              <tr>
                {showPerson && <th className={TH}>{t('Person')}</th>}
                <th className={TH}>{t('Reason')}</th>
                <th className={TH}>{t('Dates')}</th>
                <th className={TH}>{t('Status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {requests.map((req) => (
                <tr key={req.id}>
                  {showPerson && <td className={`${TD} font-medium text-primary`}>{req.user_name || '–'}</td>}
                  <td className={`${TD} text-primary`}>{req.reason || req.type}</td>
                  <td className={`${TD} text-secondary`}><DateRange from={req.from_date} to={req.to_date} /></td>
                  <td className={TD}>
                    <span className={`badge ${STATUS_BADGE[req.status] || 'badge-neutral'}`}>{t(req.status || 'Pending')}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function LeaveRequestsPage() {
  const { user } = useAuth();
  const t = useT();
  const [history, setHistory] = useState([]);
  const [pending, setPending] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  const role = user?.role;
  const canApprove = APPROVERS.includes(role);

  const load = useCallback(async () => {
    if (!user) return;
    setError('');
    try {
      const res = await api.get('/leaves');
      const raw = res.data?.items ?? res.data;
      const all = Array.isArray(raw) ? raw : [];
      if (canApprove) {
        setPending(all.filter((l) => l.status === 'Pending' && l.user_id !== user.id));
        setHistory(role === 'manager'
          ? all.filter((l) => l.user_id === user.id)
          : all.filter((l) => l.status !== 'Pending' || l.user_id === user.id));
      } else {
        setHistory(all);
      }
    } catch {
      setError('Could not load leave requests. Try again.');
    } finally {
      setLoading(false);
    }
  }, [user, canApprove, role]);

  useEffect(() => { load(); }, [load]);

  const createRequest = async (form) => {
    setSaving(true);
    setError('');
    try {
      await api.post('/leaves', {
        from_date: new Date(form.start).toISOString(),
        to_date: new Date(form.end).toISOString(),
        reason: form.reason ? `${form.type}: ${form.reason}` : form.type,
      });
      await load();
      return true;
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'Could not send the request. Try again.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const decide = async (leaveId, status) => {
    setBusyId(leaveId);
    setError('');
    try {
      await api.post(`/leaves/${leaveId}/approve`, { status });
      await load();
    } catch {
      setError('Could not update the request. Try again.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="min-h-full bg-page">
      <header className="page-header">
        <div>
          <p className="mb-1 text-[13px] text-muted">
            <Link href="/settings" className="hover:text-primary">{t('Settings')}</Link>
          </p>
          <h1 className="page-title">{t('Leave')}</h1>
          <p className="page-subtitle">
            {canApprove ? t('Approve your team’s leave and see past requests') : t('Ask for time off and track your requests')}
          </p>
        </div>
      </header>

      <div className="page-body max-w-5xl space-y-6">
        {error && (
          <div className="flex items-center justify-between gap-4">
            <FormError>{t(error)}</FormError>
            <button type="button" onClick={load} className="btn btn-secondary">{t('Try again')}</button>
          </div>
        )}

        {loading ? (
          <p className="text-[13px] text-muted" aria-busy="true">{t('Loading…')}</p>
        ) : (
          <>
            {REQUESTERS.includes(role) && <RequestForm onSubmit={createRequest} saving={saving} />}
            {canApprove && pending.length > 0 && <ApprovalTable requests={pending} onAction={decide} busyId={busyId} />}
            <HistoryTable requests={history} showPerson={canApprove && role !== 'manager'} />
          </>
        )}
      </div>
    </div>
  );
}
