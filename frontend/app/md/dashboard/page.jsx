'use client';

import { useState, useEffect } from 'react';
import api from '../../../services/api';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
    AlertTriangle,
    ChevronRight,
    RefreshCw,
    Calendar,
    UserSearch,
} from 'lucide-react';
import MomentumChart from '../../../components/charts/MomentumChart';
import { RetentionChart } from '../../../components/charts/SharedCharts';
import { useChartColors } from '../../../components/dashboard/chartTheme';

import { useNotification } from '../../../contexts/NotificationContext';
import { useT } from '../../../contexts/LocaleContext';
import StatementStrip from '../../../components/dashboard/StatementStrip';
import DashPanel from '../../../components/dashboard/DashPanel';
import StageBars from '../../../components/dashboard/StageBars';
import { inr } from '../../../components/dashboard/format';
import MissedCallsTile from '../../../components/calls/MissedCallsTile';
import OnboardingChecklist from '../../../components/onboarding/OnboardingChecklist';
import Skeleton from '../../../components/shared/Skeleton';

export default function MDDashboard() {
    const router = useRouter();
    const t = useT();
    const colors = useChartColors();
    const { showToast } = useNotification();
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);

    const [error, setError] = useState(null);

    const fetchDashboard = async () => {
        try {
            setLoading(true);
            const res = await api.get('/md/dashboard');
            const baseData = res.data;

            const fullData = {
                kpis: baseData.kpis || [],
                pipelineSummary: {
                    stageDistribution: baseData.pipelineSummary?.stageDistribution || [],
                    topStage: baseData.pipelineSummary?.topStage || 'N/A',
                    stalledStage: baseData.pipelineSummary?.stalledStage || 'N/A'
                },
                financeSnapshot: {
                    invoiceHealth: baseData.financeSnapshot?.invoiceHealth || [],
                    counts: baseData.financeSnapshot?.counts || { paid: 0, outstanding: 0, overdue: 0 }
                },
                ...baseData,
                salesMomentum: baseData.salesMomentum || { trend: [], outcomes: [] },
                clientSnapshot: baseData.clientSnapshot || { growth: [], status: { active: 0, risk: 0 } },
                trendWatchlist: baseData.trendWatchlist || [],
                aiBrief: baseData.aiBrief || []
            };

            setData(fullData);
        } catch (err) {
            console.error('Failed to fetch MD dashboard', err);
            setError('Unable to load MD dashboard. Please retry.');
            showToast("Failed to sync dashboard", "error");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchDashboard();
    }, []);

    if (loading) return <DashboardSkeleton />;
    if (error) {
        return (
            <div className="flex items-center justify-center h-[calc(100vh-56px)] bg-page">
                <div className="flex flex-col items-center gap-3 text-center">
                    <AlertTriangle size={22} className="text-error" />
                    <p className="text-[13px] text-error">{error}</p>
                    <button type="button" onClick={fetchDashboard} className="btn btn-primary">
                        Retry
                    </button>
                </div>
            </div>
        );
    }
    if (!data) return null;

    const kpi = (re) => data.kpis.find((k) => re.test(String(k.label)));
    const revenue = kpi(/revenue/i);
    const paid = kpi(/paid/i);
    const pending = kpi(/pending/i);
    const win = kpi(/win/i);
    const clients = kpi(/client/i);
    const leads = kpi(/lead/i);
    const stripItems = [
        revenue && { key: 'revenue', label: t('Revenue'), value: inr(revenue.value), hint: t('Total invoiced'), href: revenue.route || revenue.link },
        paid && { key: 'paid', label: t('Invoices paid'), value: paid.value, href: paid.route || paid.link },
        pending && { key: 'pending', label: t('Unpaid invoices'), value: pending.value, href: pending.route || pending.link },
        win && { key: 'win', label: t('Win rate'), value: win.value, hint: t('Of leads closed'), href: win.route || win.link },
        clients && { key: 'clients', label: t('Active clients'), value: clients.value, href: clients.route || clients.link },
    ].filter(Boolean);

    const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
    const attention = data.aiBrief.slice(0, 3);
    const stages = data.pipelineSummary.stageDistribution;
    const counts = data.financeSnapshot.counts;
    const invoiceTotal = (counts.paid || 0) + (counts.outstanding || 0) + (counts.overdue || 0);

    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Director</h1>
                    <p className="page-subtitle">{t('How the business is doing')}</p>
                </div>

                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => router.push('/md/employee-lookup')}
                        className="btn btn-secondary"
                    >
                        <UserSearch size={14} />
                        {t('Find employee')}
                    </button>
                    <button type="button" className="btn btn-secondary">
                        <Calendar size={14} />
                        {t('Last 30 days')}
                    </button>
                    <button
                        type="button"
                        onClick={() => window.location.reload()}
                        className="p-2 rounded-md text-muted hover:text-primary hover:bg-surface-elevated transition-colors"
                        aria-label="Refresh"
                    >
                        <RefreshCw size={16} />
                    </button>
                </div>
            </div>

            <div className="page-body space-y-5">
                <OnboardingChecklist />

                {attention.length > 0 && (
                    <DashPanel title={t('Needs your attention')}>
                        <ul className="divide-y divide-border-subtle">
                            {attention.map((item) => (
                                <li key={item.id}>
                                    <Link
                                        href={item.link || '#'}
                                        className="group flex flex-col gap-1 px-5 py-3 transition-colors hover:bg-surface-elevated sm:flex-row sm:items-center sm:gap-4 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                                    >
                                        <span className="hidden h-2 w-2 shrink-0 rounded-full sm:block" style={{ background: /risk|overdue/i.test(item.title) ? colors.status.bad : colors.status.warn }} aria-hidden="true" />
                                        <span className="shrink-0 text-[14px] font-medium text-primary sm:w-44">{t(ATTENTION_TITLES[item.title] || item.title)}</span>
                                        <span className="min-w-0 flex-1 text-[14px] text-secondary sm:truncate">{item.summary}</span>
                                        <ChevronRight size={14} className="shrink-0 text-border-strong group-hover:text-accent" aria-hidden="true" />
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </DashPanel>
                )}

                <StatementStrip title={t('Summary')} asOf={`${t('As of')} ${today}`} items={stripItems}>
                    <MissedCallsTile role="md" />
                </StatementStrip>

                <div className="grid grid-cols-12 gap-5">
                    <DashPanel
                        className="col-span-12 lg:col-span-8"
                        title={t('Revenue, last 7 days')}
                        actionHref="/md/sales"
                        actionLabel={t('Sales details')}
                        bodyClassName="flex flex-col"
                    >
                        <div className="px-3 pb-3 pt-4">
                            <MomentumChart data={data.salesMomentum.trend} height={260} />
                        </div>
                        {data.salesMomentum.outcomes.length > 0 && (
                            <div className="flex divide-x divide-border-subtle border-t border-border-subtle">
                                {data.salesMomentum.outcomes.map((outcome) => (
                                    <div key={outcome.stage} className="flex-1 px-5 py-3">
                                        <span className="text-[13px] text-muted">{outcome.stage}</span>
                                        <div className="text-[20px] font-semibold tabular-nums text-primary" style={{ fontStretch: '90%' }}>{outcome.count}</div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </DashPanel>

                    <DashPanel
                        className="col-span-12 lg:col-span-4"
                        title={t('Leads by stage')}
                        subtitle={leads ? `${leads.value} ${t('leads in the pipeline')}` : undefined}
                        actionHref="/md/leads"
                        actionLabel={t('All leads')}
                    >
                        <StageBars data={stages} emptyText={t('No leads yet. Add a lead to see it here.')} />
                    </DashPanel>
                </div>

                <div className="grid grid-cols-12 gap-5">
                    <DashPanel
                        className="col-span-12 md:col-span-6 xl:col-span-4"
                        title={t('Clients at risk')}
                        actionHref="/md/clients"
                        actionLabel={t('All clients')}
                    >
                        <div className="grid grid-cols-2 divide-x divide-border-subtle">
                            <div className="px-5 py-4">
                                <div className="text-[13px] text-muted">{t('At risk')}</div>
                                <div className="mt-1 text-[28px] font-semibold leading-none tabular-nums text-primary" style={{ fontStretch: '90%' }}>{data.clientSnapshot.status.risk}</div>
                            </div>
                            <div className="px-5 py-4">
                                <div className="text-[13px] text-muted">{t('Active clients')}</div>
                                <div className="mt-1 text-[28px] font-semibold leading-none tabular-nums text-primary" style={{ fontStretch: '90%' }}>{data.clientSnapshot.status.active}</div>
                            </div>
                        </div>
                        <div className="border-t border-border-subtle px-5 pb-3 pt-4">
                            <p className="mb-2 text-[13px] text-muted">{t('Clients added each month')}</p>
                            <RetentionChart data={data.clientSnapshot.growth} />
                        </div>
                    </DashPanel>

                    <DashPanel
                        className="col-span-12 md:col-span-6 xl:col-span-4"
                        title={t('Money in')}
                        subtitle={`${invoiceTotal} ${t('invoices')}`}
                        actionHref="/md/invoices"
                        actionLabel={t('All invoices')}
                    >
                        {invoiceTotal > 0 && (
                            <div className="px-5 pt-4"><div className="flex h-2 gap-0.5" role="img" aria-label={`${counts.paid} ${t('Paid')}, ${counts.outstanding} ${t('Waiting for payment')}, ${counts.overdue} ${t('Overdue')}`}>
                                {[['paid', colors.status.good], ['outstanding', colors.status.warn], ['overdue', colors.status.bad]].map(([k, c]) => (
                                    counts[k] > 0 ? <div key={k} className="h-full rounded-[4px]" style={{ flex: counts[k], background: c }} /> : null
                                ))}
                            </div></div>
                        )}
                        <ul className="divide-y divide-border-subtle pt-2">
                            <MoneyRow label={t('Paid')} value={counts.paid} color={colors.status.good} />
                            <MoneyRow label={t('Waiting for payment')} value={counts.outstanding} color={colors.status.warn} />
                            <MoneyRow label={t('Overdue')} value={counts.overdue} color={colors.status.bad} bad />
                        </ul>
                    </DashPanel>

                    <DashPanel
                        className="col-span-12 xl:col-span-4"
                        title={t('How the team is moving')}
                        actionHref="/md/sales"
                        actionLabel={t('Sales details')}
                    >
                        {data.trendWatchlist.length === 0 ? (
                            <p className="px-5 py-8 text-[13px] text-muted">{t('Nothing to compare yet. Figures appear after a few days of activity.')}</p>
                        ) : (
                            <ul className="divide-y divide-border-subtle">
                                {data.trendWatchlist.map((trend) => (
                                    <li key={trend.name} className="flex items-center justify-between px-5 py-3.5">
                                        <span className="text-[14px] text-primary">{t(TREND_NAMES[trend.name] || trend.name)}</span>
                                        <span className={`text-[15px] font-medium tabular-nums ${trend.trend === 'up' ? 'text-success' : trend.trend === 'down' ? 'text-error' : 'text-muted'}`}>
                                            {trend.delta}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </DashPanel>
                </div>
            </div>
        </div>
    );
}

const ATTENTION_TITLES = {
    'Revenue Risk': 'Overdue invoices',
    'Pipeline Stagnation': 'Stuck deals',
};

const TREND_NAMES = {
    'Lead Velocity': 'New leads',
    'SLA Adherence': 'Follow-ups done on time',
};

function MoneyRow({ label, value, color, bad }) {
    return (
        <li className="flex items-center justify-between px-5 py-3.5">
            <span className="inline-flex items-center gap-3 text-[14px] text-primary">
                <span className="h-2 w-2 rounded-full" style={{ background: color }} aria-hidden="true" />
                {label}
            </span>
            <span className={`text-[15px] font-medium tabular-nums ${bad && value > 0 ? 'text-error' : 'text-primary'}`}>{value}</span>
        </li>
    );
}

function DashboardSkeleton() {
    return (
        <div className="min-h-screen bg-page">
            <div className="page-header">
                <div className="space-y-2">
                    <Skeleton className="h-7 w-48" />
                    <Skeleton className="h-4 w-32 opacity-60" />
                </div>
            </div>
            <div className="page-body space-y-5">
                <Skeleton className="h-[120px] w-full rounded-[10px]" />
                <div className="grid grid-cols-12 gap-5">
                    <Skeleton className="col-span-12 lg:col-span-8 h-[340px] rounded-[10px]" />
                    <Skeleton className="col-span-12 lg:col-span-4 h-[340px] rounded-[10px]" />
                </div>
            </div>
        </div>
    );
}
