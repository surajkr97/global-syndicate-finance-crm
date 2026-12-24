'use client';

import { useState, useEffect } from 'react';
import api from '../../../services/api';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
    AlertTriangle,
    ChevronRight,
    RefreshCw,
    UserSearch,
} from 'lucide-react';
import { useChartColors } from '../../../components/dashboard/chartTheme';

import { useNotification } from '../../../contexts/NotificationContext';
import { useT } from '../../../contexts/LocaleContext';
import StatementStrip from '../../../components/dashboard/StatementStrip';
import TodayStrip from '../../../components/dashboard/TodayStrip';
import DashPanel from '../../../components/dashboard/DashPanel';
import StageBars from '../../../components/dashboard/StageBars';
import MissedCallsTile from '../../../components/calls/MissedCallsTile';
import OnboardingChecklist from '../../../components/onboarding/OnboardingChecklist';
import Skeleton from '../../../components/shared/Skeleton';

export default function MDDashboard() {
    const router = useRouter();
    const t = useT();
    const colors = useChartColors();
    const { showToast } = useNotification();
    const [data, setData] = useState(null);
    const [files, setFiles] = useState(null);
    const [loading, setLoading] = useState(true);

    const [error, setError] = useState(null);

    const fetchDashboard = async () => {
        try {
            setLoading(true);
            const [res, summary] = await Promise.all([api.get('/md/dashboard'), api.get('/deals/summary')]);
            const baseData = res.data;
            setData({
                kpis: baseData.kpis || [],
                aiBrief: baseData.aiBrief || [],
                leadOutcomes: baseData.leadOutcomes || { active: 0, converted: 0, lost: 0 },
                teamMoving: baseData.teamMoving || { new_leads_this_week: 0, new_leads_last_week: 0, overdue_follow_ups: 0 },
            });
            setFiles(summary.data);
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

    const clients = data.kpis.find((k) => /client/i.test(String(k.label)));
    const stripItems = [
        { key: 'open', label: t('Open files'), hint: t('Loan files in progress'), value: files?.open_files ?? 0, href: '/md/deals' },
        { key: 'clients', label: t('Active clients'), value: clients?.value ?? 0, href: '/md/clients' },
        { key: 'won', label: t('Files won'), value: files?.files_won ?? 0 },
        { key: 'lost', label: t('Files lost'), value: files?.files_lost ?? 0 },
    ];

    const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
    const attention = data.aiBrief.slice(0, 3);
    const fileStages = (files?.by_stage || []).map((s) => ({
        stage: s.stage_type === 'won' ? `${t('Closed')} · ${t('Won')}` : s.stage_type === 'lost' ? `${t('Closed')} · ${t('Lost')}` : s.name,
        count: s.count,
    }));
    const outcomes = data.leadOutcomes;
    const leadRows = [
        { stage: t('Active'), count: outcomes.active },
        { stage: t('Converted'), count: outcomes.converted },
        { stage: t('Lost'), count: outcomes.lost },
    ];
    const moving = data.teamMoving;

    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
            <div className="page-header">
                <div>
                    <h1 className="page-title">{t('Director')}</h1>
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
                    <button
                        type="button"
                        onClick={() => window.location.reload()}
                        className="p-2 rounded-md text-muted hover:text-primary hover:bg-surface-elevated transition-colors"
                        aria-label={t('Refresh')}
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
                                        <span className="hidden h-2 w-2 shrink-0 rounded-full sm:block" style={{ background: item.title === 'All Clear' ? colors.status.good : colors.status.warn }} aria-hidden="true" />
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

                <TodayStrip links={{ calls: '/md/calls', leads: '/md/leads', files: '/md/deals' }} />

                <div className="grid grid-cols-12 gap-5">
                    <DashPanel
                        className="col-span-12 lg:col-span-8"
                        title={t('Files by stage')}
                        subtitle={`${files?.open_files ?? 0} ${t('open files')}`}
                        actionHref="/md/deals"
                        actionLabel={t('Loan files')}
                    >
                        <StageBars data={fileStages} labelWidth="w-56" emptyText={t('No files yet. Open one from a lead.')} />
                    </DashPanel>

                    <div className="col-span-12 space-y-5 lg:col-span-4">
                        <DashPanel
                            title={t('Leads')}
                            actionHref="/md/leads"
                            actionLabel={t('All leads')}
                        >
                            <StageBars data={leadRows} emptyText={t('No leads yet. Add a lead to see it here.')} />
                        </DashPanel>

                        <DashPanel
                            title={t('How the team is moving')}
                            actionHref="/md/sales"
                            actionLabel={t('Sales details')}
                        >
                            <ul className="divide-y divide-border-subtle">
                                <li className="flex items-center justify-between gap-4 px-5 py-3.5">
                                    <span className="text-[14px] text-primary">{t('New leads')}</span>
                                    <span className="text-[14px] tabular-nums text-secondary">
                                        {moving.new_leads_this_week} {t('this week')} · {moving.new_leads_last_week} {t('last week')}
                                    </span>
                                </li>
                                <li className="flex items-center justify-between gap-4 px-5 py-3.5">
                                    <span className="text-[14px] text-primary">{t('Overdue follow-ups')}</span>
                                    <span className={`text-[15px] font-medium tabular-nums ${moving.overdue_follow_ups > 0 ? 'text-error' : 'text-primary'}`}>
                                        {moving.overdue_follow_ups}
                                    </span>
                                </li>
                            </ul>
                        </DashPanel>
                    </div>
                </div>
            </div>
        </div>
    );
}

const ATTENTION_TITLES = {
    'All Clear': 'All clear',
};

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
