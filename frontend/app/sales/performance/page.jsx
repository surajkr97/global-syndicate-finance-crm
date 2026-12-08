'use client';

import { useState, useEffect } from 'react';
import api from '../../../services/api';
import PerformanceView from '../../../components/shared/PerformanceView';
import { inr } from '../../../components/dashboard/format';
import { useT } from '../../../contexts/LocaleContext';
import PageHead, { LoadingBlock } from '../../../components/insights/PageHead';

export default function PerformancePage() {
    const t = useT();
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchPerformance = async () => {
            try {
                setLoading(true);
                const res = await api.get('/leads/dashboard');
                const apiData = res.data;

                const performanceSnapshot = {
                    header: {
                        title: 'My performance',
                        subtitle: 'How your work is going'
                    },
                    leadsMetrics: [
                        { label: 'All leads', value: apiData.metrics.total_leads, icon: 'Users', color: 'blue' },
                        { label: 'Share of leads won', value: `${apiData.metrics.conversion_rate}%`, icon: 'Target', color: 'emerald' },
                        { label: 'Revenue brought in', value: inr(apiData.metrics.my_revenue), icon: 'TrendingUp', color: 'blue' }
                    ],
                    taskStatus: {
                        title: 'Tasks',
                        completed: apiData.task_metrics.completed,
                        inProgress: apiData.task_metrics.in_progress,
                        overdue: apiData.task_metrics.overdue
                    },
                    activity: {
                        title: 'Recent activity',
                        section1: {
                            title: 'This week',
                            items: [
                                { label: 'New leads', value: apiData.activity.new_leads_this_week },
                                { label: 'Tasks done', value: apiData.activity.tasks_done_this_week },
                                { label: 'Orders made', value: apiData.metrics.my_orders }
                            ]
                        },
                        section2: {
                            title: 'Leads going cold',
                            items: [
                                { label: 'No contact for 14 days or more', value: apiData.metrics.stalled_leads }
                            ]
                        }
                    },
                    footer: { text: `As of ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` }
                };

                setData(performanceSnapshot);
            } catch (err) {
                console.error("Failed to fetch performance data", err);
            } finally {
                setLoading(false);
            }
        };
        fetchPerformance();
    }, []);

    if (loading) return <div className="min-h-[calc(100vh-56px)] bg-page"><PageHead title={t('My performance')} subtitle={t('How your work is going')} /><LoadingBlock rows={3} /></div>;

    return <PerformanceView data={data} />;
}
