'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import api from '../../../services/api';
import { ChevronRight, X } from 'lucide-react';
import { LineChart, Line, CartesianGrid, XAxis, YAxis, Tooltip } from 'recharts';
import ChartWrapper from '../../../components/shared/ChartWrapper';
import { useT } from '../../../contexts/LocaleContext';
import StatementStrip from '../../../components/dashboard/StatementStrip';
import DashPanel from '../../../components/dashboard/DashPanel';
import PageHead, { PageMessage, LoadingBlock } from '../../../components/insights/PageHead';
import { useChartColors, GRID_PROPS, AXIS_PROPS, SheetTooltip } from '../../../components/charts/chartTheme';

// What each alert measures, in plain words.
const SIGNAL_DEFINITIONS = {
    'Liquidity Gap Projected': { metric: 'Cash expected by the end of the period', comparison: 'Against a safe minimum', threshold: 'Less than ₹50,000 spare' },
    'Major Account Churn Signal': { metric: 'How active the client is', comparison: 'This week against last week', threshold: 'More than 30% drop' },
    'Conversion Rate Dip': { metric: 'Share of leads won', comparison: 'Now against last quarter', threshold: 'Below 20%' },
    'Stalled Deals in Negotiation': { metric: 'Days a deal sits in one stage', comparison: 'Average against the target', threshold: 'More than 14 days' },
    'Abnormal Discounting': { metric: 'Average discount given', comparison: 'Now against the usual', threshold: 'More than 15%' },
    'Lead Inflow Spike': { metric: 'New leads per day', comparison: 'Now against the 30-day average', threshold: 'Up by more than 25%' }
};

const SEVERITY = {
    High: { label: 'Serious', cls: 'badge-error' },
    Medium: { label: 'Moderate', cls: 'badge-warning' },
    Low: { label: 'Minor', cls: 'badge-neutral' },
};

const GO_TO = [
    { label: 'Revenue', hint: 'Money received and still to collect', route: '/md/revenue' },
    { label: 'Invoices', hint: 'Which invoices are overdue', route: '/md/invoices' },
    { label: 'Sales', hint: 'Deals and win rates', route: '/md/sales' },
    { label: 'Leads', hint: 'New and stuck leads', route: '/md/leads' },
];

function RiskChart({ data }) {
    const { series } = useChartColors();
    return (
        <ChartWrapper width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid {...GRID_PROPS} />
                <XAxis dataKey="date" {...AXIS_PROPS} dy={8} />
                <YAxis {...AXIS_PROPS} allowDecimals={false} width={28} />
                <Tooltip content={<SheetTooltip />} cursor={{ stroke: 'var(--color-border-strong)' }} />
                <Line type="monotone" dataKey="value" name="Alerts" stroke={series[0]} strokeWidth={2} dot={false} activeDot={{ r: 3.5, strokeWidth: 0 }} />
            </LineChart>
        </ChartWrapper>
    );
}

export default function MDMonitoringPage() {
    const t = useT();
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [selectedAlert, setSelectedAlert] = useState(null);

    const load = async () => {
        try {
            setLoading(true);
            setFailed(false);
            const res = await api.get('/md/monitoring');
            const apiData = res.data;

            const riskTrend = apiData.risk_trend || [];
            let direction = 'stable';
            let diff = 0;
            if (riskTrend.length >= 2) {
                const todayVal = riskTrend[riskTrend.length - 1].value;
                const yestVal = riskTrend[riskTrend.length - 2].value;
                diff = Math.abs(todayVal - yestVal);
                direction = todayVal > yestVal ? 'worse' : todayVal < yestVal ? 'better' : 'stable';
            }

            setData({
                direction,
                diff,
                riskTrend,
                alerts: (apiData.alerts || []).map((a) => ({
                    id: a.id,
                    severity: a.severity || 'Medium',
                    title: a.title || 'Alert',
                    category: a.type || 'General',
                    message: a.message,
                })),
                summary: apiData.ai_interpretation || [],
            });
        } catch (err) {
            console.error("Failed to fetch MD monitoring", err);
            setFailed(true);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { load(); }, []);

    useEffect(() => {
        if (!selectedAlert) return undefined;
        const onKey = (e) => { if (e.key === 'Escape') setSelectedAlert(null); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [selectedAlert]);

    const title = t('Monitoring');
    const subtitle = t('What needs your attention across the company');

    if (loading) return <div className="min-h-[calc(100vh-56px)] bg-page"><PageHead title={title} subtitle={subtitle} /><LoadingBlock /></div>;
    if (failed || !data) {
        return <div className="min-h-[calc(100vh-56px)] bg-page"><PageHead title={title} /><PageMessage title={t('Alerts could not be loaded')} body={t('Check your connection and try again.')} action={t('Try again')} onAction={load} /></div>;
    }

    const alerts = data.alerts.slice(0, 7);
    const serious = data.alerts.filter((a) => a.severity === 'High').length;
    const sinceYesterday = data.direction === 'stable'
        ? t('No change since yesterday')
        : `${data.diff} ${data.direction === 'worse' ? t('more than yesterday') : t('fewer than yesterday')}`;

    const def = selectedAlert ? SIGNAL_DEFINITIONS[selectedAlert.title] : null;

    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
            <PageHead title={title} subtitle={subtitle} />

            <div className="page-body space-y-5">
                <StatementStrip
                    title={t('Summary')}
                    items={[
                        { key: 'open', label: t('Open alerts'), hint: sinceYesterday, value: data.alerts.length },
                        { key: 'serious', label: t('Serious alerts'), value: serious, tone: serious > 0 ? 'error' : undefined },
                    ]}
                />

                <div className="grid grid-cols-12 gap-5">
                    <section className="panel col-span-12 lg:col-span-8">
                        <div className="panel-head"><h2 className="text-[15px] font-semibold text-primary">{t('Alerts')}</h2></div>
                        {alerts.length === 0 ? (
                            <p className="px-5 py-10 text-[14px] text-muted">{t('No alerts right now. Everything is on track.')}</p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-[14px]">
                                    <thead>
                                        <tr className="border-b border-border bg-surface-elevated text-[13px] text-muted">
                                            <th className="h-10 pl-5 pr-3 font-normal">{t('How serious')}</th>
                                            <th className="px-3 font-normal">{t('Alert')}</th>
                                            <th className="px-3 font-normal">{t('Area')}</th>
                                            <th className="px-3 font-normal">{t('Detail')}</th>
                                            <th className="w-10 pr-5"><span className="sr-only">{t('Open')}</span></th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border-subtle">
                                        {alerts.map((alert) => {
                                            const sev = SEVERITY[alert.severity] || SEVERITY.Medium;
                                            return (
                                                <tr key={alert.id} onClick={() => setSelectedAlert(alert)} className="group h-[52px] cursor-pointer hover:bg-surface-elevated">
                                                    <td className="whitespace-nowrap pl-5 pr-3"><span className={`badge ${sev.cls}`}>{t(sev.label)}</span></td>
                                                    <td className="px-3 font-medium text-primary">
                                                        <button type="button" onClick={(e) => { e.stopPropagation(); setSelectedAlert(alert); }} className="text-left hover:text-accent hover:underline">{alert.title}</button>
                                                    </td>
                                                    <td className="whitespace-nowrap px-3 text-secondary">{alert.category}</td>
                                                    <td className="px-3 text-secondary">{alert.message}</td>
                                                    <td className="pr-5 text-right"><ChevronRight size={16} className="inline-block text-muted group-hover:text-accent" aria-hidden="true" /></td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </section>

                    <DashPanel className="col-span-12 lg:col-span-4" title={t('Alerts over the last 7 days')} bodyClassName="px-3 pb-4 pt-4">
                        <div className="h-[220px]"><RiskChart data={data.riskTrend} /></div>
                    </DashPanel>
                </div>

                <div className="grid grid-cols-12 gap-5">
                    <section className="panel col-span-12 lg:col-span-6">
                        <div className="panel-head"><h2 className="text-[15px] font-semibold text-primary">{t('What to look at next')}</h2></div>
                        <ul className="divide-y divide-border-subtle">
                            {GO_TO.map((item) => (
                                <li key={item.route}>
                                    <Link href={item.route} className="group flex items-center justify-between gap-4 px-5 py-3 hover:bg-surface-elevated focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">
                                        <span>
                                            <span className="block text-[14px] text-primary">{t(item.label)}</span>
                                            <span className="block text-[13px] text-muted">{t(item.hint)}</span>
                                        </span>
                                        <ChevronRight size={16} className="text-muted group-hover:text-accent" aria-hidden="true" />
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </section>

                    <section className="panel col-span-12 lg:col-span-6">
                        <div className="panel-head"><h2 className="text-[15px] font-semibold text-primary">{t('In short')}</h2></div>
                        {data.summary.length === 0 ? (
                            <p className="px-5 py-8 text-[14px] text-muted">{t('Nothing to report.')}</p>
                        ) : (
                            <ul className="divide-y divide-border-subtle">
                                {data.summary.slice(0, 3).map((item, i) => (
                                    <li key={i} className="px-5 py-3.5">
                                        <p className="text-[14px] font-medium text-primary">{item.title}</p>
                                        <p className="mt-0.5 text-[13px] text-muted">{(item.evidence || []).join(', ')}</p>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </div>
            </div>

            {selectedAlert && (
                <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={t('Alert details')}>
                    <div className="absolute inset-0 bg-ink/40" onClick={() => setSelectedAlert(null)} />
                    <div className="relative h-full w-full max-w-sm overflow-y-auto border-l border-border bg-surface p-6 shadow-2xl">
                        <div className="mb-6 flex items-center justify-between">
                            <h2 className="text-[17px] font-semibold text-primary">{t('Alert details')}</h2>
                            <button type="button" aria-label={t('Close')} onClick={() => setSelectedAlert(null)} className="rounded-md p-1.5 text-muted hover:bg-surface-elevated hover:text-primary"><X size={18} /></button>
                        </div>
                        <span className={`badge ${(SEVERITY[selectedAlert.severity] || SEVERITY.Medium).cls}`}>{t((SEVERITY[selectedAlert.severity] || SEVERITY.Medium).label)}</span>
                        <h3 className="mt-3 text-[18px] font-semibold leading-tight text-primary">{selectedAlert.title}</h3>
                        <p className="mt-1 text-[13px] text-muted">{selectedAlert.category}</p>
                        <p className="mt-4 text-[14px] leading-relaxed text-secondary">{selectedAlert.message}</p>

                        {def && (
                            <dl className="mt-6 divide-y divide-border-subtle border-y border-border-subtle text-[14px]">
                                <div className="py-3"><dt className="text-[13px] text-muted">{t('What is measured')}</dt><dd className="text-primary">{t(def.metric)}</dd></div>
                                <div className="py-3"><dt className="text-[13px] text-muted">{t('Compared with')}</dt><dd className="text-primary">{t(def.comparison)}</dd></div>
                                <div className="py-3"><dt className="text-[13px] text-muted">{t('Raised when')}</dt><dd className="text-error">{t(def.threshold)}</dd></div>
                            </dl>
                        )}

                        <div className="mt-6">
                            <h4 className="mb-2 text-[13px] text-muted">{t('Alerts over the last 7 days')}</h4>
                            <div className="h-[120px]"><RiskChart data={data.riskTrend} /></div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
