'use client';

import { useT } from '../../contexts/LocaleContext';
import StatementStrip from '../dashboard/StatementStrip';
import PageHead from '../insights/PageHead';

function Lines({ items }) {
    const t = useT();
    return (
        <dl className="divide-y divide-border-subtle">
            {items.map((item) => (
                <div key={item.label} className="flex items-baseline justify-between gap-4 px-5 py-3 text-[14px]">
                    <dt className="text-secondary">{t(item.label)}</dt>
                    <dd className={`text-[18px] font-semibold tabular-nums ${item.tone === 'error' ? 'text-error' : 'text-primary'}`} style={{ fontStretch: '90%' }}>{item.value ?? 0}</dd>
                </div>
            ))}
        </dl>
    );
}

export default function PerformanceView({ data, embedded = false }) {
    const t = useT();
    if (!data) {
        return (
            <div className="min-h-[calc(100vh-56px)] bg-page">
                <PageHead title={t('My performance')} />
                <div className="page-body">
                    <div className="panel mt-2 max-w-xl px-6 py-10 text-center">
                        <h2 className="text-[16px] font-semibold text-primary">{t('Performance could not be loaded')}</h2>
                        <p className="mt-1.5 text-[14px] text-muted">{t('Check your connection and refresh the page.')}</p>
                    </div>
                </div>
            </div>
        );
    }

    const { header, leadsMetrics = [], taskStatus, activity, footer } = data;

    return (
        <div className={embedded ? '' : 'min-h-[calc(100vh-56px)] bg-page pb-8'}>
            {!embedded && <PageHead title={t(header?.title || 'My performance')} subtitle={t(header?.subtitle || 'How your work is going')} />}

            <div className={embedded ? 'space-y-5' : 'page-body space-y-5'}>
                <StatementStrip
                    title={t('Summary')}
                    asOf={footer?.text}
                    items={leadsMetrics.map((m) => ({ key: m.label, label: t(m.label), value: m.value }))}
                />

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                    <section className="panel">
                        <div className="panel-head"><h2 className="text-[15px] font-semibold text-primary">{t(taskStatus?.title || 'Tasks')}</h2></div>
                        <Lines items={[
                            { label: 'Completed', value: taskStatus?.completed },
                            { label: 'In progress', value: taskStatus?.inProgress },
                            { label: 'Overdue', value: taskStatus?.overdue, tone: taskStatus?.overdue > 0 ? 'error' : undefined },
                        ]} />
                    </section>

                    <section className="panel">
                        <div className="panel-head"><h2 className="text-[15px] font-semibold text-primary">{t(activity?.title || 'Recent activity')}</h2></div>
                        {[activity?.section1, activity?.section2].filter(Boolean).map((section) => (
                            <div key={section.title} className="border-b border-border-subtle last:border-b-0">
                                <p className="px-5 pt-3 text-[13px] text-muted">{t(section.title)}</p>
                                <Lines items={section.items || []} />
                            </div>
                        ))}
                    </section>
                </div>
            </div>
        </div>
    );
}
