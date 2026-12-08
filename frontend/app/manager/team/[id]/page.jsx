'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import api from '../../../../services/api';
import { useT } from '../../../../contexts/LocaleContext';
import StatementStrip from '../../../../components/dashboard/StatementStrip';
import { PageMessage, LoadingBlock } from '../../../../components/insights/PageHead';
import { inr } from '../../../../components/dashboard/format';

function Lines({ items }) {
    return (
        <dl className="divide-y divide-border-subtle">
            {items.map(([label, value, strong]) => (
                <div key={label} className="flex items-baseline justify-between gap-4 px-5 py-3 text-[14px]">
                    <dt className="text-secondary">{label}</dt>
                    <dd className={`tabular-nums ${strong ? 'text-[18px] font-semibold text-primary' : 'font-medium text-primary'}`}>{value}</dd>
                </div>
            ))}
        </dl>
    );
}

export default function TeamMemberDetailPage() {
    const t = useT();
    const { id } = useParams();
    const router = useRouter();
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);

    const fetchPerformance = async () => {
        try {
            setLoading(true);
            const res = await api.get(`/manager/team/${id}/performance`);
            setData(res.data);
        } catch (err) {
            console.error("Failed to fetch performance", err);
            setData(null);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchPerformance();
    }, [id]);

    const back = (
        <button onClick={() => router.back()} className="-ml-1 mb-2 inline-flex items-center gap-1.5 rounded px-1 text-[13px] text-muted hover:text-primary">
            <ArrowLeft size={14} aria-hidden="true" /> {t('Back to team')}
        </button>
    );

    if (loading) {
        return <div className="min-h-[calc(100vh-56px)] bg-page"><div className="page-header"><div>{back}<h1 className="page-title">{t('Team member')}</h1></div></div><LoadingBlock rows={4} /></div>;
    }

    if (!data) {
        return (
            <div className="min-h-[calc(100vh-56px)] bg-page">
                <div className="page-header"><div>{back}<h1 className="page-title">{t('Team member')}</h1></div></div>
                <PageMessage title={t('Could not load this person')} body={t('Check your connection and try again.')} action={t('Try again')} onAction={fetchPerformance} />
            </div>
        );
    }

    const { member, metrics } = data;
    const paidShare = metrics.orders.total_value ? Math.round((metrics.orders.paid_value / metrics.orders.total_value) * 100) : 0;
    const joined = member.created_at ? new Date(member.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
            <div className="page-header">
                <div className="min-w-0">
                    {back}
                    <h1 className="page-title">{member.full_name}</h1>
                    <p className="page-subtitle">{member.email}, {t('joined')} {joined}</p>
                </div>
            </div>

            <div className="page-body space-y-5">
                <StatementStrip
                    title={t('Summary')}
                    items={[
                        { key: 'rev', label: t('Revenue brought in'), hint: `${paidShare}% ${t('already paid')}`, value: inr(metrics.orders.total_value) },
                        { key: 'conv', label: t('Share of leads won'), value: `${metrics.leads.conversion_rate}%` },
                        { key: 'orders', label: t('Orders'), value: metrics.orders.total_count },
                        { key: 'leads', label: t('Leads'), value: metrics.leads.total },
                    ]}
                />

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                    <section className="panel">
                        <div className="panel-head"><h2 className="text-[15px] font-semibold text-primary">{t('Leads')}</h2></div>
                        <div className="px-5 pt-4">
                            <div className="flex h-2 overflow-hidden rounded-full bg-surface-elevated" role="img" aria-label={t('Leads won and lost')}>
                                <div className="h-full bg-success" style={{ width: `${metrics.leads.conversion_rate || 0}%` }} />
                                <div className="h-full bg-border-strong" style={{ width: `${(metrics.leads.lost / metrics.leads.total * 100) || 0}%` }} />
                            </div>
                        </div>
                        <Lines items={[
                            [t('Assigned to this person'), metrics.leads.total],
                            [t('Became clients'), metrics.leads.converted],
                            [t('Dropped or lost'), metrics.leads.lost],
                        ]} />
                    </section>

                    <section className="panel">
                        <div className="panel-head"><h2 className="text-[15px] font-semibold text-primary">{t('Money')}</h2></div>
                        <div className="px-5 pt-4">
                            <div className="h-2 overflow-hidden rounded-full bg-surface-elevated" role="img" aria-label={t('Share of revenue already paid')}>
                                <div className="h-full bg-success" style={{ width: `${paidShare}%` }} />
                            </div>
                        </div>
                        <Lines items={[
                            [t('Total ordered'), inr(metrics.orders.total_value), true],
                            [t('Paid so far'), inr(metrics.orders.paid_value)],
                            [t('Still to be paid'), inr(Math.max(0, metrics.orders.total_value - metrics.orders.paid_value))],
                        ]} />
                    </section>

                    <section className="panel">
                        <div className="panel-head"><h2 className="text-[15px] font-semibold text-primary">{t('Tasks')}</h2></div>
                        <Lines items={[
                            [t('Completed'), metrics.tasks.completed, true],
                            [t('Follow-ups waiting'), metrics.tasks.pending, true],
                        ]} />
                    </section>
                </div>

                <p className="text-[13px] text-muted">{t('Figures come from verified invoices and leads that became clients.')}</p>
            </div>
        </div>
    );
}
