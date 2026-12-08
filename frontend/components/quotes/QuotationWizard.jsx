'use client';

import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import api from '../../services/api';
import { useT } from '../../contexts/LocaleContext';
import { inr } from '../dashboard/format';

function apiDetail(err, fallback) {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  return fallback;
}

export default function QuotationWizard({
  initialClientId = null,
  initialDealId = null,
  lockClient = false,
  lockDeal = false,
  onCreated,
  onCancel,
}) {
  const t = useT();
  const [clients, setClients] = useState([]);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [clientId, setClientId] = useState(initialClientId ? String(initialClientId) : '');
  const [dealId, setDealId] = useState(initialDealId ? String(initialDealId) : '');
  const [planId, setPlanId] = useState('');
  const [planName, setPlanName] = useState('');
  const [project, setProject] = useState('');
  const [website, setWebsite] = useState('');
  const [fee, setFee] = useState('');
  const [feeInclusive, setFeeInclusive] = useState(true);
  const [billingInterval, setBillingInterval] = useState('monthly');
  const [validityDays, setValidityDays] = useState('5');
  const [executiveSummary, setExecutiveSummary] = useState('');
  const [scopeText, setScopeText] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const [clientsRes, plansRes, settingsRes] = await Promise.all([
          api.get('/clients', { params: { limit: 200 } }),
          api.get('/quote-plans', { params: { active_only: true } }),
          api.get('/admin/settings').catch(() => null),
        ]);
        if (cancelled) return;
        const clientItems = clientsRes.data?.items || clientsRes.data || [];
        setClients(Array.isArray(clientItems) ? clientItems : []);
        setPlans(Array.isArray(plansRes.data?.items) ? plansRes.data.items : []);
        if (settingsRes?.data?.quote_validity_days) {
          setValidityDays(String(settingsRes.data.quote_validity_days));
        }
      } catch (err) {
        if (!cancelled) setError(apiDetail(err, 'The quotation form could not be loaded. Try again.'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedPlan = useMemo(
    () => plans.find((p) => String(p.id) === String(planId)) || null,
    [plans, planId]
  );

  useEffect(() => {
    if (!selectedPlan) return;
    setPlanName(selectedPlan.name || '');
    setFee(String(selectedPlan.default_fee || ''));
    setFeeInclusive(Boolean(selectedPlan.fee_inclusive));
    setBillingInterval(selectedPlan.billing_interval || 'monthly');
    setScopeText(selectedPlan.scope_text || '');
    if (!project) setProject(selectedPlan.tagline || selectedPlan.name || '');
  }, [selectedPlan]);

  const submit = async (e) => {
    e.preventDefault();
    if (!clientId) {
      setError('Choose a client.');
      return;
    }
    if (!planName.trim() && !planId) {
      setError('Choose a plan or type a plan name.');
      return;
    }
    if (fee === '' || Number(fee) < 0) {
      setError('Enter a fee of zero or more.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const payload = {
        client_id: Number(clientId),
        deal_id: dealId ? Number(dealId) : null,
        plan_id: planId ? Number(planId) : null,
        plan_name: planName.trim() || null,
        project: project.trim() || null,
        website: website.trim() || null,
        fee: String(Number(fee)),
        fee_inclusive: feeInclusive,
        billing_interval: billingInterval,
        validity_days: Number(validityDays) || 5,
        executive_summary: executiveSummary.trim() || null,
        scope_text: scopeText.trim() || null,
        title: planName.trim() || null,
      };
      const res = await api.post('/quotes', payload);
      onCreated?.(res.data);
    } catch (err) {
      setError(apiDetail(err, 'Could not create quotation.'));
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-10 text-muted" role="status" aria-label={t('Loading')}>
        <Loader2 size={20} className="animate-spin" />
      </div>
    );
  }

  const label = 'mb-1 block text-[13px] text-muted';
  const feeNumber = fee === '' ? null : Number(fee);

  return (
    <form onSubmit={submit} className="space-y-7">
      {error && (
        <div role="alert" className="rounded-md border border-error/30 bg-error/10 px-3 py-2 text-[14px] text-error">
          {t(error)}
        </div>
      )}

      <fieldset className="space-y-4">
        <legend className="mb-1 text-[16px] font-semibold text-primary">{t('Who is it for')}</legend>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className="block">
            <span className={label}>{t('Client')}</span>
            <select value={clientId} disabled={lockClient} onChange={(e) => setClientId(e.target.value)} className="input" required>
              <option value="">{t('Choose a client')}</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={label}>{t('Deal number (optional)')}</span>
            <input type="number" value={dealId} disabled={lockDeal} onChange={(e) => setDealId(e.target.value)} className="input tabular-nums" placeholder={t('Link to a deal')} />
          </label>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-1 text-[16px] font-semibold text-primary">{t('Plan and price')}</legend>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className="block md:col-span-2">
            <span className={label}>{t('Plan')}</span>
            <select value={planId} onChange={(e) => setPlanId(e.target.value)} className="input">
              <option value="">{t('Custom, one-off')}</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}, {inr(p.default_fee)} ({p.billing_interval === 'one_time' ? t('One time') : t('Monthly')})
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={label}>{t('Plan name')}</span>
            <input type="text" value={planName} onChange={(e) => setPlanName(e.target.value)} className="input" required />
          </label>
          <label className="block">
            <span className={label}>{t('Billing')}</span>
            <select value={billingInterval} onChange={(e) => setBillingInterval(e.target.value)} className="input">
              <option value="monthly">{t('Monthly')}</option>
              <option value="one_time">{t('One time')}</option>
            </select>
          </label>
          <label className="block">
            <span className={label}>{t('Fee (₹)')}</span>
            <input type="number" min={0} step="0.01" value={fee} onChange={(e) => setFee(e.target.value)} className="input tabular-nums" required />
            {feeNumber !== null && Number.isFinite(feeNumber) && (
              <span className="mt-1 block text-[13px] text-muted tabular-nums">{inr(feeNumber)} {feeInclusive ? t('including GST') : t('plus GST')}</span>
            )}
          </label>
          <label className="flex items-center gap-2 md:pt-6">
            <input type="checkbox" checked={feeInclusive} onChange={(e) => setFeeInclusive(e.target.checked)} className="h-4 w-4 rounded border-border-strong accent-[var(--color-accent)]" />
            <span className="text-[14px] text-secondary">{t('Fee includes GST')}</span>
          </label>
          <label className="block">
            <span className={label}>{t('Valid for (days)')}</span>
            <input type="number" min={1} value={validityDays} onChange={(e) => setValidityDays(e.target.value)} className="input tabular-nums" />
          </label>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-1 text-[16px] font-semibold text-primary">{t('What the client gets')}</legend>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className="block">
            <span className={label}>{t('Project')}</span>
            <input type="text" value={project} onChange={(e) => setProject(e.target.value)} className="input" />
          </label>
          <label className="block">
            <span className={label}>{t('Website')}</span>
            <input type="text" value={website} onChange={(e) => setWebsite(e.target.value)} className="input" placeholder="example.com" />
          </label>
        </div>
        <label className="block">
          <span className={label}>{t('Summary for the client')}</span>
          <textarea value={executiveSummary} onChange={(e) => setExecutiveSummary(e.target.value)} rows={3} className="input" placeholder={t('A short paragraph, optional')} />
        </label>
        <label className="block">
          <span className={label}>{t('What is included (one point per line)')}</span>
          <textarea value={scopeText} onChange={(e) => setScopeText(e.target.value)} rows={6} className="input" placeholder={"Visibility audit\nOngoing optimization\nMonthly summary"} />
        </label>
      </fieldset>

      <div className="flex justify-end gap-2 border-t border-border-subtle pt-4">
        {onCancel && (
          <button type="button" onClick={onCancel} className="btn btn-secondary">{t('Cancel')}</button>
        )}
        <button type="submit" disabled={busy} className="btn btn-primary disabled:opacity-50">
          {busy && <Loader2 size={14} className="animate-spin" />}
          {t('Create quotation')}
        </button>
      </div>
    </form>
  );
}
