'use client';

import { useState, useEffect } from 'react';
import { useRouter, useParams, usePathname } from 'next/navigation';
import { ArrowLeft, Loader2 } from 'lucide-react';
import api from '../../services/api';
import { useNotification } from '../../contexts/NotificationContext';
import { useAuth } from '../../contexts/AuthContext';
import MeetingCallPanel from '../activity/MeetingCallPanel';
import LeadEmailPanel from '../leads/LeadEmailPanel';
import ActivityFeed from '../activity/ActivityFeed';
import ShareLinkControls from '../portal/ShareLinkControls';
import ScoreBadge from '../ScoreBadge';
import PredictionBadge from '../PredictionBadge';
import QuotationWizard from '../quotes/QuotationWizard';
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
  const [probability, setProbability] = useState('');
  const [expectedClose, setExpectedClose] = useState('');
  const [quotes, setQuotes] = useState([]);
  const [quoteBusy, setQuoteBusy] = useState(false);
  const [quoteEditorOpen, setQuoteEditorOpen] = useState(false);
  const [activityTick, setActivityTick] = useState(0);
  const [nextTaskTitle, setNextTaskTitle] = useState('');
  const [nextTaskDue, setNextTaskDue] = useState('');
  const [nextTaskBusy, setNextTaskBusy] = useState(false);

  useEffect(() => {
    fetchDeal();
  }, [id]);

  const fetchDeal = async () => {
    setLoading(true);
    setError(null);
    setNotFound(false);
    try {
      const res = await api.get(`/deals/${id}`);
      const data = res.data;
      setDeal(data);
      setAmount(data.amount ?? '');
      setProbability(data.probability ?? '');
      setExpectedClose(data.expected_close ? String(data.expected_close).slice(0, 10) : '');
      const q = await api.get('/quotes', { params: { deal_id: id } });
      setQuotes(q.data.items || []);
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
      if (probability !== '') payload.probability = Number(probability);
      payload.expected_close = expectedClose || null;
      await api.patch(`/deals/${id}`, payload);
      showToast('Deal updated', 'success');
      await fetchDeal();
    } catch (err) {
      console.error('Failed to update deal', err);
      showToast(err.response?.data?.detail || 'Failed to update deal', 'error');
    } finally {
      setSaving(false);
    }
  };

  const refreshQuotes = async () => {
    const q = await api.get('/quotes', { params: { deal_id: id } });
    setQuotes(q.data.items || []);
  };

  const openQuoteEditor = () => {
    setQuoteEditorOpen(true);
  };

  const downloadQuotePdf = async (quote) => {
    setQuoteBusy(true);
    try {
      const res = await api.get(`/quotes/${quote.id}/pdf`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${quote.quote_number || 'quote'}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast(err.response?.data?.detail || 'Could not download PDF', 'error');
    } finally {
      setQuoteBusy(false);
    }
  };

  const convertQuoteToInvoice = async (quoteId, salesOrderId) => {
    setQuoteBusy(true);
    try {
      await api.post(`/sales-orders/${salesOrderId}/invoice`);
      showToast('Invoice created and sent to Purchase for approval', 'success');
      await refreshQuotes();
    } catch (err) {
      showToast(err.response?.data?.detail || 'Could not create invoice', 'error');
    } finally {
      setQuoteBusy(false);
    }
  };

  const quoteAction = async (quoteId, action) => {
    setQuoteBusy(true);
    try {
      const res = await api.post(`/quotes/${quoteId}/${action}`);
      if (action === 'accept' && res.data.sales_order_id) {
        showToast('Quote accepted, sales order created', 'success');
        await refreshQuotes();
        return;
      }
      showToast(action === 'reject' ? 'Quote rejected' : 'Updated', 'success');
      await refreshQuotes();
    } catch (err) {
      showToast(err.response?.data?.detail || 'Quote action failed', 'error');
    } finally {
      setQuoteBusy(false);
    }
  };

  const scheduleNextTask = async () => {
    const title = nextTaskTitle.trim();
    if (!title) {
      showToast('Task title is required', 'error');
      return;
    }
    if (!nextTaskDue) {
      showToast('Due date is required', 'error');
      return;
    }
    setNextTaskBusy(true);
    try {
      await api.post('/tasks', {
        title,
        due_date: nextTaskDue,
        deal_id: Number(id),
        assigned_to_id: deal?.assigned_to_id || user?.id || null,
      });
      showToast('Next step scheduled', 'success');
      setNextTaskTitle('');
      setNextTaskDue('');
      await fetchDeal();
    } catch (err) {
      showToast(err.response?.data?.detail || 'Could not schedule task', 'error');
    } finally {
      setNextTaskBusy(false);
    }
  };

  const decide = async (result) => {
    if (result === 'rejected' && !window.confirm(t('Mark as rejected? The file closes as Lost.'))) return;
    setQuoteBusy(true);
    try {
      await api.post(`/deals/${id}/decision`, { result });
      showToast(result === 'approved' ? t('Approved. Moved to the next stage.') : t('Rejected. The file is closed as Lost.'), 'success');
      await fetchDeal();
    } catch (err) {
      const detail = err.response?.data?.detail;
      showToast(typeof detail === 'string' ? detail : t('Could not save the result'), 'error');
    } finally {
      setQuoteBusy(false);
    }
  };

  const approveDeal = async () => {
    setQuoteBusy(true);
    try {
      await api.post(`/deals/${id}/approve`);
      showToast('Deal approved', 'success');
      await fetchDeal();
    } catch (err) {
      showToast(err.response?.data?.detail || 'Could not approve deal', 'error');
    } finally {
      setQuoteBusy(false);
    }
  };

  const approveQuote = async (quoteId) => {
    setQuoteBusy(true);
    try {
      await api.post(`/quotes/${quoteId}/approve`);
      showToast('Quote approved', 'success');
      await refreshQuotes();
    } catch (err) {
      showToast(err.response?.data?.detail || 'Could not approve quote', 'error');
    } finally {
      setQuoteBusy(false);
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
          <button onClick={() => router.push(backHref)} className="btn btn-primary mt-5">{t('Back to deals')}</button>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-full bg-page px-6 py-10">
        <div className="panel max-w-xl px-6 py-8">
          <h2 className="text-[17px] font-semibold text-primary">{t('Deal could not be loaded')}</h2>
          <p className="mt-1 text-[14px] text-muted">{error}</p>
          <button onClick={fetchDeal} className="btn btn-secondary mt-5">{t('Try again')}</button>
        </div>
      </div>
    );
  }

  const stageName = deal.stage_name || deal.stage?.name || `Stage ${deal.stage_id ?? ''}`;
  const dateOf = (v) => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
  const quoteBadge = (status) => (status === 'accepted' ? 'badge-success' : status === 'rejected' ? 'badge-error' : status === 'draft' ? 'badge-neutral' : 'badge-info');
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
            <ArrowLeft size={14} aria-hidden="true" /> {t('Back to deals')}
          </button>
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h1 className="text-[30px] font-semibold leading-[1.1] text-primary" style={{ letterSpacing: '-0.015em' }}>{deal.title}</h1>
                {deal.stage_type === 'won' && <span className="badge badge-success">{t('Closed')} · {t('Won')}</span>}
                {deal.stage_type === 'lost' && <span className="badge badge-neutral">{t('Closed')} · {t('Lost')}</span>}
                {deal.stage_type !== 'won' && deal.stage_type !== 'lost' && <span className="badge badge-info">{stageName}</span>}
                <ScoreBadge entity="deals" id={id} />
                <PredictionBadge id={id} />
                {deal.approval_status === 'pending' && <span className="badge badge-warning">{t('Waiting for approval')}</span>}
                {deal.approval_status === 'rejected' && <span className="badge badge-error">{t('Approval refused')}</span>}
              </div>
              <p className="mt-2 text-[14px] text-secondary">
                <span className="font-semibold text-primary tabular-nums">{inr(deal.amount)}</span>
                <span className="text-muted">{'  '}{t('deal value')}, </span>
                <span className="tabular-nums">{deal.effective_probability != null ? `${deal.effective_probability}%` : '—'}</span>
                <span className="text-muted"> {t('chance of closing')}</span>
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
            {deal.stage_decision && deal.stage_type === 'open' && (
              <div className="flex items-center gap-2">
                <span className="text-[14px] text-secondary">{stageName}:</span>
                <button type="button" onClick={() => decide('approved')} disabled={quoteBusy} className="btn btn-primary disabled:opacity-50">
                  {t('Approved')}
                </button>
                <button type="button" onClick={() => decide('rejected')} disabled={quoteBusy} className="btn btn-secondary text-error disabled:opacity-50">
                  {t('Rejected')}
                </button>
              </div>
            )}
            {deal.approval_status === 'pending' && canApprove && (
              <button type="button" onClick={approveDeal} disabled={quoteBusy} className="btn btn-primary disabled:opacity-50">
                {t('Approve deal amount')}
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="grid max-w-[90rem] grid-cols-1 items-start gap-6 px-6 py-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-6">
          {deal.missing_next_activity && (
            <section className="panel border-warning/40 bg-brass-subtle">
              <div className="space-y-3 px-5 py-4">
                <h2 className="text-[16px] font-semibold text-primary">{t('Plan the next step')}</h2>
                <p className="text-[14px] text-secondary">{t('This open deal has no upcoming task or meeting. Add one before moving stages.')}</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_180px_auto]">
                  <label className="block">
                    <span className={fieldLabel}>{t('Task title')}</span>
                    <input type="text" value={nextTaskTitle} onChange={(e) => setNextTaskTitle(e.target.value)} className="input" />
                  </label>
                  <label className="block">
                    <span className={fieldLabel}>{t('Due date')}</span>
                    <input type="date" value={nextTaskDue} onChange={(e) => setNextTaskDue(e.target.value)} className="input" />
                  </label>
                  <div className="flex items-end">
                    <button type="button" onClick={scheduleNextTask} disabled={nextTaskBusy} className="btn btn-primary w-full disabled:opacity-50">
                      {nextTaskBusy && <Loader2 size={14} className="animate-spin" />}
                      {t('Add next task')}
                    </button>
                  </div>
                </div>
              </div>
            </section>
          )}

          <section className="panel">
            <div className="panel-head">
              <h2 className="text-[16px] font-semibold text-primary">{t('Quotes')}</h2>
              <div className="flex items-center gap-2">
                <Link href={`/sales/quotes?deal_id=${id}`} className="text-[14px] text-accent hover:underline">{t('View all')}</Link>
                <button type="button" onClick={openQuoteEditor} disabled={quoteBusy || !deal.client_id} className="btn btn-primary h-8 disabled:opacity-50">
                  {t('New quotation')}
                </button>
              </div>
            </div>

            {!deal.client_id && (
              <p className="border-b border-border-subtle px-5 py-3 text-[14px] text-warning">{t('Attach a client on this deal before creating a quotation.')}</p>
            )}

            {quoteEditorOpen && deal.client_id && (
              <div className="border-b border-border-subtle bg-surface-elevated p-5">
                <QuotationWizard
                  initialClientId={deal.client_id}
                  initialDealId={id}
                  lockClient
                  lockDeal
                  onCancel={() => setQuoteEditorOpen(false)}
                  onCreated={async (quote) => {
                    showToast('Quotation created', 'success');
                    setQuoteEditorOpen(false);
                    await refreshQuotes();
                    try {
                      await downloadQuotePdf(quote);
                    } catch {
                      /* ignore */
                    }
                  }}
                />
              </div>
            )}

            {quotes.length === 0 ? (
              <p className="px-5 py-8 text-[14px] text-muted">{t('No quotes yet. Create a quotation for this deal.')}</p>
            ) : (
              <ul className="divide-y divide-border-subtle">
                {quotes.map((q) => (
                  <li key={q.id} className="px-5 py-4 text-[14px]">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <div className="flex items-center gap-2.5">
                        <span className="font-medium text-primary tabular-nums">{q.quote_number}</span>
                        <span className={`badge ${quoteBadge(q.status)}`}>{t(q.status)}</span>
                        {q.approval_status === 'pending' && <span className="badge badge-warning">{t('Discount waiting for approval')}</span>}
                      </div>
                      <span className="text-[18px] font-semibold text-primary tabular-nums">{inr(q.total)}</span>
                    </div>
                    {(q.plan_name || q.title) && <p className="mt-1 text-secondary">{q.plan_name || q.title}</p>}
                    <p className="mt-1 text-[13px] text-muted tabular-nums">
                      {t('Subtotal')} {inr(q.subtotal)}, {t('Tax')} {inr(q.tax ?? 0)}
                      {q.sales_order_id && !q.invoice_id ? `, ${t('Sales order')} #${q.sales_order_id}` : ''}
                      {q.invoice_id ? `, ${t('Invoice')} #${q.invoice_id}` : ''}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button type="button" disabled={quoteBusy} onClick={() => downloadQuotePdf(q)} className="btn btn-secondary h-8 disabled:opacity-50">{t('Download PDF')}</button>
                      <ShareLinkControls kind="quote" id={q.id} shareActive={q.share_active} onChange={fetchDeal} />
                      {q.status === 'accepted' && q.sales_order_id && !q.invoice_id && (
                        <button type="button" disabled={quoteBusy} onClick={() => convertQuoteToInvoice(q.id, q.sales_order_id)} className="btn btn-primary h-8 disabled:opacity-50">{t('Create invoice')}</button>
                      )}
                      {q.status === 'draft' && q.approval_status === 'pending' && canApprove && (
                        <button type="button" disabled={quoteBusy} onClick={() => approveQuote(q.id)} className="btn btn-primary h-8 disabled:opacity-50">{t('Approve quote')}</button>
                      )}
                      {q.status === 'draft' && q.approval_status !== 'pending' && (
                        <>
                          <button type="button" disabled={quoteBusy} onClick={() => quoteAction(q.id, 'accept')} className="btn btn-primary h-8 disabled:opacity-50">{t('Accept')}</button>
                          <button type="button" disabled={quoteBusy} onClick={() => quoteAction(q.id, 'reject')} className="btn btn-secondary h-8 disabled:opacity-50">{t('Reject')}</button>
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <LeadEmailPanel dealId={id} hideHistory onChanged={fetchDeal} />
          <MeetingCallPanel parentType="deal" parentId={id} hideHistory onChanged={fetchDeal} />
        </div>

        <div className="min-w-0 space-y-6">
          <section className="panel">
            <div className="panel-head">
              <h2 className="text-[16px] font-semibold text-primary">{t('Deal details')}</h2>
            </div>
            <dl className="px-5 py-1 text-[14px]">
              {[
                [t('Created'), dateOf(deal.created_at)],
                [t('Closed on'), dateOf(deal.closed_at)],
                [t('Value if it closes'), deal.amount != null ? inr(deal.amount) : '—'],
                [t('Weighted value'), deal.weighted_value != null ? inr(deal.weighted_value) : '—'],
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
              <h2 className="text-[16px] font-semibold text-primary">{t('Update deal')}</h2>
            </div>
            <div className="space-y-4 px-5 py-4">
              <label className="block">
                <span className={fieldLabel}>{t('Amount')}</span>
                <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} className="input tabular-nums" />
              </label>
              <label className="block">
                <span className={fieldLabel}>{t('Chance of closing (%)')}</span>
                <input type="number" min="0" max="100" value={probability} onChange={(e) => setProbability(e.target.value)} className="input tabular-nums" />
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

          <ActivityFeed entityType="deal" entityId={id} reloadKey={activityTick} />
        </div>
      </div>
    </div>
  );
}
