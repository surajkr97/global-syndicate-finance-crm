'use client';

import { useState, useEffect, Fragment } from 'react';
import Link from 'next/link';
import api from '../../../services/api';
import { ChevronRight } from 'lucide-react';
import { useT } from '../../../contexts/LocaleContext';
import StatementStrip from '../../../components/dashboard/StatementStrip';
import PageHead, { PageMessage, LoadingBlock } from '../../../components/insights/PageHead';
import { inr } from '../../../components/dashboard/format';

const SEV = { High: ['Serious', 'badge-error'], Medium: ['Moderate', 'badge-warning'], Low: ['Minor', 'badge-neutral'] };

function ShareRow({ label, value, total, display, barClass }) {
    const pct = total > 0 ? Math.round((value / total) * 100) : 0;
    return (
        <li className="flex items-center gap-3 px-5 py-3">
            <span className="w-32 shrink-0 truncate text-[14px] text-primary">{label}</span>
            <div className="h-1.5 min-w-0 flex-1 rounded-full bg-surface-elevated" aria-hidden="true">
                <div className={`h-full rounded-full ${barClass}`} style={{ width: `${pct}%` }} />
            </div>
            <span className="w-24 shrink-0 text-right text-[14px] font-medium text-primary tabular-nums">{display ?? value}</span>
        </li>
    );
}

export default function MDTeamsPage() {
    const t = useT();
    const [teamsData, setTeamsData] = useState(null);
    const [salesData, setSalesData] = useState(null);
    const [monitoringData, setMonitoringData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [expandedTeam, setExpandedTeam] = useState(null);

    const fetchAll = async () => {
        setLoading(true);
        setFailed(false);
        const [teamsRes, salesRes, monRes] = await Promise.allSettled([
            api.get('/md/teams'),
            api.get('/md/sales'),
            api.get('/md/monitoring'),
        ]);
        if (teamsRes.status === 'fulfilled') setTeamsData(teamsRes.value.data); else setFailed(true);
        if (salesRes.status === 'fulfilled') setSalesData(salesRes.value.data);
        if (monRes.status === 'fulfilled') setMonitoringData(monRes.value.data);
        setLoading(false);
    };

    useEffect(() => { fetchAll(); }, []);

    const title = t('Teams');

    if (loading) return <div className="min-h-[calc(100vh-56px)] bg-page"><PageHead title={title} /><LoadingBlock /></div>;
    if (failed) {
        return <div className="min-h-[calc(100vh-56px)] bg-page"><PageHead title={title} /><PageMessage title={t('Teams could not be loaded')} body={t('Check your connection and try again.')} action={t('Try again')} onAction={fetchAll} /></div>;
    }

    const teams = teamsData?.teams || [];
    const totalMembers = teams.reduce((s, x) => s + x.member_count, 0);
    const totalLeads = teams.reduce((s, x) => s + x.total_leads, 0);
    const totalConverted = teams.reduce((s, x) => s + (x.converted_leads || 0), 0);
    const totalRevenue = teams.reduce((s, x) => s + x.revenue, 0);
    const totalOrders = teams.reduce((s, x) => s + (x.order_count || 0), 0);
    const overallWinRate = totalLeads > 0 ? Math.round((totalConverted / totalLeads) * 100) : 0;
    const summary = salesData?.summary || {};
    const alerts = monitoringData?.alerts || [];
    const serious = alerts.filter((a) => a?.severity === 'High').length;

    const leadsSorted = [...teams].sort((a, b) => b.total_leads - a.total_leads);
    const revenueSorted = [...teams].sort((a, b) => b.revenue - a.revenue);
    const subtitle = `${teams.length} ${teams.length !== 1 ? t('teams') : t('team')}, ${totalMembers} ${t('people')}`;

    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
            <PageHead title={title} subtitle={subtitle} />

            <div className="page-body space-y-5">
                <StatementStrip
                    title={t('The whole company')}
                    items={[
                        { key: 'rev', label: t('Revenue'), value: inr(Math.round(totalRevenue)) },
                        { key: 'leads', label: t('Leads'), value: totalLeads },
                        { key: 'won', label: t('Leads won'), hint: `${overallWinRate}% ${t('of all leads')}`, value: totalConverted },
                        { key: 'orders', label: t('Orders'), value: totalOrders },
                        { key: 'alerts', label: t('Open alerts'), hint: serious > 0 ? `${serious} ${t('serious')}` : t('All clear'), value: alerts.length, href: '/md/monitoring' },
                    ]}
                />

                {summary.total_deals != null && (
                    <StatementStrip
                        title={t('Deals')}
                        items={[
                            { key: 'all', label: t('All deals'), value: summary.total_deals || 0 },
                            { key: 'open', label: t('Still open'), value: summary.active || 0 },
                            { key: 'won', label: t('Won'), value: summary.won || 0 },
                            { key: 'rate', label: t('Won of closed deals'), value: `${summary.win_rate || 0}%` },
                        ]}
                    />
                )}

                {teams.length > 1 && (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                        <section className="panel">
                            <div className="panel-head"><h2 className="text-[15px] font-semibold text-primary">{t('Leads by team')}</h2></div>
                            <ul className="divide-y divide-border-subtle">
                                {leadsSorted.map((tm) => <ShareRow key={tm.id} label={tm.name} value={tm.total_leads} total={totalLeads || 1} barClass="bg-accent" />)}
                            </ul>
                        </section>
                        <section className="panel">
                            <div className="panel-head"><h2 className="text-[15px] font-semibold text-primary">{t('Revenue by team')}</h2></div>
                            <ul className="divide-y divide-border-subtle">
                                {revenueSorted.map((tm) => (
                                    <ShareRow key={tm.id} label={tm.name} value={Math.round(tm.revenue)} total={Math.round(totalRevenue) || 1} display={inr(Math.round(tm.revenue))} barClass="bg-brass" />
                                ))}
                            </ul>
                        </section>
                    </div>
                )}

                {alerts.length > 0 && (
                    <section className="panel">
                        <div className="panel-head">
                            <h2 className="text-[15px] font-semibold text-primary">{t('Open alerts')}</h2>
                            <Link href="/md/monitoring" className="text-[13px] font-medium text-accent hover:text-accent-hover">{t('See all alerts')}</Link>
                        </div>
                        <ul className="divide-y divide-border-subtle">
                            {alerts.slice(0, 5).map((alert, i) => {
                                const [label, cls] = SEV[alert.severity] || ['Info', 'badge-neutral'];
                                return (
                                    <li key={i} className="flex items-center justify-between gap-4 px-5 py-3">
                                        <div className="min-w-0">
                                            <p className="truncate text-[14px] text-primary">{alert.title || alert.message || t('Alert')}</p>
                                            {alert.message && alert.title && <p className="mt-0.5 text-[13px] text-muted">{alert.message}</p>}
                                        </div>
                                        <span className={`badge shrink-0 ${cls}`}>{t(label)}</span>
                                    </li>
                                );
                            })}
                        </ul>
                    </section>
                )}

                <section className="panel">
                    <div className="panel-head"><h2 className="text-[15px] font-semibold text-primary">{t('Each team')}</h2></div>
                    {teams.length === 0 ? (
                        <p className="px-5 py-10 text-[14px] text-muted">{t('No teams yet. Teams are set up by an admin.')}</p>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-[14px]">
                                <thead>
                                    <tr className="border-b border-border bg-surface-elevated text-[13px] text-muted">
                                        <th className="h-10 pl-5 pr-3 font-normal">{t('Team')}</th>
                                        <th className="px-3 font-normal">{t('Manager')}</th>
                                        <th className="px-3 text-right font-normal">{t('People')}</th>
                                        <th className="px-3 text-right font-normal">{t('Leads')}</th>
                                        <th className="px-3 text-right font-normal">{t('Share won')}</th>
                                        <th className="px-3 text-right font-normal">{t('Revenue')}</th>
                                        <th className="px-3 text-right font-normal">{t('Orders')}</th>
                                        <th className="w-10 pr-5"><span className="sr-only">{t('Show people')}</span></th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border-subtle">
                                    {teams.map((team) => {
                                        const open = expandedTeam === team.id;
                                        return (
                                            <Fragment key={team.id}>
                                                <tr onClick={() => setExpandedTeam(open ? null : team.id)} className="h-[52px] cursor-pointer hover:bg-surface-elevated">
                                                    <td className="pl-5 pr-3 font-medium text-primary">
                                                        <button type="button" aria-expanded={open} onClick={(e) => { e.stopPropagation(); setExpandedTeam(open ? null : team.id); }} className="text-left hover:text-accent">{team.name}</button>
                                                    </td>
                                                    <td className="px-3 text-secondary">{team.manager}</td>
                                                    <td className="px-3 text-right text-secondary tabular-nums">{team.member_count}</td>
                                                    <td className="px-3 text-right text-secondary tabular-nums">{team.total_leads}</td>
                                                    <td className="px-3 text-right text-secondary tabular-nums">{team.conversion_rate}%</td>
                                                    <td className="whitespace-nowrap px-3 text-right font-medium text-primary tabular-nums">{inr(Math.round(team.revenue))}</td>
                                                    <td className="px-3 text-right text-secondary tabular-nums">{team.order_count}</td>
                                                    <td className="pr-5 text-right"><ChevronRight size={16} className={`inline-block text-muted ${open ? 'rotate-90' : ''}`} aria-hidden="true" /></td>
                                                </tr>
                                                {open && team.members.map((member) => (
                                                    <tr key={member.id} className="h-[52px] bg-surface-elevated">
                                                        <td className="pl-9 pr-3" colSpan={2}>
                                                            <Link href={`/md/employee-lookup/${member.id}`} className="font-medium text-primary hover:text-accent hover:underline">{member.full_name}</Link>
                                                            <span className="ml-3 text-[13px] text-muted">{member.email}</span>
                                                        </td>
                                                        <td className="px-3 text-secondary" colSpan={3}>{member.role}</td>
                                                        <td className="px-3" colSpan={3}>
                                                            <span className="inline-flex items-center gap-1.5 text-[13px] text-secondary">
                                                                <span className={`h-2 w-2 rounded-full ${member.status === 'active' ? 'bg-success' : 'bg-muted'}`} aria-hidden="true" />
                                                                {member.status === 'active' ? t('Working') : t('Not working')}
                                                            </span>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </Fragment>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}
