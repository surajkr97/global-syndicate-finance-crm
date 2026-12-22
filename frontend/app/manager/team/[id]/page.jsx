'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import api from '../../../../services/api';
import { useT } from '../../../../contexts/LocaleContext';
import StatementStrip from '../../../../components/dashboard/StatementStrip';
import { PageMessage, LoadingBlock } from '../../../../components/insights/PageHead';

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
    const files = metrics.files || { open: 0, won: 0, lost: 0 };
    const leadShare = (n) => (metrics.leads.total ? (n / metrics.leads.total) * 100 : 0);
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
                        { key: 'open', label: t('Open files'), value: files.open },
                        { key: 'leads', label: t('Leads'), value: metrics.leads.total },
                        { key: 'won', label: t('Files won'), value: files.won },
                        { key: 'lost', label: t('Files lost'), value: files.lost },
                    ]}
                />

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                    <section className="panel">
                        <div className="panel-head"><h2 className="text-[15px] font-semibold text-primary">{t('Leads')}</h2></div>
                        <div className="px-5 pt-4">
                            <div className="flex h-2 overflow-hidden rounded-full bg-surface-elevated" role="img" aria-label={t('Leads won and lost')}>
                                <div className="h-full bg-success" style={{ width: `${leadShare(metrics.leads.converted)}%` }} />
                                <div className="h-full bg-border-strong" style={{ width: `${leadShare(metrics.leads.lost)}%` }} />
                            </div>
                        </div>
                        <Lines items={[
                            [t('Assigned to this person'), metrics.leads.total],
                            [t('Became clients'), metrics.leads.converted],
                            [t('Dropped or lost'), metrics.leads.lost],
                        ]} />
                    </section>

                    <section className="panel">
                        <div className="panel-head"><h2 className="text-[15px] font-semibold text-primary">{t('Loan files')}</h2></div>
                        <Lines items={[
                            [t('Open'), files.open, true],
                            [t('Won'), files.won],
                            [t('Lost'), files.lost],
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

                <p className="text-[13px] text-muted">{t('Figures come from this person’s leads and loan files in this team.')}</p>
            </div>
        </div>
    );
}
