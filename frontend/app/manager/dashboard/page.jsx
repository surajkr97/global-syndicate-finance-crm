'use client';

/**
 * MANAGER DASHBOARD — team overview (same console chrome as Admin)
 */

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { parseTaskDueDate } from '../../../lib/taskDue';
import api from '../../../services/api';
import { Plus, CheckCircle, ChevronRight } from 'lucide-react';
import { useT } from '../../../contexts/LocaleContext';
import StatementStrip from '../../../components/dashboard/StatementStrip';
import DashPanel from '../../../components/dashboard/DashPanel';
import { inr } from '../../../components/dashboard/format';
import MissedCallsTile from '../../../components/calls/MissedCallsTile';
import OnboardingChecklist from '../../../components/onboarding/OnboardingChecklist';

export default function ManagerDashboard() {
    const t = useT();
    const [metrics, setMetrics] = useState({
        totalLeads: 0,
        closedLeads: 0,
        conversionRate: 0,
        totalRevenue: 0,
        paidRevenue: 0,
        outstandingRevenue: 0,
    });
    const [priorityTasks, setPriorityTasks] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [canAddLead, setCanAddLead] = useState(true);

    useEffect(() => {
        fetchDashboardData();
    }, []);

    const fetchDashboardData = async () => {
        try {
            setError(null);
            const [response, invoicesRes] = await Promise.all([
                api.get('/manager/dashboard'),
                api.get('/invoices').catch(() => ({ data: [] })),
            ]);
            const data = response.data;
            const invoices = invoicesRes.data?.items ?? invoicesRes.data ?? [];

            const totalRev = invoices.reduce((s, i) => s + (i.total || 0), 0);
            const paidRev = invoices
                .filter((i) => i.status === 'Paid')
                .reduce((s, i) => s + (i.total || 0), 0);

            setMetrics({
                totalLeads: data.metrics.total_team_leads,
                closedLeads: data.metrics.closed_deals,
                conversionRate: data.metrics.team_conversion_rate,
                totalRevenue: totalRev,
                paidRevenue: paidRev,
                outstandingRevenue: totalRev - paidRev,
            });
            setPriorityTasks(data.priority_tasks || []);
        } catch (err) {
            console.error('Dashboard fetch failed:', err);
            setError('Unable to load manager dashboard. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center h-[calc(100vh-56px)] bg-page">
                <div className="text-[13px] text-muted animate-pulse">Loading dashboard…</div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="flex items-center justify-center h-[calc(100vh-56px)] bg-page">
                <div className="flex flex-col items-center gap-3">
                    <div className="text-[13px] text-error">{error}</div>
                    <button type="button" onClick={fetchDashboardData} className="btn btn-primary">
                        Retry
                    </button>
                </div>
            </div>
        );
    }

    const stats = [
        {
            key: 'revenue',
            label: t('Team revenue'),
            value: inr(metrics.totalRevenue),
            hint: metrics.totalRevenue > 0
                ? `${inr(metrics.paidRevenue)} ${t('paid')}, ${inr(metrics.outstandingRevenue)} ${t('still to collect')}`
                : t('No invoices yet'),
            href: '/manager/invoices',
        },
        { key: 'leads', label: t('Team leads'), value: String(metrics.totalLeads), href: '/manager/leads' },
        { key: 'closed', label: t('Closed deals'), value: String(metrics.closedLeads), href: '/manager/deals' },
        { key: 'win', label: t('Conversion rate'), value: `${metrics.conversionRate}%`, hint: t('Won out of all leads'), href: '/manager/reports' },
    ];

    const overdueCount = priorityTasks.filter((task) => task.statusReason === 'OVERDUE').length;

    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Team</h1>
                    <p className="page-subtitle">{t('Your team at a glance')}</p>
                </div>
                <div className="flex items-center gap-2">
                    <Link href="/manager/leads" className="btn btn-secondary">
                        Team leads
                    </Link>
                    {canAddLead && (
                        <Link href="/manager/leads?action=new" className="btn btn-primary">
                            <Plus size={14} strokeWidth={2.25} />
                            Add lead
                        </Link>
                    )}
                </div>
            </div>

            <div className="page-body space-y-5">
                <OnboardingChecklist />

                <div className="grid grid-cols-12 items-start gap-5">
                    <DashPanel
                        className="col-span-12 lg:col-span-8"
                        title={t('Team follow-ups')}
                        subtitle={priorityTasks.length > 0 ? [overdueCount > 0 ? `${overdueCount} ${t('overdue')}` : null, priorityTasks.length - overdueCount > 0 ? `${priorityTasks.length - overdueCount} ${t('due today')}` : null].filter(Boolean).join(', ') : undefined}
                    >
                        {priorityTasks.length === 0 ? (
                            <div className="px-6 py-14 text-center">
                                <CheckCircle className="mx-auto mb-3 text-success" size={22} strokeWidth={1.75} />
                                <h3 className="text-[15px] font-medium text-primary">Team is caught up</h3>
                                <p className="mx-auto mt-1 max-w-sm text-[14px] text-muted">
                                    {t('No overdue team tasks. Check the team board to see who is working on what.')}
                                </p>
                                <Link href="/manager/team" className="btn btn-secondary mt-4">{t('Open team board')}</Link>
                            </div>
                        ) : (
                            <ul className="divide-y divide-border-subtle">
                                {priorityTasks.map((task) => {
                                    const due = task.dueDate ? parseTaskDueDate(task.dueDate) : null;
                                    return (
                                        <li key={task.id}>
                                            <Link
                                                href="/manager/tasks"
                                                className="group flex min-h-[60px] items-center gap-4 px-5 py-3 transition-colors hover:bg-surface-elevated focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                                            >
                                                <span className={`badge w-[84px] shrink-0 justify-center ${task.statusReason === 'OVERDUE' ? 'badge-error' : 'badge-warning'}`}>
                                                    {task.statusReason === 'OVERDUE' ? 'Overdue' : t('Due today')}
                                                </span>
                                                <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-primary">{task.title}</span>
                                                {task.dueDate && (
                                                    <span className="shrink-0 text-[13px] tabular-nums text-muted">
                                                        {due ? format(due, 'd MMM') : task.dueDate}
                                                    </span>
                                                )}
                                                <ChevronRight size={14} className="shrink-0 text-border-strong group-hover:text-accent" aria-hidden="true" />
                                            </Link>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                        <div className="border-t border-border-subtle px-5 py-3">
                            <Link href="/manager/tasks" className="text-[13px] font-medium text-accent hover:text-accent-hover">
                                Team tasks
                            </Link>
                        </div>
                    </DashPanel>

                    <DashPanel className="col-span-12 lg:col-span-4" title={t('Go to')}>
                        <ul className="divide-y divide-border-subtle">
                            {[
                                { label: 'Unassigned pool', href: '/manager/leads/unassigned' },
                                { label: 'Team board', href: '/manager/team' },
                                { label: 'Deals', href: '/manager/deals' },
                                { label: 'Reports', href: '/manager/reports' },
                            ].map((item) => (
                                <li key={item.href}>
                                    <Link
                                        href={item.href}
                                        className="group flex min-h-[52px] items-center justify-between px-5 transition-colors hover:bg-surface-elevated focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                                    >
                                        <span className="text-[14px] text-primary">{item.label}</span>
                                        <ChevronRight size={14} className="text-border-strong group-hover:text-accent" aria-hidden="true" />
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </DashPanel>
                </div>

                <StatementStrip title={t('Summary')} items={stats}>
                    <MissedCallsTile role="manager" />
                </StatementStrip>
            </div>
        </div>
    );
}
