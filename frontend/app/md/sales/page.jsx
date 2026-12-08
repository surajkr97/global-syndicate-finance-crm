'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import api from '../../../services/api';
import { useT } from '../../../contexts/LocaleContext';
import MomentumChart from '../../../components/charts/MomentumChart';
import PipelineChart from '../../../components/charts/PipelineChart';
import StatementStrip from '../../../components/dashboard/StatementStrip';
import DashPanel from '../../../components/dashboard/DashPanel';
import Segmented from '../../../components/ui/Segmented';
import PageHead, { PageMessage, LoadingBlock } from '../../../components/insights/PageHead';

const TEAM_METRICS = [
    { id: 'won', label: 'Deals won' },
    { id: 'deals', label: 'All deals' },
    { id: 'rate', label: 'Share won' },
];

export default function MDSalesPage() {
    const t = useT();
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [teamMetric, setTeamMetric] = useState('won');

    const load = async () => {
        try {
            setLoading(true);
            setFailed(false);
            const res = await api.get('/md/sales');
            const apiData = res.data;
            setData({
                summary: apiData.summary || {},
                salesTrend: apiData.salesTrend || [],
                trendObservation: apiData.trendObservation,
                teams: (apiData.team_performance || []).map((tp) => ({
                    team: tp.team,
                    deals: tp.leads,
                    won: tp.won,
                    rate: tp.win_rate,
                })),
                insight: (apiData.aiInsights || [])[0],
            });
        } catch (err) {
            console.error("Failed to fetch MD sales", err);
            setFailed(true);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { load(); }, []);

    const title = t('Sales');
    const subtitle = t('Deals, wins and how each team is doing');

    if (loading) return <div className="min-h-[calc(100vh-56px)] bg-page"><PageHead title={title} subtitle={subtitle} /><LoadingBlock /></div>;
    if (failed || !data) {
        return <div className="min-h-[calc(100vh-56px)] bg-page"><PageHead title={title} /><PageMessage title={t('Sales could not be loaded')} body={t('Check your connection and try again.')} action={t('Try again')} onAction={load} /></div>;
    }

    const { summary, teams, insight } = data;
    const stages = [
        { label: t('All deals'), value: summary.total_deals || 0 },
        { label: t('Still open'), value: summary.active || 0 },
        { label: t('Won'), value: summary.won || 0 },
        { label: t('Lost'), value: summary.lost || 0 },
    ];
    const maxStage = Math.max(1, ...stages.map((s) => s.value));
    const metricLabel = t(TEAM_METRICS.find((m) => m.id === teamMetric).label);

    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
            <PageHead title={title} subtitle={subtitle} />

            <div className="page-body space-y-5">
                <StatementStrip
                    title={t('Summary')}
                    items={[
                        { key: 'deals', label: t('All deals'), value: summary.total_deals || 0, href: '/md/deals' },
                        { key: 'open', label: t('Still open'), value: summary.active || 0 },
                        { key: 'won', label: t('Won'), value: summary.won || 0 },
                        { key: 'rate', label: t('Won of closed deals'), value: `${summary.win_rate || 0}%` },
                    ]}
                />

                <div className="grid grid-cols-12 gap-5">
                    <DashPanel
                        className="col-span-12 lg:col-span-8"
                        title={t('Money from deals won, this week')}
                        subtitle={data.trendObservation}
                        bodyClassName="px-5 pb-5 pt-4"
                    >
                        <MomentumChart data={data.salesTrend} height={260} />
                    </DashPanel>

                    <DashPanel className="col-span-12 lg:col-span-4" title={t('Where deals stand')}>
                        <ul className="divide-y divide-border-subtle">
                            {stages.map((stage, i) => (
                                <li key={stage.label} className="px-5 py-3.5">
                                    <div className="flex items-baseline justify-between">
                                        <span className="text-[14px] text-primary">{stage.label}</span>
                                        <span className="text-[18px] font-semibold text-primary tabular-nums" style={{ fontStretch: '90%' }}>{stage.value}</span>
                                    </div>
                                    <div className="mt-2 h-1.5 rounded-full bg-surface-elevated" aria-hidden="true">
                                        <div
                                            className={`h-full rounded-full ${i === 2 ? 'bg-success' : i === 3 ? 'bg-error' : 'bg-accent'}`}
                                            style={{ width: `${(stage.value / maxStage) * 100}%` }}
                                        />
                                    </div>
                                </li>
                            ))}
                        </ul>
                    </DashPanel>
                </div>

                <section className="panel">
                    <div className="panel-head">
                        <h2 className="text-[15px] font-semibold text-primary">{t('Teams compared')}</h2>
                        <Segmented label={t('Compare teams by')} options={TEAM_METRICS.map((m) => ({ id: m.id, label: t(m.label) }))} value={teamMetric} onChange={setTeamMetric} />
                    </div>
                    {teams.length === 0 ? (
                        <p className="px-5 py-8 text-[14px] text-muted">{t('No teams have deals yet.')}</p>
                    ) : (
                        <>
                            <div className="px-5 pb-2 pt-4">
                                <PipelineChart data={teams} xDataKey="team" barDataKey={teamMetric} barName={metricLabel} height={180} />
                            </div>
                            <div className="overflow-x-auto border-t border-border-subtle">
                                <table className="w-full text-left text-[14px]">
                                    <thead>
                                        <tr className="border-b border-border bg-surface-elevated text-[13px] text-muted">
                                            <th className="h-10 pl-5 pr-3 font-normal">{t('Team')}</th>
                                            <th className="px-3 text-right font-normal">{t('All deals')}</th>
                                            <th className="px-3 text-right font-normal">{t('Won')}</th>
                                            <th className="pl-3 pr-5 text-right font-normal">{t('Share won')}</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border-subtle">
                                        {teams.map((team) => (
                                            <tr key={team.team} className="h-[52px]">
                                                <td className="pl-5 pr-3 text-primary">{team.team}</td>
                                                <td className="px-3 text-right text-secondary tabular-nums">{team.deals}</td>
                                                <td className="px-3 text-right text-secondary tabular-nums">{team.won}</td>
                                                <td className="pl-3 pr-5 text-right font-medium text-primary tabular-nums">{team.rate}%</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </>
                    )}
                </section>

                {insight && (
                    <section className="panel flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                        <div className="min-w-0">
                            <h2 className="text-[15px] font-semibold text-primary">{insight.title}</h2>
                            <p className="mt-0.5 text-[14px] text-secondary">
                                <span className="text-warning">{insight.tag}</span>
                                {(insight.evidence || []).map((ev) => `. ${ev}`).join('')}
                            </p>
                        </div>
                        <Link href={insight.link || '/md/monitoring'} className="btn btn-secondary">{t('See what needs attention')}</Link>
                    </section>
                )}
            </div>
        </div>
    );
}
