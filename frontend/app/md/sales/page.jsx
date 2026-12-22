'use client';

import { useState, useEffect } from 'react';
import api from '../../../services/api';
import { useT } from '../../../contexts/LocaleContext';
import PipelineChart from '../../../components/charts/PipelineChart';
import StatementStrip from '../../../components/dashboard/StatementStrip';
import Segmented from '../../../components/ui/Segmented';
import PageHead, { PageMessage, LoadingBlock } from '../../../components/insights/PageHead';

const TEAM_METRICS = [
    { id: 'won', label: 'Became clients' },
    { id: 'deals', label: 'All leads' },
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
                teams: (apiData.team_performance || []).map((tp) => ({
                    team: tp.team,
                    deals: tp.leads,
                    won: tp.won,
                })),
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
    const subtitle = t('Leads and how each team is doing');

    if (loading) return <div className="min-h-[calc(100vh-56px)] bg-page"><PageHead title={title} subtitle={subtitle} /><LoadingBlock /></div>;
    if (failed || !data) {
        return <div className="min-h-[calc(100vh-56px)] bg-page"><PageHead title={title} /><PageMessage title={t('Sales could not be loaded')} body={t('Check your connection and try again.')} action={t('Try again')} onAction={load} /></div>;
    }

    const { summary, teams } = data;
    const metricLabel = t(TEAM_METRICS.find((m) => m.id === teamMetric).label);

    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
            <PageHead title={title} subtitle={subtitle} />

            <div className="page-body space-y-5">
                <StatementStrip
                    title={t('Summary')}
                    items={[
                        { key: 'deals', label: t('All leads'), value: summary.total_deals || 0, href: '/md/leads' },
                        { key: 'open', label: t('Still open'), value: summary.active || 0 },
                        { key: 'won', label: t('Became clients'), value: summary.won || 0 },
                        { key: 'lost', label: t('Lost'), value: summary.lost || 0 },
                    ]}
                />

                <section className="panel">
                    <div className="panel-head">
                        <h2 className="text-[15px] font-semibold text-primary">{t('Teams compared')}</h2>
                        <Segmented label={t('Compare teams by')} options={TEAM_METRICS.map((m) => ({ id: m.id, label: t(m.label) }))} value={teamMetric} onChange={setTeamMetric} />
                    </div>
                    {teams.length === 0 ? (
                        <p className="px-5 py-8 text-[14px] text-muted">{t('No teams have leads yet.')}</p>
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
                                            <th className="px-3 text-right font-normal">{t('All leads')}</th>
                                            <th className="pl-3 pr-5 text-right font-normal">{t('Became clients')}</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border-subtle">
                                        {teams.map((team) => (
                                            <tr key={team.team} className="h-[52px]">
                                                <td className="pl-5 pr-3 text-primary">{team.team}</td>
                                                <td className="px-3 text-right text-secondary tabular-nums">{team.deals}</td>
                                                <td className="pl-3 pr-5 text-right text-secondary tabular-nums">{team.won}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </>
                    )}
                </section>

            </div>
        </div>
    );
}
