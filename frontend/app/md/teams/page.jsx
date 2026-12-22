'use client';

import { useState, useEffect, Fragment } from 'react';
import Link from 'next/link';
import api from '../../../services/api';
import { ChevronRight } from 'lucide-react';
import { useT } from '../../../contexts/LocaleContext';
import StatementStrip from '../../../components/dashboard/StatementStrip';
import PageHead, { PageMessage, LoadingBlock } from '../../../components/insights/PageHead';

function ShareRow({ label, value, total, barClass }) {
    const pct = total > 0 ? Math.round((value / total) * 100) : 0;
    return (
        <li className="flex items-center gap-3 px-5 py-3">
            <span className="w-32 shrink-0 truncate text-[14px] text-primary">{label}</span>
            <div className="h-1.5 min-w-0 flex-1 rounded-full bg-surface-elevated" aria-hidden="true">
                <div className={`h-full rounded-full ${barClass}`} style={{ width: `${pct}%` }} />
            </div>
            <span className="w-24 shrink-0 text-right text-[14px] font-medium text-primary tabular-nums">{value}</span>
        </li>
    );
}

export default function MDTeamsPage() {
    const t = useT();
    const [teamsData, setTeamsData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [expandedTeam, setExpandedTeam] = useState(null);

    const fetchAll = async () => {
        setLoading(true);
        setFailed(false);
        try {
            const res = await api.get('/md/teams');
            setTeamsData(res.data);
        } catch {
            setFailed(true);
        } finally {
            setLoading(false);
        }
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
    const totalOpen = teams.reduce((s, x) => s + (x.open_files || 0), 0);
    const totalWon = teams.reduce((s, x) => s + (x.files_won || 0), 0);
    const totalLost = teams.reduce((s, x) => s + (x.files_lost || 0), 0);

    const leadsSorted = [...teams].sort((a, b) => b.total_leads - a.total_leads);
    const filesSorted = [...teams].sort((a, b) => (b.open_files || 0) - (a.open_files || 0));
    const subtitle = `${teams.length} ${teams.length !== 1 ? t('teams') : t('team')}, ${totalMembers} ${t('people')}`;

    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
            <PageHead title={title} subtitle={subtitle} />

            <div className="page-body space-y-5">
                <StatementStrip
                    title={t('The whole company')}
                    items={[
                        { key: 'open', label: t('Open files'), hint: t('Loan files in progress'), value: totalOpen, href: '/md/deals' },
                        { key: 'leads', label: t('Leads'), value: totalLeads },
                        { key: 'clients', label: t('Became clients'), value: totalConverted },
                        { key: 'won', label: t('Files won'), value: totalWon },
                        { key: 'lost', label: t('Files lost'), value: totalLost },
                    ]}
                />

                {teams.length > 1 && (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                        <section className="panel">
                            <div className="panel-head"><h2 className="text-[15px] font-semibold text-primary">{t('Leads by team')}</h2></div>
                            <ul className="divide-y divide-border-subtle">
                                {leadsSorted.map((tm) => <ShareRow key={tm.id} label={tm.name} value={tm.total_leads} total={totalLeads || 1} barClass="bg-accent" />)}
                            </ul>
                        </section>
                        <section className="panel">
                            <div className="panel-head"><h2 className="text-[15px] font-semibold text-primary">{t('Open files by team')}</h2></div>
                            <ul className="divide-y divide-border-subtle">
                                {filesSorted.map((tm) => (
                                    <ShareRow key={tm.id} label={tm.name} value={tm.open_files || 0} total={totalOpen || 1} barClass="bg-brass" />
                                ))}
                            </ul>
                        </section>
                    </div>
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
                                        <th className="px-3 text-right font-normal">{t('Open files')}</th>
                                        <th className="px-3 text-right font-normal">{t('Files won')}</th>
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
                                                    <td className="px-3 text-right text-secondary tabular-nums">{team.open_files ?? 0}</td>
                                                    <td className="px-3 text-right text-secondary tabular-nums">{team.files_won ?? 0}</td>
                                                    <td className="pr-5 text-right"><ChevronRight size={16} className={`inline-block text-muted ${open ? 'rotate-90' : ''}`} aria-hidden="true" /></td>
                                                </tr>
                                                {open && team.members.map((member) => (
                                                    <tr key={member.id} className="h-[52px] bg-surface-elevated">
                                                        <td className="pl-9 pr-3" colSpan={2}>
                                                            <Link href={`/md/employee-lookup/${member.id}`} className="font-medium text-primary hover:text-accent hover:underline">{member.full_name}</Link>
                                                            <span className="ml-3 text-[13px] text-muted">{member.email}</span>
                                                        </td>
                                                        <td className="px-3 text-secondary" colSpan={2}>{member.role}</td>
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
