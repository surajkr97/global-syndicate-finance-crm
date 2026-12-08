'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import api from '@/services/api';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/contexts/LocaleContext';
import StatementStrip from '../../../components/dashboard/StatementStrip';
import PageHead, { LoadingBlock } from '../../../components/insights/PageHead';
import { inr } from '../../../components/dashboard/format';

function BreakdownRow({ label, count, total, display, barClass }) {
  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
  return (
    <li className="flex items-center gap-3 px-5 py-3">
      <span className="w-32 shrink-0 truncate text-[14px] text-primary">{label}</span>
      <div className="h-1.5 min-w-0 flex-1 rounded-full bg-surface-elevated" aria-hidden="true">
        <div className={`h-full rounded-full ${barClass}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="w-24 shrink-0 text-right text-[14px] font-medium tabular-nums text-primary">{display ?? count}</span>
    </li>
  );
}

const INV_STATUS_BADGE = {
  Paid: 'badge badge-success',
  Overdue: 'badge badge-error',
  Pending: 'badge badge-warning',
  Draft: 'badge badge-neutral',
  Cancelled: 'badge badge-neutral',
};

export default function CustomReportsPage() {
  const t = useT();
  const { user } = useAuth();
  const canSave = user?.role === 'admin' || user?.role === 'md';
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [saveName, setSaveName] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState(null);

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [source, setSource] = useState('All');
  const [serviceType, setServiceType] = useState('All');

  const fetchReport = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (startDate) params.append('start_date', startDate);
      if (endDate) params.append('end_date', endDate);
      if (source && source !== 'All') params.append('source', source);
      if (serviceType && serviceType !== 'All') params.append('service_type', serviceType);
      params.append('group_by', 'source');

      const res = await api.get(`/md/reports/custom?${params.toString()}`);
      setData(res.data);
      setError(null);
    } catch (err) {
      console.error('Failed to fetch report:', err);
      setError('The report could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startDate, endDate, source, serviceType]);

  const handleClearFilters = () => {
    setStartDate('');
    setEndDate('');
    setSource('All');
    setServiceType('All');
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setSaveMessage(null);
    try {
      await api.post('/reports', {
        name: saveName.trim(),
        report_type: 'leads_invoices',
        filters: {
          start_date: startDate || null,
          end_date: endDate || null,
          source: source === 'All' ? null : source,
          service_type: serviceType === 'All' ? null : serviceType,
          group_by: 'source',
        },
      });
      setSaveName('');
      setSaveMessage('Saved. Open Saved reports to run it again or pin it.');
    } catch (err) {
      const detail = err.response?.data?.detail;
      setSaveMessage(typeof detail === 'string' ? detail : 'The report could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const kpis = data?.kpis || {};
  const chartData = data?.chartData || [];
  const gridData = data?.gridData || [];
  const totalLeads = kpis.totalLeads || 0;
  const winRate = totalLeads > 0 ? Math.round(((kpis.convertedLeads || 0) / totalLeads) * 100) : 0;

  const maxRev = Math.max(...chartData.map((d) => d.revenue || 0), 1);

  return (
    <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
      <PageHead title={t('Reports')} subtitle={t('Revenue and leads for the whole company')} />

      <div className="page-body space-y-5">
        <section className="panel p-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div>
              <label className="mb-1 block text-[13px] text-muted" htmlFor="md-report-start">{t('Start date')}</label>
              <input id="md-report-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="input" />
            </div>
            <div>
              <label className="mb-1 block text-[13px] text-muted" htmlFor="md-report-end">{t('End date')}</label>
              <input id="md-report-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="input" />
            </div>
            <div>
              <label className="mb-1 block text-[13px] text-muted" htmlFor="md-report-source">{t('Lead source')}</label>
              <select id="md-report-source" value={source} onChange={(e) => setSource(e.target.value)} className="input">
                <option value="All">{t('All sources')}</option>
                <option value="Website">Website</option>
                <option value="Referral">Referral</option>
                <option value="Cold Call">Cold Call</option>
                <option value="Partner">Partner</option>
                <option value="Organic Search">Organic Search</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[13px] text-muted" htmlFor="md-report-product">{t('Product line')}</label>
              <select id="md-report-product" value={serviceType} onChange={(e) => setServiceType(e.target.value)} className="input">
                <option value="All">{t('All products')}</option>
                <option value="Solar Installation">Solar Installation</option>
                <option value="Battery Storage">Battery Storage</option>
                <option value="Maintenance">Maintenance</option>
                <option value="Commercial">Commercial</option>
                <option value="Upgrades">Upgrades</option>
              </select>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-4">
            {canSave ? (
              <form onSubmit={handleSave} className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor="md-save-name">{t('Report name')}</label>
                <input id="md-save-name" required value={saveName} onChange={(e) => setSaveName(e.target.value)} placeholder={t('Name this report')} className="input w-64" />
                <button type="submit" disabled={saving} className="btn btn-primary disabled:opacity-60">
                  {saving ? t('Saving') : t('Save report')}
                </button>
                <Link href="/reports" className="text-[14px] text-accent hover:underline">{t('Saved reports')}</Link>
              </form>
            ) : <span />}
            <button type="button" onClick={handleClearFilters} className="btn btn-secondary">{t('Clear filters')}</button>
          </div>
          {saveMessage && <p className="mt-3 text-[14px] text-muted" role="status">{t(saveMessage)}</p>}
        </section>

        {error && (
          <div className="flex items-center justify-between rounded-md border border-error/30 bg-error/10 px-4 py-3" role="alert">
            <p className="text-[14px] text-error">{t(error)}</p>
            <button type="button" onClick={fetchReport} className="text-[14px] font-medium text-error underline">{t('Try again')}</button>
          </div>
        )}

        {loading && !data ? (
          <LoadingBlock rows={4} />
        ) : data ? (
          <>
            <StatementStrip
              title={t('Summary')}
              asOf={`${source === 'All' ? t('All sources') : source}, ${serviceType === 'All' ? t('All products') : serviceType}`}
              items={[
                { key: 'rev', label: t('Revenue'), hint: `${t('From')} ${kpis.totalInvoices || 0} ${t('invoices')}`, value: inr(Math.round(kpis.totalRevenue || 0)) },
                { key: 'leads', label: t('Leads'), value: totalLeads },
                { key: 'won', label: t('Leads won'), hint: `${winRate}% ${t('of all leads')}`, value: kpis.convertedLeads || 0 },
              ]}
            />

            {chartData.length > 0 && (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <section className="panel">
                  <div className="panel-head"><h2 className="text-[15px] font-semibold text-primary">{t('Revenue by source')}</h2></div>
                  <ul className="divide-y divide-border-subtle">
                    {[...chartData].sort((a, b) => (b.revenue || 0) - (a.revenue || 0)).map((item) => (
                      <BreakdownRow key={item.name} label={item.name || t('Unknown')} count={item.revenue || 0} total={maxRev} display={inr(Math.round(item.revenue || 0))} barClass="bg-accent" />
                    ))}
                  </ul>
                </section>
                <section className="panel">
                  <div className="panel-head"><h2 className="text-[15px] font-semibold text-primary">{t('Leads by source')}</h2></div>
                  <ul className="divide-y divide-border-subtle">
                    {[...chartData].sort((a, b) => (b.leads || 0) - (a.leads || 0)).map((item) => (
                      <BreakdownRow key={item.name} label={item.name || t('Unknown')} count={item.leads || 0} total={totalLeads || 1} barClass="bg-brass" />
                    ))}
                  </ul>
                </section>
              </div>
            )}

            <section className="panel">
              <div className="panel-head">
                <h2 className="text-[15px] font-semibold text-primary">{t('Invoices')}</h2>
                <span className="text-[13px] text-muted">{t('Latest 50')}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[14px]">
                  <thead>
                    <tr className="border-b border-border bg-surface-elevated text-[13px] text-muted">
                      <th className="h-10 pl-5 pr-3 font-normal">{t('Invoice')}</th>
                      <th className="px-3 font-normal">{t('Client')}</th>
                      <th className="px-3 font-normal">{t('Date')}</th>
                      <th className="px-3 font-normal">{t('Source')}</th>
                      <th className="px-3 font-normal">{t('Product')}</th>
                      <th className="px-3 font-normal">{t('Status')}</th>
                      <th className="pl-3 pr-5 text-right font-normal">{t('Amount')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {gridData.length > 0 ? (
                      gridData.map((row, idx) => (
                        <tr key={idx} className="h-[52px]">
                          <td className="whitespace-nowrap pl-5 pr-3 text-secondary tabular-nums">{row.id}</td>
                          <td className="px-3 font-medium text-primary">{row.client}</td>
                          <td className="whitespace-nowrap px-3 text-secondary tabular-nums">{row.date}</td>
                          <td className="px-3 text-secondary">{row.source}</td>
                          <td className="px-3 text-secondary">{row.service_type}</td>
                          <td className="px-3"><span className={INV_STATUS_BADGE[row.status] || 'badge badge-neutral'}>{t(row.status)}</span></td>
                          <td className="whitespace-nowrap pl-3 pr-5 text-right font-medium text-primary tabular-nums">{inr(row.amount || 0)}</td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={7} className="px-4 py-12 text-center text-[14px] text-muted">{t('No invoices match these filters.')}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        ) : null}
      </div>
    </div>
  );
}
