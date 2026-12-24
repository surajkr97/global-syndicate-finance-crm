'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { format, parseISO } from 'date-fns';
import api from '../../../services/api';
import { Plus, CheckCircle, ChevronRight } from 'lucide-react';
import { useT } from '../../../contexts/LocaleContext';
import StatementStrip from '../../../components/dashboard/StatementStrip';
import DashPanel from '../../../components/dashboard/DashPanel';
import OnboardingChecklist from '../../../components/onboarding/OnboardingChecklist';
import TodayStrip from '../../../components/dashboard/TodayStrip';

function formatDue(value) {
    if (!value) return '';
    try {
        return format(parseISO(value), 'd MMM, h:mm a');
    } catch {
        return value;
    }
}

export default function Dashboard() {
  const t = useT();
  const [totalLeads, setTotalLeads] = useState(0);
  const [files, setFiles] = useState(null);
  const [priorityTasks, setPriorityTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const fetchDashboardData = async () => {
    try {
      setLoading(true);
      setError(null);
      const [res, summary] = await Promise.all([api.get('/leads/dashboard'), api.get('/deals/summary')]);
      setTotalLeads(res.data.metrics.total_leads);
      setFiles(summary.data);
      setPriorityTasks(res.data.priority_tasks);
    } catch (error) {
      console.error('Dashboard fetch failed:', error);
      setError('Unable to load sales dashboard. Please try again.');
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
                    <button
                        onClick={fetchDashboardData}
                        className="btn btn-primary"
                    >
            Retry
          </button>
        </div>
      </div>
    );
  }

    const overdueCount = priorityTasks.filter((task) => task.statusReason === 'OVERDUE').length;
    const dueTodayCount = priorityTasks.length - overdueCount;
    const taskSummary = priorityTasks.length === 0
        ? undefined
        : [
            overdueCount > 0 ? `${overdueCount} ${t('overdue')}` : null,
            dueTodayCount > 0 ? `${dueTodayCount} ${t('due today')}` : null,
        ].filter(Boolean).join(', ');

    const figures = [
        { key: 'open', label: t('My open files'), value: files?.open_files ?? 0, href: '/sales/deals' },
        { key: 'leads', label: t('Total leads'), value: totalLeads, href: '/sales/leads' },
        { key: 'won', label: t('Files won'), value: files?.files_won ?? 0 },
        { key: 'lost', label: t('Files lost'), value: files?.files_lost ?? 0 },
        { key: 'stuck', label: t('Stuck files'), hint: t('No activity for 7 days'), value: files?.stuck_files ?? 0, tone: files?.stuck_files ? 'error' : undefined, href: '/sales/deals' },
        { key: 'meetings', label: t('Meetings today'), value: files?.meetings_today ?? 0, href: '/sales/appointments' },
    ];

    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
            <div className="page-header">
                <div>
                    <h1 className="page-title">{t('Sales')}</h1>
                    <p className="page-subtitle">{t('What needs attention today')}</p>
                </div>
                <div className="flex items-center gap-2">
                    <Link href="/sales/leads" className="btn btn-secondary">
                        {t('View leads')}
                    </Link>
                    <Link href="/sales/leads?action=new" className="btn btn-primary">
                        <Plus size={14} strokeWidth={2.25} />
                        {t('New lead')}
                    </Link>
                </div>
            </div>

            <div className="page-body space-y-5">
                <OnboardingChecklist />

                <TodayStrip links={{ calls: '/sales/calls', email: '/sales/email', leads: '/sales/leads', files: '/sales/deals', followUps: '/sales/follow-ups' }} />

                <div className="grid grid-cols-12 items-start gap-5">
                    <DashPanel
                        className="col-span-12 lg:col-span-7 xl:col-span-8"
                        title={t("Today's follow-ups")}
                        subtitle={taskSummary}
                    >
                        {priorityTasks.length === 0 ? (
                            <div className="px-6 py-14 text-center">
                                <CheckCircle className="mx-auto mb-3 text-success" size={22} strokeWidth={1.75} />
                                <h3 className="text-[15px] font-medium text-primary">You're caught up</h3>
                                <p className="mx-auto mt-1 max-w-sm text-[14px] text-muted">
                                    {t('Nothing is overdue or due today. Open your leads to plan the next calls.')}
                                </p>
                                <Link href="/sales/leads" className="btn btn-secondary mt-4">{t('View leads')}</Link>
                            </div>
                        ) : (
                            <ul className="divide-y divide-border-subtle">
                                {priorityTasks.map((task) => (
                                    <li key={task.id}>
                                        <Link
                                            href="/sales/tasks"
                                            className="group flex min-h-[60px] items-center gap-4 px-5 py-3 transition-colors hover:bg-surface-elevated focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                                        >
                                            <span className={`badge w-[84px] shrink-0 justify-center ${task.statusReason === 'OVERDUE' ? 'badge-error' : 'badge-warning'}`}>
                                                {task.statusReason === 'OVERDUE' ? t('Overdue') : t('Due today')}
                                            </span>
                                            <h3 className="min-w-0 flex-1 truncate text-[15px] font-medium text-primary">
                                                {task.title}
                                            </h3>
                                            <span className="shrink-0 text-[13px] tabular-nums text-muted">
                                                {formatDue(task.dueDate)}
                                            </span>
                                            <ChevronRight size={14} className="shrink-0 text-border-strong group-hover:text-accent" aria-hidden="true" />
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <div className="border-t border-border-subtle px-5 py-3">
                            <Link href="/sales/tasks" className="text-[13px] font-medium text-accent hover:text-accent-hover">
                                {t('See all tasks')}
                            </Link>
                        </div>
                    </DashPanel>

                    <div className="col-span-12 lg:col-span-5 xl:col-span-4">
                        <StatementStrip title={t('Summary')} items={figures} columns="single" />
                    </div>
                </div>
            </div>
        </div>
    );
}
