'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import api from '../../../services/api';
import { downloadCSV } from '../../../services/export';
import { LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import ChartWrapper from '../../../components/shared/ChartWrapper';
import { ChevronRight, Download } from 'lucide-react';
import { useT } from '../../../contexts/LocaleContext';
import StatementStrip from '../../../components/dashboard/StatementStrip';
import DashPanel from '../../../components/dashboard/DashPanel';
import PageHead, { PageMessage, LoadingBlock } from '../../../components/insights/PageHead';
import { useChartColors, GRID_PROPS, AXIS_PROPS, SheetTooltip } from '../../../components/charts/chartTheme';

const HEALTH_LABEL = { Healthy: 'Doing well', 'At Risk': 'At risk', Churned: 'Lost' };

export default function MDClientsPage() {
    const t = useT();
    const router = useRouter();
    const { series, status } = useChartColors();
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);

    const load = async () => {
        try {
            setLoading(true);
            setFailed(false);
            const res = await api.get('/md/clients');
            const backendData = res.data;
            const totalC = backendData.summary?.total || 0;
            const churned = (backendData.healthDistribution || []).find(h => h.name === 'Churned')?.value || 0;
            const retained = totalC > 0 ? ((totalC - churned) / totalC * 100).toFixed(1) + '%' : '0%';
            setData({
                total: totalC,
                active: backendData.summary?.active || 0,
                retained,
                growthTrend: backendData.growthTrend || [],
                healthDistribution: backendData.healthDistribution || [],
                clients: backendData.clients || [],
            });
        } catch (error) {
            console.error("Failed to fetch client intelligence", error);
            setFailed(true);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { load(); }, []);

    const head = (
        <PageHead title={t('Clients')} subtitle={t('How many clients you have, and how they are doing')}>
            <button type="button" onClick={() => downloadCSV('/export/clients', {}, 'clients_export.csv')} className="btn btn-secondary">
                <Download size={15} aria-hidden="true" />
                {t('Download clients')}
            </button>
        </PageHead>
    );

    if (loading) return <div className="min-h-[calc(100vh-56px)] bg-page">{head}<LoadingBlock /></div>;
    if (failed || !data) {
        return <div className="min-h-[calc(100vh-56px)] bg-page">{head}<PageMessage title={t('Clients could not be loaded')} body={t('Check your connection and try again.')} action={t('Try again')} onAction={load} /></div>;
    }

    const healthColor = { Healthy: status.good, 'At Risk': status.warn, Churned: status.bad };
    const healthTotal = data.healthDistribution.reduce((s, h) => s + (Number(h.value) || 0), 0);

    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
            {head}
            <div className="page-body space-y-5">
                <StatementStrip
                    title={t('Summary')}
                    items={[
                        { key: 'total', label: t('Clients'), value: data.total },
                        { key: 'active', label: t('Active clients'), value: data.active },
                        { key: 'kept', label: t('Clients kept'), hint: t('Share of clients not lost'), value: data.retained },
                    ]}
                />

                <div className="grid grid-cols-12 gap-5">
                    <DashPanel className="col-span-12 lg:col-span-7" title={t('Clients added each month')} bodyClassName="px-3 pb-4 pt-4">
                        <div className="h-[260px]">
                            <ChartWrapper width="100%" height="100%">
                                <LineChart data={data.growthTrend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                                    <CartesianGrid {...GRID_PROPS} />
                                    <XAxis dataKey="date" {...AXIS_PROPS} dy={8} />
                                    <YAxis {...AXIS_PROPS} allowDecimals={false} width={32} />
                                    <Tooltip content={<SheetTooltip />} cursor={{ stroke: 'var(--color-border-strong)' }} />
                                    <Line type="monotone" dataKey="value" name={t('Clients')} stroke={series[0]} strokeWidth={2} dot={false} activeDot={{ r: 3.5, strokeWidth: 0 }} />
                                </LineChart>
                            </ChartWrapper>
                        </div>
                    </DashPanel>

                    <DashPanel className="col-span-12 lg:col-span-5" title={t('How clients are doing')} bodyClassName="px-5 pb-5 pt-5">
                        {healthTotal === 0 ? (
                            <p className="py-6 text-[14px] text-muted">{t('No clients added yet.')}</p>
                        ) : (
                            <>
                                <div className="flex h-3 overflow-hidden rounded-sm bg-surface-elevated" role="img" aria-label={t('Share of clients by health')}>
                                    {data.healthDistribution.filter(h => h.value > 0).map((h) => (
                                        <div key={h.name} style={{ width: `${(h.value / healthTotal) * 100}%`, background: healthColor[h.name] || status.none }} />
                                    ))}
                                </div>
                                <ul className="mt-4 divide-y divide-border-subtle text-[14px]">
                                    {data.healthDistribution.map((h) => (
                                        <li key={h.name} className="flex items-center justify-between py-2.5">
                                            <span className="flex items-center gap-2 text-primary">
                                                <span className="h-2.5 w-2.5 rounded-sm" style={{ background: healthColor[h.name] || status.none }} aria-hidden="true" />
                                                {t(HEALTH_LABEL[h.name] || h.name)}
                                            </span>
                                            <span className="font-medium text-primary tabular-nums">{h.value}</span>
                                        </li>
                                    ))}
                                </ul>
                            </>
                        )}
                    </DashPanel>
                </div>

                <section className="panel">
                    <div className="panel-head">
                        <h2 className="text-[15px] font-semibold text-primary">{t('All clients')}</h2>
                        <span className="text-[13px] text-muted tabular-nums">{data.clients.length}</span>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full whitespace-nowrap text-left text-[14px]">
                            <thead>
                                <tr className="border-b border-border bg-surface-elevated text-[13px] text-muted">
                                    <th className="h-10 pl-5 pr-3 font-normal">{t('Client no.')}</th>
                                    <th className="px-3 font-normal">{t('Client')}</th>
                                    <th className="px-3 font-normal">{t('Company')}</th>
                                    <th className="w-10 pr-5"><span className="sr-only">{t('Open')}</span></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border-subtle">
                                {data.clients.length > 0 ? (
                                    data.clients.map((client) => (
                                        <tr
                                            key={client.id}
                                            onClick={() => router.push(`/md/clients/${client.id}`)}
                                            className="group h-[52px] cursor-pointer hover:bg-surface-elevated"
                                        >
                                            <td className="pl-5 pr-3 text-muted tabular-nums">CLI-{client.id}</td>
                                            <td className="px-3 font-medium text-primary">
                                                <Link href={`/md/clients/${client.id}`} onClick={(e) => e.stopPropagation()} className="hover:text-accent hover:underline">{client.name}</Link>
                                            </td>
                                            <td className="px-3 text-secondary">{client.company}</td>
                                            <td className="pr-5 text-right"><ChevronRight size={16} className="inline-block text-muted group-hover:text-accent" aria-hidden="true" /></td>
                                        </tr>
                                    ))
                                ) : (
                                    <tr>
                                        <td colSpan={4} className="py-10 text-center text-[14px] text-muted">{t('No clients yet. Clients appear here once a lead is converted.')}</td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>
            </div>
        </div>
    );
}
