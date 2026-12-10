'use client';

import { useState } from 'react';
import { Search, Shuffle, X } from 'lucide-react';
import api from '@/services/api';
import { useNotification } from '@/contexts/NotificationContext';
import { useT } from '../../../contexts/LocaleContext';
import EmployeeProfile from '../../../components/insights/EmployeeProfile';
import PageHead, { LoadingBlock } from '../../../components/insights/PageHead';

export default function MDEmployeeLookupPage() {
    const { showToast } = useNotification();
    const t = useT();
    const [employeeId, setEmployeeId] = useState('');
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
    const [allTeams, setAllTeams] = useState([]);
    const [targetTeam, setTargetTeam] = useState('');
    const [transferReason, setTransferReason] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleLookup = async () => {
        const numericId = parseInt(employeeId.replace(/\D/g, ''), 10);
        if (!employeeId.trim() || !numericId || Number.isNaN(numericId)) {
            setError(t('Type an employee number, for example EMP001.'));
            return;
        }

        setLoading(true);
        setError('');
        setData(null);

        try {
            const res = await api.get(`/md/employee-lookup/${numericId}`);
            if (!res.data?.employee) {
                setError(t('No employee has that number.'));
                return;
            }
            setData(res.data);

            const teamsRes = await api.get('/md/teams');
            setAllTeams(teamsRes.data.teams || []);
        } catch (err) {
            if (err?.response?.status === 404) {
                setError(t('No employee has that number.'));
            } else {
                setError(t('The employee list could not be reached. Try again in a moment.'));
            }
        } finally {
            setLoading(false);
        }
    };

    const handleTransferSubmit = async () => {
        if (!targetTeam) return;
        setIsSubmitting(true);
        try {
            await api.post('/md/transfer-request', {
                user_id: data.employee.id,
                target_team_id: parseInt(targetTeam),
                reason: transferReason
            });
            showToast(t('Transfer request sent for approval.'), 'success');
            setIsTransferModalOpen(false);
            setTargetTeam('');
            setTransferReason('');
        } catch (err) {
            console.error("Transfer request failed", err);
            alert(err.response?.data?.detail || t('The transfer request was refused. Try again.'));
        } finally {
            setIsSubmitting(false);
        }
    };

    const role = String(data?.employee?.role || '').toLowerCase();
    const canTransfer = role === 'manager' || role === 'sales';

    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
            <PageHead title={t('Find employee')} subtitle={t('Look up a person by employee number and see how they are doing')} />

            <div className="page-body space-y-5">
                <form
                    className="panel flex flex-wrap items-start gap-3 p-4"
                    onSubmit={(e) => { e.preventDefault(); handleLookup(); }}
                >
                    <div className="relative min-w-[16rem] flex-1">
                        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" />
                        <input
                            type="text"
                            value={employeeId}
                            onChange={(e) => { setEmployeeId(e.target.value); setError(''); }}
                            placeholder={t('Employee number, for example EMP001')}
                            aria-label={t('Employee number')}
                            aria-invalid={Boolean(error)}
                            className="input pl-9"
                        />
                        {error && <p role="alert" className="mt-2 text-[14px] text-error">{error}</p>}
                    </div>
                    <button type="submit" disabled={loading} className="btn btn-primary disabled:opacity-60">
                        {loading ? t('Searching') : t('Find employee')}
                    </button>
                </form>

                {loading && <LoadingBlock rows={3} />}

                {data && !loading && (
                    <EmployeeProfile
                        data={data}
                        actions={canTransfer ? (
                            <button type="button" onClick={() => setIsTransferModalOpen(true)} className="btn btn-secondary">
                                <Shuffle size={14} aria-hidden="true" />
                                {t('Move to another team')}
                            </button>
                        ) : null}
                    />
                )}

                {!data && !loading && !error && (
                    <p className="text-[14px] text-muted">{t('Results appear here. You can also open anyone from the Teams page.')}</p>
                )}
            </div>

            {isTransferModalOpen && data && (
                <div className="fixed inset-0 z-[110] flex items-center justify-center bg-ink/40 p-4" role="dialog" aria-modal="true" aria-label={t('Move to another team')}>
                    <div className="w-full max-w-md rounded-lg border border-border bg-surface shadow-2xl">
                        <div className="flex items-center justify-between border-b border-border-subtle px-6 py-4">
                            <h2 className="text-[17px] font-semibold text-primary">{t('Move to another team')}</h2>
                            <button type="button" aria-label={t('Close')} onClick={() => setIsTransferModalOpen(false)} className="rounded-md p-1 text-muted hover:text-primary">
                                <X size={18} />
                            </button>
                        </div>

                        <div className="space-y-4 px-6 py-5">
                            <p className="text-[14px] text-secondary">
                                <span className="font-medium text-primary">{data.employee.name}</span>, {data.employee.team || t('No team yet')}
                            </p>
                            <label className="block">
                                <span className="mb-1 block text-[13px] text-muted">{t('Move to team')}</span>
                                <select value={targetTeam} onChange={(e) => setTargetTeam(e.target.value)} className="input">
                                    <option value="">{t('Choose a team')}</option>
                                    {allTeams.filter((tm) => tm.name !== data.employee.team).map((tm) => (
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
