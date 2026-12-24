'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useParams, usePathname } from 'next/navigation';
import { ArrowLeft, ArrowRight, Building2, Loader2, Phone, User } from 'lucide-react';
import api from '../../services/api';
import { useNotification } from '../../contexts/NotificationContext';
import { useAuth } from '../../contexts/AuthContext';
import { useT } from '../../contexts/LocaleContext';
import Menu from '../ui/Menu';
import MeetingPanel from '../activity/MeetingPanel';
import CallLogPanel from '../activity/CallLogPanel';
import ActivityFeed from '../activity/ActivityFeed';
import DocumentsList from '../documents/DocumentsList';
import CallButton from '../telephony/CallButton';
import LeadEmailPanel from '../leads/LeadEmailPanel';
import LeadDetailsPanel from '../leads/LeadDetailsPanel';
import LeadNotesPanel from '../leads/LeadNotesPanel';
import LeadTasksPanel from '../leads/LeadTasksPanel';
import LeadEditModal from '../leads/LeadEditModal';
import ReassignModal from '../leads/ReassignModal';
import { leadAccess } from '../leads/leadAccess';
import MoveFileDialog from './MoveFileDialog';
import { nextStepFor } from './fileSteps';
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
  const [stages, setStages] = useState([]);
  const [lead, setLead] = useState(null);
  const [fieldDefs, setFieldDefs] = useState([]);
  const [clientEmail, setClientEmail] = useState('');
  const [activityTick, setActivityTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [moveTo, setMoveTo] = useState(null);
  const [pickStage, setPickStage] = useState(false);
  const [editingLead, setEditingLead] = useState(false);
  const [reassigning, setReassigning] = useState(false);
  const [editingAmount, setEditingAmount] = useState(false);
  const [amount, setAmount] = useState('');
  const [savingAmount, setSavingAmount] = useState(false);

  const fetchLead = useCallback(async (leadId) => {
    if (!leadId) {
      setLead(null);
      return;
    }
    try {
      const res = await api.get(`/leads/${leadId}`);
      setLead(res.data);
    } catch {
      // The deal is visible but its lead isn't (or it was deleted): the deal page still works without it.
      setLead(null);
    }
  }, []);

  const fetchDeal = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setError(null);
      setNotFound(false);
    }
    try {
      const res = await api.get(`/deals/${id}`);
      const data = res.data;
      setDeal(data);
      setAmount(data.amount ?? '');
      const [st] = await Promise.all([
        api.get('/deals/stages', { params: { pipeline_id: data.pipeline_id } }),
        fetchLead(data.lead_id),
      ]);
      setStages(st.data?.items ?? []);
      setActivityTick((n) => n + 1);
    } catch (err) {
      if (err.response?.status === 404) setNotFound(true);
      else if (!silent) setError(true);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [id, fetchLead]);

  useEffect(() => {
    fetchDeal();
  }, [fetchDeal]);

  useEffect(() => {
    api.get('/custom-fields', { params: { entity_type: 'lead' } })
      .then((res) => setFieldDefs(res.data.items || []))
      .catch(() => setFieldDefs([]));
  }, []);

  useEffect(() => {
    if (!deal?.client_id || deal?.lead_id) {
      setClientEmail('');
      return undefined;
    }
    let live = true;
    api.get(`/clients/${deal.client_id}`)
      .then((res) => { if (live) setClientEmail(String(res.data?.email || '').trim()); })
      .catch(() => { if (live) setClientEmail(''); });
    return () => { live = false; };
  }, [deal?.client_id, deal?.lead_id]);

  const refresh = useCallback(() => fetchDeal({ silent: true }), [fetchDeal]);

  const saveAmount = async (e) => {
    e.preventDefault();
    setSavingAmount(true);
    try {
      await api.patch(`/deals/${id}`, { amount: amount === '' ? 0 : Number(amount) });
      showToast(t('Deal updated'), 'success');
      setEditingAmount(false);
      await refresh();
    } catch (err) {
      const detail = err.response?.data?.detail;
      showToast(typeof detail === 'string' ? detail : t('Could not update the deal'), 'error');
    } finally {
      setSavingAmount(false);
    }
  };

  const decide = async (result) => {
    if (result === 'rejected' && !window.confirm(t('Mark as rejected? The deal closes as Lost.'))) return;
    setBusy(true);
    try {
      await api.post(`/deals/${id}/decision`, { result });
      showToast(result === 'approved' ? t('Approved. Moved to the next stage.') : t('Rejected. The deal is closed as Lost.'), 'success');
      await refresh();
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
      showToast(t('Deal approved'), 'success');
      await refresh();
    } catch (err) {
      const detail = err.response?.data?.detail;
      showToast(typeof detail === 'string' ? detail : t('Could not approve deal'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const reassign = async (newOwnerId) => {
    try {
      await api.put(`/leads/${deal.lead_id}`, { assigned_to_id: newOwnerId });
      setReassigning(false);
      showToast(t('Lead and deal moved'), 'success');
      await refresh();
    } catch (err) {
      const detail = err.response?.data?.detail;
      showToast(typeof detail === 'string' ? detail : t('Could not reassign'), 'error');
    }
  };

  const backHref = pathname.replace(/\/[^/]+$/, '');

  if (loading) {
    return (
      <div className="min-h-full bg-page px-6 py-10" role="status">
        <div className="panel max-w-xl animate-pulse px-5 py-8 text-[14px] text-muted">{t('Loading deal')}</div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="min-h-full bg-page px-6 py-10">
        <div className="panel max-w-xl px-6 py-8">
          <h2 className="text-[17px] font-semibold text-primary">{t('Deal not found')}</h2>
          <p className="mt-1 text-[14px] text-muted">{t('This deal does not exist, or you cannot see it.')}</p>
          <button type="button" onClick={() => router.push(backHref)} className="btn btn-primary mt-5">{t('Back to deals')}</button>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-full bg-page px-6 py-10">
        <div className="panel max-w-xl px-6 py-8">
          <h2 className="text-[17px] font-semibold text-primary">{t('Deal could not be loaded')}</h2>
          <p className="mt-1 text-[14px] text-muted">{t('Unable to load this deal. Please try again.')}</p>
          <button type="button" onClick={() => fetchDeal()} className="btn btn-secondary mt-5">{t('Try again')}</button>
        </div>
      </div>
    );
  }

  const stageName = deal.stage_name || deal.stage?.name || '';
  const isOpen = deal.stage_type !== 'won' && deal.stage_type !== 'lost';
  const dateOf = (v) => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : null);
  const step = isOpen ? nextStepFor(stages, deal.stage_id) : null;
  const access = lead ? leadAccess(lead, pathname, user) : null;
  const leadWork = Boolean(access?.canWork);
  const lostStage = stages.find((s) => s.stage_type === 'lost' && s.is_active !== false) || stages.find((s) => s.stage_type === 'lost');
  const otherStages = stages
    .filter((s) => s.stage_type === 'open' && s.is_active !== false && s.id !== deal.stage_id)
    .sort((a, b) => a.position - b.position);
  const leadHref = deal.lead_id ? `${leadsHomePath(pathname)}/${deal.lead_id}?view=lead` : null;
  const contactEmail = lead?.email ? String(lead.email).trim() : clientEmail;

  const moreItems = [
    ...(isOpen && otherStages.length > 0 ? [{ label: t('Move to stage'), onClick: () => setPickStage(true) }] : []),
    ...(isOpen && lostStage ? [{ label: t('Close as Lost'), onClick: () => setMoveTo(lostStage), danger: true }] : []),
    ...(isOpen && access?.canReassign ? [{ label: t('Reassign'), onClick: () => setReassigning(true) }] : []),
  ];

  return (
    <div className="min-h-full bg-page pb-12">
      <header className="border-b border-border bg-surface">
        <div className="max-w-[90rem] px-6 pb-5 pt-4">
          <button
            type="button"
            onClick={() => router.push(backHref)}
            className="-ml-1 mb-3 inline-flex items-center gap-1.5 rounded px-1 text-[13px] text-muted hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
          >
            <ArrowLeft size={14} aria-hidden="true" /> {t('Back to deals')}
          </button>
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h1 className="text-[30px] font-semibold leading-[1.1] text-primary" style={{ letterSpacing: '-0.015em' }}>{deal.title}</h1>
                {deal.stage_type === 'won' && <span className="badge badge-success">{t('Closed')} · {t('Won')}</span>}
                {deal.stage_type === 'lost' && <span className="badge badge-neutral">{t('Closed')} · {t('Lost')}</span>}
                {isOpen && <span className="badge badge-info">{stageName}</span>}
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
              {lead && (
                <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[14px] text-secondary">
                  {lead.company && (
                    <span className="inline-flex items-center gap-1.5"><Building2 size={14} className="text-muted" aria-hidden="true" /> {lead.company}</span>
                  )}
                  {lead.phone && (
                    <span className="inline-flex items-center gap-1.5 tabular-nums"><Phone size={14} className="text-muted" aria-hidden="true" /> {lead.phone}</span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <User size={14} className="text-muted" aria-hidden="true" />
                    {lead.assigned_to_id ? lead.assignee : <span className="badge badge-warning">{t('Open to anyone')}</span>}
                  </span>
                </div>
              )}
              {leadHref && (
                <Link href={leadHref} className="mt-2 inline-block text-[14px] text-accent hover:underline">
                  {t('Lead page')}
                </Link>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {step?.kind === 'next' && (
                <button type="button" onClick={() => setMoveTo(step.stage)} className="btn btn-primary">
                  {t('Next')}: {step.stage.name} <ArrowRight size={14} aria-hidden="true" />
                </button>
              )}
              {step?.kind === 'close' && (
                <>
                  <button type="button" onClick={() => setMoveTo(step.won)} className="btn btn-primary">{t('Won')}</button>
                  <button type="button" onClick={() => setMoveTo(step.lost)} className="btn btn-secondary text-error">{t('Lost')}</button>
                </>
              )}
              {step?.kind === 'decision' && (
                <>
                  <span className="text-[14px] text-secondary">{stageName}:</span>
                  <button type="button" onClick={() => decide('approved')} disabled={busy} className="btn btn-primary disabled:opacity-50">
                    {t('Approved')}
                  </button>
                  <button type="button" onClick={() => decide('rejected')} disabled={busy} className="btn btn-secondary text-error disabled:opacity-50">
                    {t('Rejected')}
                  </button>
                </>
              )}
              {deal.approval_status === 'pending' && canApprove && (
                <button type="button" onClick={approveDeal} disabled={busy} className="btn btn-primary disabled:opacity-50">
                  {t('Approve deal amount')}
                </button>
              )}
              {lead && leadWork && (
                <CallButton leadId={lead.id} dealId={deal.id} phone={lead.phone} onPlaced={refresh} />
              )}
              {lead && leadWork && access.canEdit && (
                <button type="button" onClick={() => setEditingLead(true)} className="btn btn-secondary">{t('Edit')}</button>
              )}
              {moreItems.length > 0 && <Menu label={t('More')} items={moreItems} />}
            </div>
          </div>
        </div>
      </header>

      <div className="grid max-w-[90rem] grid-cols-1 items-start gap-6 px-6 py-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-6">
          {lead && <LeadNotesPanel lead={lead} canAdd={leadWork} onChanged={refresh} />}
          <ActivityFeed entityType="deal" entityId={id} reloadKey={activityTick} />
          <LeadEmailPanel dealId={id} contactEmail={contactEmail} hideHistory onChanged={refresh} />
          <MeetingPanel parentType="deal" parentId={id} onChanged={refresh} canWork={!lead || leadWork} />
          {(!lead || leadWork) && <CallLogPanel parentType="deal" parentId={id} onChanged={refresh} />}
        </div>
        <div className="min-w-0 space-y-6">
          {lead && <LeadDetailsPanel lead={lead} fieldDefs={fieldDefs} />}
          <section className="panel">
            <div className="panel-head">
              <h2 className="text-[16px] font-semibold text-primary">{t('Deal details')}</h2>
              {isOpen && !editingAmount && (
                <button type="button" onClick={() => setEditingAmount(true)} className="text-[14px] text-accent hover:underline">{t('Edit')}</button>
              )}
            </div>
            {editingAmount ? (
              <form onSubmit={saveAmount} className="space-y-3 px-5 py-4">
                <label className="block">
                  <span className="mb-1 block text-[13px] text-muted">{t('Loan amount (₹)')}</span>
                  <input type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} className="input tabular-nums" autoFocus />
                </label>
                <div className="flex gap-2">
                  <button type="submit" disabled={savingAmount} className="btn btn-primary disabled:opacity-50">
                    {savingAmount && <Loader2 size={14} className="animate-spin" />}
                    {t('Save changes')}
                  </button>
                  <button type="button" onClick={() => { setEditingAmount(false); setAmount(deal.amount ?? ''); }} className="btn btn-ghost">{t('Cancel')}</button>
                </div>
              </form>
            ) : (
              <dl className="px-5 py-1 text-[14px]">
                {[
                  [t('Opened'), dateOf(deal.created_at)],
                  [t('Closed on'), dateOf(deal.closed_at)],
                  [t('Loan amount'), deal.amount != null ? inr(deal.amount) : null],
                ].filter(([, value]) => value).map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-3 border-b border-border-subtle py-2.5 last:border-b-0">
                    <dt className="text-muted">{label}</dt>
                    <dd className="text-primary tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </section>
          {lead && <LeadTasksPanel lead={lead} canWork={leadWork} onChanged={refresh} />}
          {deal.lead_id && <DocumentsList entityType="lead" entityId={deal.lead_id} hideWhenDenied />}
        </div>
      </div>

      {moveTo && (
        <MoveFileDialog
          deal={deal}
          stage={moveTo}
          onClose={() => setMoveTo(null)}
          onMoved={() => { setMoveTo(null); showToast(t('Deal moved'), 'success'); refresh(); }}
        />
      )}
      {pickStage && (
        <MoveFileDialog
          deal={deal}
          choices={otherStages}
          onClose={() => setPickStage(false)}
          onMoved={() => { setPickStage(false); showToast(t('Deal moved'), 'success'); refresh(); }}
        />
      )}
      {lead && (
        <LeadEditModal
          isOpen={editingLead}
          onClose={() => setEditingLead(false)}
          onSaved={refresh}
          lead={lead}
          fieldDefs={fieldDefs}
        />
      )}
      {lead && (
        <ReassignModal
          isOpen={reassigning}
          onClose={() => setReassigning(false)}
          onReassign={reassign}
          currentAssigneeId={lead.assigned_to_id}
        />
      )}
    </div>
  );
}
