'use client';

import { useState, useEffect } from 'react';
import { useRouter, useParams, usePathname } from 'next/navigation';
import { ArrowLeft, ArrowRight, Loader2 } from 'lucide-react';
import api from '../../services/api';
import { useNotification } from '../../contexts/NotificationContext';
import { useAuth } from '../../contexts/AuthContext';
import MeetingCallPanel from '../activity/MeetingCallPanel';
import LeadEmailPanel from '../leads/LeadEmailPanel';
import ActivityFeed from '../activity/ActivityFeed';
import DocumentsList from '../documents/DocumentsList';
import MoveFileDialog from './MoveFileDialog';
import { nextStepFor } from './fileSteps';
import Link from 'next/link';
import { useT } from '../../contexts/LocaleContext';
import { inr } from '../dashboard/format';
import { leadsHomePath } from '../../lib/leadsPaths';

export default function DealDetailPage() {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const { id } = useParams();
  const { showToast } = useNotification();
  const { user } = useAuth();
  const canApprove = ['admin', 'md'].includes(String(user?.role || '').toLowerCase());

  const [deal, setDeal] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notFound, setNotFound] = useState(false);
  const [saving, setSaving] = useState(false);

  const [amount, setAmount] = useState('');
  const [expectedClose, setExpectedClose] = useState('');
  const [busy, setBusy] = useState(false);
  const [activityTick, setActivityTick] = useState(0);
  const [stages, setStages] = useState([]);
  const [moveTo, setMoveTo] = useState(null);
  const [contactEmail, setContactEmail] = useState('');

  useEffect(() => {
    fetchDeal();
  }, [id]);

  useEffect(() => {
    if (!deal) return undefined;
    let live = true;
    const findAddress = async () => {
      for (const [path, ref] of [['/leads', deal.lead_id], ['/clients', deal.client_id]]) {
        if (!ref) continue;
        try {
          const res = await api.get(`${path}/${ref}`);
          const address = String(res.data?.email || '').trim();
          if (address) {
            if (live) setContactEmail(address);
            return;
          }
        } catch {
          // Not allowed to open it: the rep types the address instead.
        }
      }
      if (live) setContactEmail('');
    };
    findAddress();
    return () => { live = false; };
  }, [deal?.lead_id, deal?.client_id]);

  const fetchDeal = async () => {
    setLoading(true);
    setError(null);
    setNotFound(false);
    try {
      const res = await api.get(`/deals/${id}`);
      const data = res.data;
      setDeal(data);
      setAmount(data.amount ?? '');
      setExpectedClose(data.expected_close ? String(data.expected_close).slice(0, 10) : '');
      const st = await api.get('/deals/stages', { params: { pipeline_id: data.pipeline_id } });
      setStages(st.data?.items ?? []);
      setActivityTick((n) => n + 1);
    } catch (err) {
      console.error('Failed to fetch deal', err);
      if (err.response?.status === 404) {
        setNotFound(true);
      } else {
        setError('Unable to load this deal. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload = {};
      if (amount !== '') payload.amount = Number(amount);
      payload.expected_close = expectedClose || null;
      await api.patch(`/deals/${id}`, payload);
      showToast(t('File updated'), 'success');
      await fetchDeal();
    } catch (err) {
      console.error('Failed to update deal', err);
      showToast(err.response?.data?.detail || t('Could not update the file'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const decide = async (result) => {
    if (result === 'rejected' && !window.confirm(t('Mark as rejected? The file closes as Lost.'))) return;
    setBusy(true);
    try {
      await api.post(`/deals/${id}/decision`, { result });
      showToast(result === 'approved' ? t('Approved. Moved to the next stage.') : t('Rejected. The file is closed as Lost.'), 'success');
      await fetchDeal();
    } catch (err) {
      const detail = err.response?.data?.detail;
      showToast(typeof detail === 'string' ? detail : t('Could not save the result'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const approveDeal = async () => {
    setBusy(true);
    try {
      await api.post(`/deals/${id}/approve`);
      showToast('Deal approved', 'success');
      await fetchDeal();
    } catch (err) {
      showToast(err.response?.data?.detail || 'Could not approve deal', 'error');
    } finally {
      setBusy(false);
    }
  };

  const backHref = pathname.replace(/\/[^/]+$/, '');

  if (loading) {
    return (
      <div className="min-h-full bg-page px-6 py-10" role="status">
        <div className="panel max-w-xl animate-pulse px-5 py-8 text-[14px] text-muted">{t('Loading file')}</div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="min-h-full bg-page px-6 py-10">
        <div className="panel max-w-xl px-6 py-8">
          <h2 className="text-[17px] font-semibold text-primary">{t('File not found')}</h2>
          <p className="mt-1 text-[14px] text-muted">{t('This file does not exist, or you cannot see it.')}</p>
          <button onClick={() => router.push(backHref)} className="btn btn-primary mt-5">{t('Back to loan files')}</button>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-full bg-page px-6 py-10">
        <div className="panel max-w-xl px-6 py-8">
          <h2 className="text-[17px] font-semibold text-primary">{t('File could not be loaded')}</h2>
          <p className="mt-1 text-[14px] text-muted">{error}</p>
          <button onClick={fetchDeal} className="btn btn-secondary mt-5">{t('Try again')}</button>
        </div>
      </div>
    );
  }

  const stageName = deal.stage_name || deal.stage?.name || `Stage ${deal.stage_id ?? ''}`;
  const dateOf = (v) => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
  const step = nextStepFor(stages, deal.stage_id);
  const fieldLabel = 'mb-1 block text-[13px] text-muted';

  return (
    <div className="min-h-full bg-page pb-12">
      <header className="border-b border-border bg-surface">
        <div className="max-w-[90rem] px-6 pb-5 pt-4">
          <button
            type="button"
            onClick={() => router.push(backHref)}
            className="-ml-1 mb-3 inline-flex items-center gap-1.5 rounded px-1 text-[13px] text-muted hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
          >
            <ArrowLeft size={14} aria-hidden="true" /> {t('Back to loan files')}
          </button>
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h1 className="text-[30px] font-semibold leading-[1.1] text-primary" style={{ letterSpacing: '-0.015em' }}>{deal.title}</h1>
                {deal.stage_type === 'won' && <span className="badge badge-success">{t('Closed')} · {t('Won')}</span>}
                {deal.stage_type === 'lost' && <span className="badge badge-neutral">{t('Closed')} · {t('Lost')}</span>}
                {deal.stage_type !== 'won' && deal.stage_type !== 'lost' && <span className="badge badge-info">{stageName}</span>}
                {deal.is_stuck && <span className="badge badge-warning" title={t('No activity for 7 days')}>{t('Stuck')}</span>}
                {deal.approval_status === 'pending' && <span className="badge badge-warning">{t('Waiting for approval')}</span>}
                {deal.approval_status === 'rejected' && <span className="badge badge-error">{t('Approval refused')}</span>}
              </div>
              <p className="mt-2 text-[14px] text-secondary">
                <span className="font-semibold text-primary tabular-nums">{inr(deal.amount)}</span>
                <span className="text-muted">{'  '}{t('loan amount')}</span>
              </p>
              {deal.lost_reason && (
                <p className="mt-1 text-[14px] text-secondary">{t('Lost because')}: {deal.lost_reason}</p>
              )}
              {deal.lead_id && (
                <Link href={`${leadsHomePath(pathname)}/${deal.lead_id}`} className="mt-1 inline-block text-[14px] text-accent hover:underline">
                  {t('Open the lead')}
                </Link>
              )}
            </div>
            {step?.kind === 'next' && (
              <button type="button" onClick={() => setMoveTo(step.stage)} className="btn btn-primary">
                {t('Next')}: {step.stage.name} <ArrowRight size={14} aria-hidden="true" />
              </button>
            )}
            {step?.kind === 'close' && (
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setMoveTo(step.won)} className="btn btn-primary">{t('Won')}</button>
                <button type="button" onClick={() => setMoveTo(step.lost)} className="btn btn-secondary text-error">{t('Lost')}</button>
              </div>
            )}
            {step?.kind === 'decision' && (
              <div className="flex items-center gap-2">
                <span className="text-[14px] text-secondary">{stageName}:</span>
                <button type="button" onClick={() => decide('approved')} disabled={busy} className="btn btn-primary disabled:opacity-50">
                  {t('Approved')}
                </button>
                <button type="button" onClick={() => decide('rejected')} disabled={busy} className="btn btn-secondary text-error disabled:opacity-50">
                  {t('Rejected')}
                </button>
              </div>
            )}
            {deal.approval_status === 'pending' && canApprove && (
              <button type="button" onClick={approveDeal} disabled={busy} className="btn btn-primary disabled:opacity-50">
                {t('Approve deal amount')}
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="grid max-w-[90rem] grid-cols-1 items-start gap-6 px-6 py-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-6">
          <LeadEmailPanel dealId={id} contactEmail={contactEmail} hideHistory onChanged={fetchDeal} />
          <MeetingCallPanel parentType="deal" parentId={id} hideHistory onChanged={fetchDeal} />
        </div>

        <div className="min-w-0 space-y-6">
          <section className="panel">
            <div className="panel-head">
              <h2 className="text-[16px] font-semibold text-primary">{t('File details')}</h2>
            </div>
            <dl className="px-5 py-1 text-[14px]">
              {[
                [t('Created'), dateOf(deal.created_at)],
                [t('Closed on'), dateOf(deal.closed_at)],
                [t('Loan amount'), deal.amount != null ? inr(deal.amount) : '—'],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-3 border-b border-border-subtle py-2.5 last:border-b-0">
                  <dt className="text-muted">{label}</dt>
                  <dd className="text-primary tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2 className="text-[16px] font-semibold text-primary">{t('Update file')}</h2>
            </div>
            <div className="space-y-4 px-5 py-4">
              <label className="block">
                <span className={fieldLabel}>{t('Loan amount (₹)')}</span>
                <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} className="input tabular-nums" />
              </label>
              <label className="block">
                <span className={fieldLabel}>{t('Expected close date')}</span>
                <input type="date" value={expectedClose} onChange={(e) => setExpectedClose(e.target.value)} className="input" />
              </label>
              <button onClick={handleSave} disabled={saving} className="btn btn-primary w-full disabled:opacity-50">
                {saving && <Loader2 size={14} className="animate-spin" />}
                {t('Save changes')}
              </button>
            </div>
          </section>

          {deal.lead_id && <DocumentsList entityType="lead" entityId={deal.lead_id} hideWhenDenied />}

          <ActivityFeed entityType="deal" entityId={id} reloadKey={activityTick} />
        </div>
      </div>
      {moveTo && (
        <MoveFileDialog
          deal={deal}
          stage={moveTo}
          onClose={() => setMoveTo(null)}
          onMoved={() => { setMoveTo(null); showToast(t('File moved'), 'success'); fetchDeal(); }}
        />
      )}
    </div>
  );
}
