'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import api from '../../../services/api';
import { X } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useNotification } from '../../../contexts/NotificationContext';
import { useT } from '../../../contexts/LocaleContext';
import StatementStrip from '../../../components/dashboard/StatementStrip';
import DashPanel from '../../../components/dashboard/DashPanel';
import Segmented from '../../../components/ui/Segmented';
import PageHead, { PageMessage, LoadingBlock } from '../../../components/insights/PageHead';
import { inrText, changeText, toneClass } from '../../../components/insights/helpers';

const RevenueTrendChart = dynamic(() => import('../../../components/charts/SharedCharts').then(mod => mod.RevenueTrendChart), {
    ssr: false,
    loading: () => <div className="h-[320px] w-full animate-pulse bg-surface-elevated" />
});

const VIEWS = [
    { id: 'Daily', label: 'Daily' },
    { id: 'Weekly', label: 'Weekly' },
    { id: 'Monthly', label: 'Monthly' },
];

// Daily points -> weekly or monthly totals, using the labels the backend sends ("Nov 06").
function regroup(points, view) {
    if (!points || view === 'Daily') return points;
    const out = [];
    if (view === 'Weekly') {
        for (let i = 0; i < points.length; i += 7) {
            const chunk = points.slice(i, i + 7);
            out.push({ date: chunk[0].date, value: chunk.reduce((s, p) => s + (Number(p.value) || 0), 0) });
        }
        return out;
    }
    const byMonth = new Map();
    points.forEach((p) => {
        const month = String(p.date).split(' ')[0];
        byMonth.set(month, (byMonth.get(month) || 0) + (Number(p.value) || 0));
    });
    byMonth.forEach((value, date) => out.push({ date, value }));
    return out;
}

function daysLate(delta) {
    const m = /^-?(\d+)d$/.exec(String(delta || '').trim());
    if (!m) return delta || '—';
    return `${m[1]} days late`;
}

export default function MDRevenuePage() {
    const t = useT();
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [showAverage, setShowAverage] = useState(false);
    const [trendView, setTrendView] = useState('Daily');
    const [selectedRisk, setSelectedRisk] = useState(null);
    const { showToast } = useNotification();

    const load = async () => {
        try {
            setLoading(true);
            setFailed(false);
            const res = await api.get('/md/revenue');
            setData(res.data);
        } catch (err) {
            console.error("Failed to fetch MD revenue", err);
            setFailed(true);
            showToast("Failed to fetch revenue data", "error");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { load(); }, []);

    useEffect(() => {
        if (!selectedRisk) return undefined;
        const onKey = (e) => { if (e.key === 'Escape') setSelectedRisk(null); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [selectedRisk]);

    const trend = useMemo(() => (data ? regroup(data.revenueTrend, trendView) : null), [data, trendView]);

    if (loading) {
        return (<div className="min-h-[calc(100vh-56px)] bg-page"><PageHead title={t('Revenue')} subtitle={t('Money received and money still to collect')} /><LoadingBlock /></div>);
    }
    if (failed) {
        return (<div className="min-h-[calc(100vh-56px)] bg-page"><PageHead title={t('Revenue')} /><PageMessage title={t('Revenue could not be loaded')} body={t('Check your connection and try again.')} action={t('Try again')} onAction={load} /></div>);
    }
    if (!data) {
        return (<div className="min-h-[calc(100vh-56px)] bg-page"><PageHead title={t('Revenue')} /><PageMessage title={t('No revenue yet')} body={t('Money received on invoices will show here.')} /></div>);
    }

    const kpi = (code) => (data.kpis || []).find((k) => k.code === code);
    const total = kpi('total');
    const last30 = kpi('growth');
    const owed = kpi('outstanding');
    const last30Change = last30?.change ? changeText(last30.change) : null;

    const weeks = (data.summaryTable || []).slice(0, 8);
    const weekMax = Math.max(1, ...weeks.map((w) => Number(String(w.revenue).replace(/[^0-9.]/g, '')) || 0));
    const risks = (data.risks || []).slice(0, 5);
    const insight = (data.aiInsights || [])[0];

    const stripItems = [
        { key: 'total', label: t('Received so far'), value: inrText(total?.value) },
        {
            key: 'last30',
            label: t('Received in the last 30 days'),
            value: inrText(last30?.value),
            hint: last30Change && last30Change.tone !== 'muted' ? `${last30Change.text} ${t('against the 30 days before')}` : undefined,
        },
        { key: 'owed', label: t('Still to collect'), value: inrText(owed?.value), href: '/md/invoices' },
    ];

    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
            <PageHead title={t('Revenue')} subtitle={t('Money received and money still to collect')}>
                <label className="flex cursor-pointer items-center gap-2 text-[14px] text-secondary">
                    <input
                        type="checkbox"
                        checked={showAverage}
                        onChange={(e) => setShowAverage(e.target.checked)}
                        className="h-4 w-4 rounded border-border-strong accent-[var(--color-accent)]"
                    />
                    {t('Show average line')}
                </label>
            </PageHead>

            <div className="page-body space-y-5">
                <StatementStrip title={t('Summary')} asOf={t('Last 30 days')} items={stripItems} />

                <DashPanel
                    title={t('Money received')}
                    subtitle={data.trendInsight}
                    bodyClassName="px-5 pb-5 pt-4"
                >
                    <div className="mb-3 flex justify-end">
                        <Segmented label={t('Chart period')} options={VIEWS.map((v) => ({ ...v, label: t(v.label) }))} value={trendView} onChange={setTrendView} />
                    </div>
                    <div className="h-[320px] w-full">
                        <RevenueTrendChart data={trend} compareEnabled={showAverage} />
                    </div>
                </DashPanel>

                <div className="grid grid-cols-12 gap-5">
                    <section className="panel col-span-12 lg:col-span-7">
                        <div className="panel-head">
                            <h2 className="text-[15px] font-semibold text-primary">{t('Week by week')}</h2>
                        </div>
                        {weeks.length === 0 ? (
                            <p className="px-5 py-8 text-[14px] text-muted">{t('No payments in this period.')}</p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-[14px]">
                                    <thead>
                                        <tr className="border-b border-border bg-surface-elevated text-[13px] text-muted">
                                            <th className="h-10 pl-5 pr-3 font-normal">{t('Week')}</th>
                                            <th className="hidden px-3 font-normal sm:table-cell"><span className="sr-only">{t('Share of best week')}</span></th>
                                            <th className="px-3 text-right font-normal">{t('Received')}</th>
                                            <th className="pl-3 pr-5 text-right font-normal">{t('Against the week before')}</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border-subtle">
                                        {weeks.map((row) => {
                                            const amount = Number(String(row.revenue).replace(/[^0-9.]/g, '')) || 0;
                                            const ch = changeText(row.delta);
                                            return (
                                                <tr key={row.id} className="h-[52px]">
                                                    <td className="whitespace-nowrap pl-5 pr-3 text-primary">{row.period}</td>
                                                    <td className="hidden w-40 px-3 sm:table-cell">
                                                        <div className="h-2 rounded-sm bg-surface-elevated" aria-hidden="true">
                                                            <div className="h-2 rounded-sm bg-accent" style={{ width: `${(amount / weekMax) * 100}%` }} />
                                                        </div>
                                                    </td>
                                                    <td className="whitespace-nowrap px-3 text-right font-medium text-primary tabular-nums">{inrText(row.revenue)}</td>
                                                    <td className={`whitespace-nowrap pl-3 pr-5 text-right tabular-nums ${toneClass[ch.tone]}`}>{ch.text}</td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </section>

                    <section className="panel col-span-12 lg:col-span-5">
                        <div className="panel-head">
                            <h2 className="text-[15px] font-semibold text-primary">{t('Payments to chase')}</h2>
                            <Link href="/md/invoices" className="text-[13px] font-medium text-accent hover:text-accent-hover">{t('Open invoices')}</Link>
                        </div>
                        {risks.length === 0 ? (
                            <p className="px-5 py-8 text-[14px] text-muted">{t('Nothing overdue. Every invoice is on time.')}</p>
                        ) : (
                            <ul className="divide-y divide-border-subtle">
                                {risks.map((risk) => (
                                    <li key={risk.id}>
                                        <button
                                            type="button"
                                            onClick={() => setSelectedRisk(risk)}
                                            className="flex w-full items-center justify-between gap-4 px-5 py-3 text-left hover:bg-surface-elevated focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                                        >
                                            <span className="min-w-0">
                                                <span className="block truncate text-[14px] text-primary">{risk.signal}</span>
                                                <span className="mt-0.5 block text-[13px] text-muted">{daysLate(risk.delta)}{risk.detected ? `, since ${risk.detected}` : ''}</span>
                                            </span>
                                            <span className="shrink-0 text-[15px] font-semibold text-primary tabular-nums">{inrText(risk.metric)}</span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </div>

                {insight && (
                    <section className="panel flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                        <div className="min-w-0">
                            <h2 className="text-[15px] font-semibold text-primary">{insight.title}</h2>
                            <p className="mt-0.5 text-[14px] text-secondary">
                                <span className={insight.tag === 'Healthy' ? 'text-success' : 'text-warning'}>{insight.tag}</span>
                                {(insight.evidence || []).map((ev) => `. ${ev}`).join('')}
                            </p>
                        </div>
                        <Link href="/md/sales" className="btn btn-secondary">{t('Open sales report')}</Link>
                    </section>
                )}
            </div>

            {selectedRisk && (
                <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={t('Payment details')}>
                    <div className="absolute inset-0 bg-ink/40" onClick={() => setSelectedRisk(null)} />
                    <div className="relative h-full w-full max-w-sm overflow-y-auto border-l border-border bg-surface p-6 shadow-2xl">
                        <div className="mb-6 flex items-center justify-between">
                            <h2 className="text-[17px] font-semibold text-primary">{t('Payment details')}</h2>
                            <button type="button" aria-label={t('Close')} onClick={() => setSelectedRisk(null)} className="rounded-md p-1.5 text-muted hover:bg-surface-elevated hover:text-primary">
                                <X size={18} />
                            </button>
                        </div>
                        <h3 className="text-[15px] font-medium text-primary">{selectedRisk.signal}</h3>
                        <dl className="mt-5 divide-y divide-border-subtle border-y border-border-subtle text-[14px]">
                            <div className="flex justify-between py-3"><dt className="text-muted">{t('Amount')}</dt><dd className="font-semibold text-primary tabular-nums">{inrText(selectedRisk.metric)}</dd></div>
                            <div className="flex justify-between py-3"><dt className="text-muted">{t('Late by')}</dt><dd className="text-error tabular-nums">{daysLate(selectedRisk.delta)}</dd></div>
                            <div className="flex justify-between py-3"><dt className="text-muted">{t('Flagged on')}</dt><dd className="text-primary tabular-nums">{selectedRisk.detected || '—'}</dd></div>
                            <div className="flex justify-between py-3"><dt className="text-muted">{t('Urgency')}</dt><dd className="text-primary">{selectedRisk.severity}</dd></div>
                        </dl>
                        <Link href="/md/invoices" className="btn btn-primary mt-6 w-full">{t('Open invoices')}</Link>
                    </div>
                </div>
            )}
        </div>
    );
}
