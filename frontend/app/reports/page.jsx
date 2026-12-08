'use client';

import { useCallback, useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import api from '@/services/api';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/contexts/LocaleContext';
import StatementStrip from '../../components/dashboard/StatementStrip';
import PageHead, { LoadingBlock } from '../../components/insights/PageHead';
import { inr } from '../../components/dashboard/format';

const REPORT_TYPES = [
  { id: 'leads_invoices', label: 'Leads and invoices' },
  { id: 'deals_pipeline', label: 'Open deals' },
  { id: 'gst_invoices', label: 'GST invoices' },
];
const SOURCES = ['All', 'Website', 'Referral', 'Cold Call', 'Partner', 'Organic Search', 'Other'];
const PRODUCTS = ['All', 'Solar Installation', 'Battery Storage', 'Maintenance', 'Commercial', 'Upgrades'];
const LEAD_GROUP_BY = [
  { id: 'date', label: 'Date' },
  { id: 'source', label: 'Source' },
  { id: 'service_type', label: 'Product' },
];
const PIPELINE_GROUP_BY = [
  { id: 'stage', label: 'Stage' },
  { id: 'owner', label: 'Owner' },
];
const GST_GROUP_BY = [
  { id: 'date', label: 'Date' },
  { id: 'status', label: 'Status' },
];
const INVOICE_STATUSES = ['All', 'Draft', 'Sent', 'Paid', 'Overdue', 'Cancelled'];
const VIZ = [
  { id: 'kpi', label: 'Figures' },
  { id: 'chart', label: 'Chart' },
  { id: 'table', label: 'Table' },
];

function emptyFilters(type = 'leads_invoices') {
  if (type === 'deals_pipeline') {
    return { start_date: '', end_date: '', group_by: 'stage', pipeline_id: '' };
  }
  if (type === 'gst_invoices') {
    return { start_date: '', end_date: '', group_by: 'date', status: 'All' };
  }
  return { start_date: '', end_date: '', source: 'All', service_type: 'All', group_by: 'source' };
}

function filtersForApi(f, type = 'leads_invoices') {
  if (type === 'deals_pipeline') {
    return {
      start_date: f.start_date || null,
      end_date: f.end_date || null,
      group_by: f.group_by || 'stage',
      pipeline_id: f.pipeline_id ? Number(f.pipeline_id) : null,
    };
  }
  if (type === 'gst_invoices') {
    return {
      start_date: f.start_date || null,
      end_date: f.end_date || null,
      group_by: f.group_by || 'date',
      status: !f.status || f.status === 'All' ? null : f.status,
    };
  }
  return {
    start_date: f.start_date || null,
    end_date: f.end_date || null,
    source: !f.source || f.source === 'All' ? null : f.source,
    service_type: !f.service_type || f.service_type === 'All' ? null : f.service_type,
    group_by: f.group_by || 'date',
  };
}

function filtersFromSaved(f, type = 'leads_invoices') {
  if (type === 'deals_pipeline') {
    return {
      start_date: f?.start_date || '',
      end_date: f?.end_date || '',
      group_by: f?.group_by || 'stage',
      pipeline_id: f?.pipeline_id ? String(f.pipeline_id) : '',
    };
  }
  if (type === 'gst_invoices') {
    return {
      start_date: f?.start_date || '',
      end_date: f?.end_date || '',
      group_by: f?.group_by || 'date',
      status: f?.status || 'All',
    };
  }
  return {
    start_date: f?.start_date || '',
    end_date: f?.end_date || '',
    source: f?.source || 'All',
    service_type: f?.service_type || 'All',
    group_by: f?.group_by || 'source',
  };
}

function KpiGrid({ kpis, reportType }) {
  const t = useT();
  const m = (v) => inr(Math.round(v || 0));
  let items = [];
  if (reportType === 'deals_pipeline') {
    items = [
      { key: 'ov', label: t('Value of open deals'), value: m(kpis.openValue) },
      { key: 'od', label: t('Open deals'), value: String(kpis.openDeals || 0) },
      { key: 'wf', label: t('Likely to close'), value: m(kpis.weightedForecast) },
      { key: 'wv', label: t('Won'), value: m(kpis.wonValue) },
    ];
  } else if (reportType === 'gst_invoices') {
    items = [
      { key: 'tot', label: t('Total billed'), value: m(kpis.totalAmount) },
      { key: 'inv', label: t('Invoices'), value: String(kpis.totalInvoices || 0) },
      { key: 'tx', label: t('Before tax'), value: m(kpis.totalTaxable) },
      { key: 'gst', label: t('GST'), hint: 'CGST + SGST + IGST', value: m((kpis.totalCgst || 0) + (kpis.totalSgst || 0) + (kpis.totalIgst || 0)) },
    ];
  } else {
    const totalLeads = kpis.totalLeads || 0;
    const winRate = totalLeads > 0 ? Math.round(((kpis.convertedLeads || 0) / totalLeads) * 100) : 0;
    items = [
      { key: 'rev', label: t('Revenue'), value: m(kpis.totalRevenue) },
      { key: 'leads', label: t('Leads'), value: String(totalLeads) },
      { key: 'won', label: t('Leads won'), hint: `${winRate}%`, value: String(kpis.convertedLeads || 0) },
      { key: 'inv', label: t('Invoices'), value: String(kpis.totalInvoices || 0) },
    ];
  }
  return <StatementStrip items={items} className="!rounded-md" />;
}

function ChartBars({ chartData, reportType }) {
  const t = useT();
  const countKey = reportType === 'deals_pipeline' ? 'deals' : reportType === 'gst_invoices' ? 'invoices' : 'leads';
  const max = Math.max(...(chartData || []).map((d) => d[countKey] || 0), 1);
  if (!chartData?.length) {
    return <p className="text-[14px] text-muted">{t('Nothing to break down for these filters.')}</p>;
  }
  return (
    <ul className="space-y-2.5">
      {chartData.map((item) => {
        const pct = Math.round(((item[countKey] || 0) / max) * 100);
        return (
          <li key={item.name} className="flex items-center gap-3">
            <span className="w-32 shrink-0 truncate text-[14px] text-primary">{item.name}</span>
            <div className="h-1.5 flex-1 rounded-full bg-surface-elevated" aria-hidden="true">
              <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
            </div>
            <span className="w-10 text-right text-[14px] font-medium text-primary tabular-nums">{item[countKey] || 0}</span>
          </li>
        );
      })}
    </ul>
  );
}

const TH = 'h-10 px-3 font-normal first:pl-4 last:pr-4 whitespace-nowrap';
const TD = 'px-3 first:pl-4 last:pr-4 whitespace-nowrap';

function GridTable({ gridData, reportType }) {
  const t = useT();
  if (!gridData?.length) {
    return <p className="text-[14px] text-muted">{t('No rows in this range.')}</p>;
  }
  const shell = (head, rows) => (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full text-left text-[14px]">
        <thead><tr className="border-b border-border bg-surface-elevated text-[13px] text-muted">{head}</tr></thead>
        <tbody className="divide-y divide-border-subtle">{rows}</tbody>
      </table>
    </div>
  );
  if (reportType === 'deals_pipeline') {
    return shell(
      <>
        <th className={TH}>{t('Deal')}</th><th className={TH}>{t('Client')}</th><th className={TH}>{t('Stage')}</th>
        <th className={`${TH} text-right`}>{t('Chance')}</th><th className={`${TH} text-right`}>{t('Amount')}</th>
      </>,
      gridData.map((row, idx) => (
        <tr key={`${row.title}-${idx}`} className="h-[52px]">
          <td className={`${TD} font-medium text-primary`}>{row.title}</td>
          <td className={`${TD} text-secondary`}>{row.client}</td>
          <td className={`${TD} text-secondary`}>{row.stage}</td>
          <td className={`${TD} text-right text-secondary tabular-nums`}>{row.probability}%</td>
          <td className={`${TD} text-right font-medium text-primary tabular-nums`}>{inr(row.amount || 0)}</td>
        </tr>
      )),
    );
  }
  if (reportType === 'gst_invoices') {
    return shell(
      <>
        <th className={TH}>{t('Invoice')}</th><th className={TH}>{t('Client')}</th><th className={TH}>GSTIN</th>
        <th className={`${TH} text-right`}>CGST</th><th className={`${TH} text-right`}>SGST</th><th className={`${TH} text-right`}>IGST</th>
        <th className={`${TH} text-right`}>{t('Total')}</th>
      </>,
      gridData.map((row, idx) => (
        <tr key={`${row.invoice}-${idx}`} className="h-[52px]">
          <td className={`${TD} text-secondary tabular-nums`}>{row.invoice}</td>
          <td className={`${TD} font-medium text-primary`}>{row.client}</td>
          <td className={`${TD} text-secondary tabular-nums`}>{row.buyer_gstin || '—'}</td>
          <td className={`${TD} text-right text-secondary tabular-nums`}>{inr(row.cgst || 0)}</td>
          <td className={`${TD} text-right text-secondary tabular-nums`}>{inr(row.sgst || 0)}</td>
          <td className={`${TD} text-right text-secondary tabular-nums`}>{inr(row.igst || 0)}</td>
          <td className={`${TD} text-right font-medium text-primary tabular-nums`}>{inr(row.total || 0)}</td>
        </tr>
      )),
    );
  }
  return shell(
    <>
      <th className={TH}>{t('Invoice')}</th><th className={TH}>{t('Client')}</th><th className={TH}>{t('Date')}</th>
      <th className={TH}>{t('Status')}</th><th className={`${TH} text-right`}>{t('Amount')}</th>
    </>,
    gridData.map((row, idx) => (
      <tr key={`${row.id}-${idx}`} className="h-[52px]">
        <td className={`${TD} text-secondary tabular-nums`}>{row.id}</td>
        <td className={`${TD} font-medium text-primary`}>{row.client}</td>
        <td className={`${TD} text-secondary tabular-nums`}>{row.date}</td>
        <td className={`${TD} text-secondary`}>{t(row.status)}</td>
        <td className={`${TD} text-right font-medium text-primary tabular-nums`}>{inr(row.amount || 0)}</td>
      </tr>
    )),
  );
}

function WidgetBody({ viz, data, reportType }) {
  if (!data) return <p className="text-[14px] text-muted">No data.</p>;
  const rt = reportType || 'leads_invoices';
  if (viz === 'table') return <GridTable gridData={data.gridData} reportType={rt} />;
  if (viz === 'chart') return <ChartBars chartData={data.chartData} reportType={rt} />;
  return <KpiGrid kpis={data.kpis || {}} reportType={rt} />;
}

export default function SavedReportsPage() {
  const t = useT();
  const { user } = useAuth();
  const canEdit = user?.role === 'admin' || user?.role === 'md';

  const [filters, setFilters] = useState(emptyFilters());
  const [reportType, setReportType] = useState('leads_invoices');
  const [saveName, setSaveName] = useState('');
  const [reports, setReports] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [runData, setRunData] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [widgetRuns, setWidgetRuns] = useState({});
  const [widgetTypes, setWidgetTypes] = useState({});
  const [viz, setViz] = useState('kpi');
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [schedule, setSchedule] = useState({ enabled: false, frequency: 'weekly', saved_report_id: null });
  const [scheduleSaving, setScheduleSaving] = useState(false);

  const loadLists = useCallback(async () => {
    setError(null);
    try {
      const [rRes, dRes, sRes] = await Promise.all([
        api.get('/reports'),
        api.get('/dashboards/default'),
        canEdit ? api.get('/settings/report-schedule') : Promise.resolve({ data: null }),
      ]);
      const items = rRes.data.items || [];
      setReports(items);
      setDashboard(dRes.data);
      if (sRes.data) setSchedule((prev) => ({ ...prev, ...sRes.data, frequency: sRes.data.frequency || 'weekly' }));
      const widgets = dRes.data.widgets || [];
      const runs = {};
      const types = {};
      await Promise.all(widgets.map(async (w) => {
        try {
          const run = await api.get(`/reports/${w.saved_report_id}/run`);
          runs[w.id] = run.data;
          types[w.id] = w.report?.report_type || items.find((r) => r.id === w.saved_report_id)?.report_type || 'leads_invoices';
        } catch {
          runs[w.id] = null;
        }
      }));
      setWidgetRuns(runs);
      setWidgetTypes(types);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'The reports could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [canEdit]);

  useEffect(() => {
    loadLists();
  }, [loadLists]);

  const runPreview = async () => {
    if (!selectedId) {
      setError(canEdit ? 'Save the report first, then run it.' : 'Choose a saved report to run.');
      return;
    }
    setRunning(true);
    setError(null);
    try {
      const res = await api.get(`/reports/${selectedId}/run`);
      setRunData(res.data);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'The report could not be run.');
    } finally {
      setRunning(false);
    }
  };

  const saveReport = async (e) => {
    e.preventDefault();
    if (!canEdit) return;
    setSaving(true);
    setError(null);
    try {
      const res = await api.post('/reports', {
        name: saveName.trim(),
        report_type: reportType,
        filters: filtersForApi(filters, reportType),
      });
      setSaveName('');
      setSelectedId(res.data.id);
      await loadLists();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'The report could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const selectReport = (report) => {
    const rt = report.report_type || 'leads_invoices';
    setSelectedId(report.id);
    setReportType(rt);
    setFilters(filtersFromSaved(report.filters, rt));
    setRunData(null);
  };

  const changeReportType = (nextType) => {
    setReportType(nextType);
    setFilters(emptyFilters(nextType));
    setRunData(null);
  };

  const saveSchedule = async () => {
    if (!canEdit) return;
    setScheduleSaving(true);
    setError(null);
    try {
      const res = await api.put('/settings/report-schedule', {
        enabled: schedule.enabled,
        frequency: schedule.frequency,
        saved_report_id: schedule.saved_report_id ? Number(schedule.saved_report_id) : null,
      });
      setSchedule((prev) => ({ ...prev, ...res.data, frequency: res.data.frequency || 'weekly' }));
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'The schedule could not be saved.');
    } finally {
      setScheduleSaving(false);
    }
  };

  const deleteReport = async (id) => {
    if (!canEdit) return;
    setError(null);
    try {
      await api.delete(`/reports/${id}`);
      if (selectedId === id) {
        setSelectedId(null);
        setRunData(null);
      }
      await loadLists();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'The report could not be deleted.');
    }
  };

  const downloadCsv = async () => {
    if (!selectedId) return;
    setError(null);
    try {
      const res = await api.get(`/reports/${selectedId}/csv`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'report.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('The CSV could not be downloaded.');
    }
  };

  const pinWidget = async () => {
    if (!canEdit || !selectedId) return;
    setError(null);
    try {
      await api.post('/dashboards/default/widgets', {
        saved_report_id: selectedId,
        visualization: viz,
      });
      await loadLists();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'The report could not be pinned.');
    }
  };

  const moveWidget = async (widget, delta) => {
    if (!canEdit) return;
    try {
      await api.patch(`/dashboards/default/widgets/${widget.id}`, {
        position: (widget.position || 0) + delta,
      });
      await loadLists();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'The order could not be changed.');
    }
  };

  const removeWidget = async (id) => {
    if (!canEdit) return;
    try {
      await api.delete(`/dashboards/default/widgets/${id}`);
      await loadLists();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'The widget could not be removed.');
    }
  };

  const setFilter = (key, value) => setFilters((prev) => ({ ...prev, [key]: value }));

  const groupOptions = reportType === 'deals_pipeline' ? PIPELINE_GROUP_BY : reportType === 'gst_invoices' ? GST_GROUP_BY : LEAD_GROUP_BY;
  const lbl = 'block text-[13px] text-muted';

  return (
    <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
      <PageHead title={t('Saved reports')} subtitle={t('Name a set of filters, run it again any time, download it, or pin it to the dashboard')} />

      <div className="page-body space-y-6">
        {error && (
          <div className="flex items-center justify-between rounded-md border border-error/30 bg-error/10 px-4 py-3" role="alert">
            <p className="text-[14px] text-error">{t(error)}</p>
            <button type="button" onClick={loadLists} className="text-[14px] font-medium text-error underline">{t('Try again')}</button>
          </div>
        )}

        {loading ? (
          <LoadingBlock rows={4} />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <section className="panel lg:col-span-2">
                <div className="panel-head"><h2 className="text-[15px] font-semibold text-primary">{t('Filters')}</h2></div>
                <div className="p-5">
                  <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
                    <label className={`${lbl} col-span-2 md:col-span-3`}>
                      {t('Report type')}
                      <select value={reportType} onChange={(e) => changeReportType(e.target.value)} className="input mt-1">
                        {REPORT_TYPES.map((rt) => <option key={rt.id} value={rt.id}>{t(rt.label)}</option>)}
                      </select>
                    </label>
                    <label className={lbl}>
                      {t('Start date')}
                      <input type="date" value={filters.start_date} onChange={(e) => setFilter('start_date', e.target.value)} className="input mt-1" />
                    </label>
                    <label className={lbl}>
                      {t('End date')}
                      <input type="date" value={filters.end_date} onChange={(e) => setFilter('end_date', e.target.value)} className="input mt-1" />
                    </label>
                    <label className={lbl}>
                      {t('Group by')}
                      <select value={filters.group_by} onChange={(e) => setFilter('group_by', e.target.value)} className="input mt-1">
                        {groupOptions.map((g) => <option key={g.id} value={g.id}>{t(g.label)}</option>)}
                      </select>
                    </label>
                    {reportType === 'leads_invoices' && (
                      <>
                        <label className={lbl}>
                          {t('Source')}
                          <select value={filters.source} onChange={(e) => setFilter('source', e.target.value)} className="input mt-1">
                            {SOURCES.map((src) => <option key={src} value={src}>{src === 'All' ? t('All sources') : src}</option>)}
                          </select>
                        </label>
                        <label className={lbl}>
                          {t('Product')}
                          <select value={filters.service_type} onChange={(e) => setFilter('service_type', e.target.value)} className="input mt-1">
                            {PRODUCTS.map((src) => <option key={src} value={src}>{src === 'All' ? t('All products') : src}</option>)}
                          </select>
                        </label>
                      </>
                    )}
                    {reportType === 'gst_invoices' && (
                      <label className={lbl}>
                        {t('Status')}
                        <select value={filters.status} onChange={(e) => setFilter('status', e.target.value)} className="input mt-1">
                          {INVOICE_STATUSES.map((src) => <option key={src} value={src}>{src === 'All' ? t('All statuses') : t(src)}</option>)}
                        </select>
                      </label>
                    )}
                  </div>
                  <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border-subtle pt-4">
                    <button type="button" onClick={runPreview} disabled={running} className="btn btn-primary disabled:opacity-60">
                      {running ? t('Running') : t('Run report')}
                    </button>
                    <button type="button" onClick={downloadCsv} disabled={!selectedId} className="btn btn-secondary disabled:opacity-40">
                      {t('Download CSV')}
                    </button>
                    {canEdit && (
                      <form onSubmit={saveReport} className="ml-auto flex flex-wrap items-center gap-2">
                        <label className="sr-only" htmlFor="report-name">{t('Report name')}</label>
                        <input id="report-name" required value={saveName} onChange={(e) => setSaveName(e.target.value)} placeholder={t('Name this report')} className="input w-56" />
                        <button type="submit" disabled={saving} className="btn btn-secondary disabled:opacity-60">
                          {saving ? t('Saving') : t('Save report')}
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              </section>

              <section className="panel">
                <div className="panel-head"><h2 className="text-[15px] font-semibold text-primary">{t('Your reports')}</h2></div>
                {reports.length === 0 ? (
                  <p className="px-5 py-8 text-[14px] text-muted">{t('No saved reports yet. Set filters and save one.')}</p>
                ) : (
                  <ul className="divide-y divide-border-subtle">
                    {reports.map((r) => (
                      <li key={r.id} className={`flex items-center justify-between gap-2 px-5 py-3 ${selectedId === r.id ? 'bg-accent-subtle' : ''}`}>
                        <button type="button" onClick={() => selectReport(r)} aria-pressed={selectedId === r.id} className="min-w-0 flex-1 text-left">
                          <span className="block truncate text-[14px] font-medium text-primary">{r.name}</span>
                          <span className="block text-[13px] text-muted">{t(REPORT_TYPES.find((rt) => rt.id === r.report_type)?.label || r.report_type)}</span>
                        </button>
                        {canEdit && (
                          <button type="button" onClick={() => deleteReport(r.id)} aria-label={`${t('Delete')} ${r.name}`} className="rounded p-1.5 text-muted hover:bg-surface-elevated hover:text-error">
                            <Trash2 size={15} />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {runData && (
              <section className="panel">
                <div className="panel-head"><h2 className="text-[15px] font-semibold text-primary">{t('Result')}</h2></div>
                <div className="space-y-5 p-5">
                  <KpiGrid kpis={runData.kpis || {}} reportType={reportType} />
                  <ChartBars chartData={runData.chartData} reportType={reportType} />
                  <GridTable gridData={runData.gridData} reportType={reportType} />
                </div>
              </section>
            )}

            <section>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-[16px] font-semibold text-primary">{dashboard?.name || t('Company dashboard')}</h2>
                {canEdit && (
                  <div className="flex items-center gap-2">
                    <label className="sr-only" htmlFor="viz">{t('Show as')}</label>
                    <select id="viz" value={viz} onChange={(e) => setViz(e.target.value)} className="input h-9 w-auto">
                      {VIZ.map((v) => <option key={v.id} value={v.id}>{t(v.label)}</option>)}
                    </select>
                    <button type="button" onClick={pinWidget} disabled={!selectedId} className="btn btn-secondary disabled:opacity-40">
                      {t('Pin to dashboard')}
                    </button>
                  </div>
                )}
              </div>
              {!(dashboard?.widgets || []).length ? (
                <div className="panel px-6 py-10 text-center">
                  <p className="text-[15px] font-medium text-primary">{t('Nothing pinned yet')}</p>
                  <p className="mt-1 text-[14px] text-muted">{t('Save a report, choose it, and pin it here.')}</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  {dashboard.widgets.map((w) => (
                    <div key={w.id} className="panel space-y-4 p-5">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[15px] font-semibold text-primary">{w.title || w.report?.name || t('Report')}</p>
                        {canEdit && (
                          <div className="flex items-center gap-1">
                            <button type="button" onClick={() => moveWidget(w, -1)} className="btn btn-ghost h-8 px-2.5">{t('Move up')}</button>
                            <button type="button" onClick={() => moveWidget(w, 1)} className="btn btn-ghost h-8 px-2.5">{t('Move down')}</button>
                            <button type="button" onClick={() => removeWidget(w.id)} aria-label={t('Remove from dashboard')} className="rounded p-1.5 text-muted hover:bg-surface-elevated hover:text-error">
                              <Trash2 size={15} />
                            </button>
                          </div>
                        )}
                      </div>
                      <WidgetBody viz={w.visualization} data={widgetRuns[w.id]} reportType={widgetTypes[w.id]} />
                    </div>
                  ))}
                </div>
              )}
            </section>

            {canEdit && (
              <section className="panel">
                <div className="panel-head"><h2 className="text-[15px] font-semibold text-primary">{t('Email a report on a schedule')}</h2></div>
                <div className="space-y-4 p-5">
                  <p className="text-[14px] text-secondary">
                    {t('The CSV is emailed to every admin and MD user. A daily job must call POST /api/settings/report-schedule/run for this to send.')}
                  </p>
                  <div className="grid grid-cols-1 items-end gap-4 md:grid-cols-3">
                    <label className="flex items-center gap-2 pb-2 text-[14px] text-primary">
                      <input
                        type="checkbox"
                        checked={Boolean(schedule.enabled)}
                        onChange={(e) => setSchedule((prev) => ({ ...prev, enabled: e.target.checked }))}
                        className="h-4 w-4 rounded border-border-strong accent-[var(--color-accent)]"
                      />
                      {t('Send on a schedule')}
                    </label>
                    <label className={lbl}>
                      {t('How often')}
                      <select value={schedule.frequency || 'weekly'} onChange={(e) => setSchedule((prev) => ({ ...prev, frequency: e.target.value }))} className="input mt-1">
                        <option value="daily">{t('Every day')}</option>
                        <option value="weekly">{t('Every week')}</option>
                      </select>
                    </label>
                    <label className={lbl}>
                      {t('Report to send')}
                      <select
                        value={schedule.saved_report_id || ''}
                        onChange={(e) => setSchedule((prev) => ({ ...prev, saved_report_id: e.target.value ? Number(e.target.value) : null }))}
                        className="input mt-1"
                      >
                        <option value="">{t('Choose a report')}</option>
                        {reports.map((r) => (<option key={r.id} value={r.id}>{r.name}</option>))}
                      </select>
                    </label>
                  </div>
                  <div className="flex items-center gap-4">
                    <button type="button" onClick={saveSchedule} disabled={scheduleSaving} className="btn btn-primary disabled:opacity-60">
                      {scheduleSaving ? t('Saving') : t('Save schedule')}
                    </button>
                    {schedule.last_sent_at && <p className="text-[13px] text-muted">{t('Last sent')}: {schedule.last_sent_at}</p>}
                  </div>
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
