'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import api from '../../../services/api';
import { useNotification } from '../../../contexts/NotificationContext';
import { ChevronRight, X } from 'lucide-react';
import PerformanceView from '../../../components/shared/PerformanceView';
import { useT } from '../../../contexts/LocaleContext';
import Tabs from '../../../components/ui/Tabs';
import StatementStrip from '../../../components/dashboard/StatementStrip';
import PageHead, { LoadingBlock } from '../../../components/insights/PageHead';

export default function TeamListPage() {
    const { showToast } = useNotification();
    const t = useT();
    const [activeTab, setActiveTab] = useState('overview'); // 'overview' or 'roster'
    const [team, setTeam] = useState([]);
    const [monitoringData, setMonitoringData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [allTeams, setAllTeams] = useState([]);
    const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
    const [selectedMember, setSelectedMember] = useState(null);
    const [targetTeam, setTargetTeam] = useState('');
    const [transferReason, setTransferReason] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    useEffect(() => {
        fetchAllData();
    }, []);

    const fetchAllData = async () => {
        try {
            setLoading(true);
            
            // Core data requests
            const [teamRes, monitoringRes] = await Promise.all([
                api.get('/manager/team'),
                api.get('/manager/monitoring')
            ]);
            
            setTeam(teamRes.data.team || []);
            
            // Optional data fetch for transfer dropdown (doesn't break the page if it fails)
            try {
                const allTeamsRes = await api.get('/manager/teams');
                setAllTeams(allTeamsRes.data.teams || []);
            } catch (err) {
                console.error("Failed to fetch teams list for transfers", err);
                setAllTeams([]);
            }
            
            // Format monitoring data for PerformanceView
            const apiData = monitoringRes.data;
            const monitoringSnapshot = {
                header: {
                    title: 'Team overview',
                    subtitle: `${apiData.team_summary?.online || 0} people working now`
                },
                leadsMetrics: [
                    { label: 'People in the team', value: apiData.team_summary?.total_members || 0, icon: 'Users', color: 'blue' },
                    { label: 'Open tasks', value: apiData.team_members?.reduce((sum, m) => sum + (m.pending_tasks || 0), 0) || 0, icon: 'CheckCircle2', color: 'emerald' },
                    { label: 'People with many overdue tasks', value: apiData.team_members?.filter(m => m.overdue_tasks > 3).length || 0, icon: 'ShieldAlert', color: 'blue' }
                ],
                taskStatus: {
                    title: 'Tasks',
                    completed: apiData.team_members?.reduce((sum, m) => sum + (m.completed_tasks || 0), 0) || 0,
                    inProgress: apiData.team_members?.reduce((sum, m) => sum + (m.pending_tasks || 0), 0) || 0,
                    overdue: apiData.team_members?.reduce((sum, m) => sum + (m.overdue_tasks || 0), 0) || 0
                },
                activity: {
                    title: 'Who is doing what',
                    section1: {
                        title: 'Status now',
                        items: apiData.team_members?.filter(m => m.status !== 'offline').map(m => ({ label: m.name, value: m.status })) || []
                    },
                    section2: {
                        title: 'Who needs help with overdue tasks',
                        items: apiData.team_members?.filter(m => m.overdue_tasks > 0).map(m => ({ label: m.name, value: `${m.overdue_tasks} overdue` })) || []
                    }
                },
                footer: { text: '' }
            };
            setMonitoringData(monitoringSnapshot);

        } catch (err) {
            console.error("Failed to fetch team data", err);
        } finally {
            setLoading(false);
        }
    };

    const handleTransferClick = (e, member) => {
        e.preventDefault();
        e.stopPropagation();
        setSelectedMember(member);
        setIsTransferModalOpen(true);
    };

    const handleTransferSubmit = async () => {
        if (!targetTeam) return;
        setIsSubmitting(true);
        try {
            await api.post('/manager/transfer-request', {
                user_id: selectedMember.id,
                target_team_id: parseInt(targetTeam),
                reason: transferReason
            });
            showToast(t('Transfer request sent to the admin for approval.'), 'success');
            setIsTransferModalOpen(false);
            setTargetTeam('');
            setTransferReason('');
        } catch (err) {
            console.error("Transfer request failed", err);
            alert(err.response?.data?.detail || t('The transfer request could not be sent.'));
        } finally {
            setIsSubmitting(false);
        }
    };

    const head = (
        <PageHead title={t('Team')} subtitle={t('People and workload')} />
    );

    if (loading) {
        return <div className="min-h-[calc(100vh-56px)] bg-page">{head}<LoadingBlock /></div>;
    }

    const topPerformer = team.length > 0 ? team.reduce((prev, current) => (prev.order_count > current.order_count) ? prev : current).full_name : '—';

    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
            {head}

            <div className="page-body">
                <div className="mb-5 border-b border-border">
                    <Tabs
                        label={t('Team view')}
                        value={activeTab}
                        onChange={setActiveTab}
                        tabs={[{ id: 'overview', label: t('Overview') }, { id: 'roster', label: t('People') }]}
                    />
                </div>

                {activeTab === 'overview' ? (
                    monitoringData ? (
                        <PerformanceView data={monitoringData} embedded />
                    ) : (
                        <div className="panel px-6 py-12 text-center text-[14px] text-muted">{t('Team figures could not be loaded.')}</div>
                    )
                ) : (
                    <div className="space-y-5">
                        <StatementStrip
                            items={[
                                { key: 'n', label: t('People in the team'), value: team.length },
                                { key: 'top', label: t('Most orders'), value: topPerformer },
                                { key: 'leads', label: t('Leads in the team'), value: team.reduce((sum, m) => sum + m.lead_count, 0) },
                            ]}
                        />

                        <section className="panel">
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-[14px]">
                                    <thead>
                                        <tr className="border-b border-border bg-surface-elevated text-[13px] text-muted">
                                            <th className="h-10 pl-5 pr-3 font-normal">{t('Name')}</th>
                                            <th className="px-3 text-right font-normal">{t('Leads')}</th>
                                            <th className="px-3 text-right font-normal">{t('Orders')}</th>
                                            <th className="px-3 font-normal">{t('Status')}</th>
                                            <th className="px-3 font-normal"><span className="sr-only">{t('Actions')}</span></th>
                                            <th className="w-10 pr-5"><span className="sr-only">{t('Open')}</span></th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border-subtle">
                                        {team.length === 0 ? (
                                            <tr><td colSpan={6} className="px-5 py-12 text-center text-[14px] text-muted">{t('No one is in your team yet.')}</td></tr>
                                        ) : team.map((member) => (
                                            <tr key={member.id} className="group h-[52px] hover:bg-surface-elevated">
                                                <td className="pl-5 pr-3">
                                                    <Link href={`/manager/team/${member.id}`} className="font-medium text-primary hover:text-accent hover:underline">{member.full_name}</Link>
                                                    <div className="text-[13px] text-muted">{member.email}</div>
                                                </td>
                                                <td className="px-3 text-right text-secondary tabular-nums">{member.lead_count}</td>
                                                <td className="px-3 text-right text-secondary tabular-nums">{member.order_count}</td>
                                                <td className="px-3"><span className={`badge ${member.status === 'active' ? 'badge-success' : 'badge-neutral'}`}>{member.status === 'active' ? t('Working') : t('Not working')}</span></td>
                                                <td className="px-3 text-right">
                                                    <button type="button" onClick={(e) => handleTransferClick(e, member)} className="btn btn-secondary h-8">{t('Move to another team')}</button>
                                                </td>
                                                <td className="pr-5 text-right"><ChevronRight size={16} className="inline-block text-muted group-hover:text-accent" aria-hidden="true" /></td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </section>
                    </div>
                )}
            </div>

            {isTransferModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" role="dialog" aria-modal="true" aria-label={t('Move to another team')}>
                    <div className="w-full max-w-md rounded-lg border border-border bg-surface shadow-2xl">
                        <div className="flex items-center justify-between border-b border-border-subtle px-6 py-4">
                            <h2 className="text-[17px] font-semibold text-primary">{t('Move to another team')}</h2>
                            <button type="button" aria-label={t('Close')} onClick={() => setIsTransferModalOpen(false)} className="rounded-md p-1 text-muted hover:text-primary"><X size={18} /></button>
                        </div>
                        <div className="space-y-4 px-6 py-5">
                            <p className="text-[14px] font-medium text-primary">{selectedMember?.full_name}</p>
                            <label className="block">
                                <span className="mb-1 block text-[13px] text-muted">{t('Move to team')}</span>
                                <select value={targetTeam} onChange={(e) => setTargetTeam(e.target.value)} className="input">
                                    <option value="">{t('Choose a team')}</option>
                                    {allTeams.filter((tm) => tm.id !== selectedMember?.team_id).map((tm) => (
                                        <option key={tm.id} value={tm.id}>{tm.name}</option>
                                    ))}
                                </select>
                            </label>
                            <label className="block">
                                <span className="mb-1 block text-[13px] text-muted">{t('Reason')}</span>
                                <textarea value={transferReason} onChange={(e) => setTransferReason(e.target.value)} placeholder={t('Why should this person move?')} rows={3} className="input" />
                            </label>
                        </div>
                        <div className="flex justify-end gap-2 border-t border-border-subtle px-6 py-4">
                            <button type="button" onClick={() => setIsTransferModalOpen(false)} className="btn btn-secondary">{t('Cancel')}</button>
                            <button type="button" onClick={handleTransferSubmit} disabled={!targetTeam || isSubmitting} className="btn btn-primary disabled:opacity-50">
                                {isSubmitting ? t('Sending') : t('Send request')}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
