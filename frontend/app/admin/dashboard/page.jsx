'use client';

import { useState, useEffect } from 'react';
import api from '@/services/api';
import MissedCallsTile from '@/components/calls/MissedCallsTile';
import Link from 'next/link';
import { CheckCircle, ChevronRight } from 'lucide-react';
import { useT } from '@/contexts/LocaleContext';
import StatementStrip from '@/components/dashboard/StatementStrip';
import TodayStrip from '@/components/dashboard/TodayStrip';
import DashPanel from '@/components/dashboard/DashPanel';

export default function AdminDashboard() {
    const t = useT();
    const [loading, setLoading] = useState(true);
    const [data, setData] = useState(null);
    const [error, setError] = useState(null);

    useEffect(() => {
        const fetchDashboardData = async () => {
            try {
                setLoading(true);
                setError(null);
                const response = await api.get('/admin/dashboard/stats');
                const stats = response.data;

                // Transform API response to dashboard format
                const dashData = {
                    stats: stats.stats || [],
                    actionRequired: stats.action_required || [],
                    recentActivity: (stats.recent_activity || []).map((item, idx) => ({
                        id: item.id || idx + 1,
                        action: item.action,
                        entity: item.entity,
                        time: item.time
                    }))
                };
                setData(dashData);
            } catch (err) {
                console.error('Failed to fetch dashboard data:', err);
                setError('Failed to load dashboard data. Please retry.');
                setData(null);
            } finally {
                setLoading(false);
            }
        };

        fetchDashboardData();
    }, []);

    if (loading) return <DashboardSkeleton />;

    if (error) {
        return (
            <div className="flex h-[calc(100vh-56px)] items-center justify-center bg-page">
                <div className="flex flex-col items-center gap-3">
                    <div className="text-[13px] text-error">{error}</div>
                    <button
                        type="button"
                        onClick={() => window.location.reload()}
                        className="btn btn-primary"
                    >
                        Retry
                    </button>
                </div>
            </div>
        );
    }

    const stripItems = data.stats.map((stat) => ({
        key: stat.id,
        label: t(STAT_LABELS[stat.label] || stat.label),
        value: stat.value,
        href: stat.route,
    }));

    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Admin</h1>
                    <p className="page-subtitle">{t('Staff, teams and things waiting for you')}</p>
                </div>
            </div>

            <div className="page-body space-y-5">
                <StatementStrip title={t('Summary')} items={stripItems}>
                    <MissedCallsTile role="admin" />
                </StatementStrip>

                <TodayStrip links={{ calls: '/admin/calls' }} />

                <div className="grid grid-cols-12 items-start gap-5">
                    <DashPanel className="col-span-12 lg:col-span-5" title={t('Waiting for you')}>
                        {data.actionRequired.length === 0 ? (
                            <div className="px-6 py-10 text-center">
                                <CheckCircle className="mx-auto mb-3 text-success" size={22} strokeWidth={1.75} />
                                <h3 className="text-[15px] font-medium text-primary">{t('Nothing waiting right now')}</h3>
                                <p className="mx-auto mt-1 max-w-xs text-[14px] text-muted">
                                    {t('New invites and transfer requests will show up here.')}
                                </p>
                                <Link href="/admin/users" className="btn btn-secondary mt-4">{t('Invite a user')}</Link>
                            </div>
                        ) : (
                            <ul className="divide-y divide-border-subtle">
                                {data.actionRequired.map((item) => (
                                    <li key={item.id}>
                                        <Link
                                            href={item.link}
                                            className="group flex min-h-[52px] items-center gap-3 px-5 transition-colors hover:bg-surface-elevated focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                                        >
                                            <span className={`h-2 w-2 shrink-0 rounded-full ${item.type === 'invite' ? 'bg-accent' : item.type === 'reassign' ? 'bg-brass' : 'bg-error'}`} aria-hidden="true" />
                                            <span className="min-w-0 flex-1 truncate text-[14px] text-primary">{item.title}</span>
                                            <ChevronRight size={14} className="shrink-0 text-border-strong group-hover:text-accent" aria-hidden="true" />
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </DashPanel>

                    <DashPanel
                        className="col-span-12 lg:col-span-7"
                        title={t('Recent activity')}
                        actionHref="/admin/audit"
                        actionLabel={t('Full history')}
                    >
                        {data.recentActivity.length === 0 ? (
                            <p className="px-5 py-10 text-[14px] text-muted">{t('No activity yet. Changes made by your team will be listed here.')}</p>
                        ) : (
                            <ul className="max-h-[420px] divide-y divide-border-subtle overflow-y-auto">
                                {data.recentActivity.map((item) => (
                                    <li key={item.id} className="flex min-h-[48px] items-center justify-between gap-4 px-5">
                                        <span className="min-w-0 truncate text-[14px] text-primary">{describeActivity(item)}</span>
                                        <span className="shrink-0 text-[13px] tabular-nums text-muted">{item.time}</span>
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

const STAT_LABELS = {
    'Total Staff': 'Staff',
    'Pending Invites': 'Invites waiting',
    'Active Teams': 'Teams',
    'Transfer Requests': 'Transfer requests',
};

// "status_changed" on "lead" -> "Lead status changed"
function describeActivity({ action, entity }) {
    const what = String(action || '').replace(/_/g, ' ').trim();
    const who = String(entity || '').replace(/_/g, ' ').trim();
    const text = [who, what].filter(Boolean).join(' ');
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}

function DashboardSkeleton() {
    return (
        <div className="min-h-screen bg-page">
            <div className="page-header">
                <div className="space-y-2">
                    <div className="h-7 w-28 rounded bg-surface-elevated" />
                    <div className="h-4 w-48 rounded bg-surface-elevated" />
                </div>
            </div>
            <div className="page-body animate-pulse space-y-5">
                <div className="h-[120px] rounded-[10px] border border-border bg-surface" />
                <div className="grid grid-cols-12 gap-5">
                    <div className="col-span-12 h-64 rounded-[10px] border border-border bg-surface lg:col-span-5" />
                    <div className="col-span-12 h-64 rounded-[10px] border border-border bg-surface lg:col-span-7" />
                </div>
            </div>
        </div>
    );
}
