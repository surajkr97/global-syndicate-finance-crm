'use client';

import { useEffect, useState } from 'react';
import api from '../../../services/api';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { useT } from '../../../contexts/LocaleContext';
import StatementStrip from '../../../components/dashboard/StatementStrip';
import SearchBox from '../../../components/ui/SearchBox';
import PageHead, { LoadingBlock } from '../../../components/insights/PageHead';
import { inr } from '../../../components/dashboard/format';

const TIER_CLASS = { Titanium: 'badge-info', Platinum: 'badge-info', Gold: 'badge-warning', Silver: 'badge-neutral' };
const number = (n) => Number(n || 0).toLocaleString('en-IN');

export default function MDPointsPage() {
    const t = useT();
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [performance, setPerformance] = useState([]);
    const [summary, setSummary] = useState(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [period, setPeriod] = useState('30d');

    const fetchPerformance = async () => {
        try {
            setLoading(true);
            setFailed(false);
            const res = await api.get('/md/points', { params: { period } });
            setPerformance(res.data.performance || []);
            setSummary(res.data.summary || null);
        } catch (err) {
            console.error('Failed to fetch MD points', err);
            setPerformance([]);
            setSummary(null);
            setFailed(true);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchPerformance();
    }, [period]);

    const head = (
        <PageHead title={t('Points')} subtitle={t('Each person\'s score and the bonus they have earned')}>
            <button type="button" onClick={fetchPerformance} className="btn btn-secondary">{t('Refresh')}</button>
        </PageHead>
    );

    if (loading) return <div className="min-h-[calc(100vh-56px)] bg-page">{head}<LoadingBlock /></div>;

    const filteredPerformance = performance.filter((p) =>
        p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        String(p.id || '').toLowerCase().includes(searchQuery.toLowerCase())
    );

    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
            {head}

            <div className="page-body space-y-5">
                {failed && (
                    <div role="alert" className="flex items-center justify-between gap-3 rounded-md border border-error/30 bg-error/10 px-4 py-3 text-[14px] text-error">
                        <span>{t('Points could not be loaded.')}</span>
                        <button type="button" onClick={fetchPerformance} className="font-medium underline">{t('Try again')}</button>
                    </div>
                )}

                <StatementStrip
                    title={t('Summary')}
                    asOf={period === '30d' ? t('Last 30 days') : period === 'year' ? t('Last 365 days') : t('Since the start')}
                    items={[
                        { key: 'bonus', label: t('Bonus earned'), hint: t('Across everyone, this period'), value: inr(summary?.totalBonus || 0) },
                        { key: 'points', label: t('Total points'), hint: `${performance.length} ${t('employees')}`, value: number(summary?.totalPoints) },
                        { key: 'top', label: t('Top performer'), hint: summary ? `${summary.topTier}, ${number(summary.topPoints)} ${t('points')}` : undefined, value: summary?.topPerformer || '—' },
                    ]}
                />

                <div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <SearchBox
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder={t('Search by name')}
                            className="w-full sm:w-72"
                        />
                        <div className="flex items-center gap-3">
                            <span className="hidden text-[13px] text-muted sm:block">{t('Worked out from leads won and leads owned')}</span>
                            <select value={period} onChange={(e) => setPeriod(e.target.value)} aria-label={t('Period')} className="input h-9 w-auto">
                                <option value="30d">{t('Last 30 days')}</option>
                                <option value="year">{t('Last 365 days')}</option>
                                <option value="all">{t('Since the start')}</option>
                            </select>
                        </div>
                    </div>

                    <div className="panel mt-4">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-[14px]">
                                <thead>
                                    <tr className="border-b border-border bg-surface-elevated text-[13px] text-muted">
                                        <th className="h-10 pl-5 pr-3 font-normal">{t('Employee')}</th>
                                        <th className="px-3 text-right font-normal">{t('Points')}</th>
                                        <th className="px-3 font-normal">{t('Level')}</th>
                                        <th className="px-3 font-normal">{t('Progress to target')}</th>
                                        <th className="px-3 text-right font-normal">{t('Bonus earned')}</th>
                                        <th className="pl-3 pr-5 text-right font-normal">{t('Trend')}</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border-subtle">
                                    {filteredPerformance.map((emp, idx) => {
                                        const pct = emp.target ? Math.round((emp.points / emp.target) * 100) : 0;
                                        return (
                                            <tr key={emp.id} className="h-[52px]">
                                                <td className="pl-5 pr-3">
                                                    <div className="font-medium text-primary">{emp.name}</div>
                                                    <div className="text-[13px] text-muted">{emp.role}</div>
                                                </td>
                                                <td className="whitespace-nowrap px-3 text-right">
                                                    <div className="font-medium text-primary tabular-nums">{number(emp.points)}</div>
                                                    <div className="text-[13px] text-muted">{t('Rank')} {idx + 1}</div>
                                                </td>
                                                <td className="px-3"><span className={`badge ${TIER_CLASS[emp.tier] || 'badge-neutral'}`}>{emp.tier}</span></td>
                                                <td className="w-56 px-3">
                                                    <div className="flex items-center gap-2">
                                                        <div className="h-1.5 flex-1 rounded-full bg-surface-elevated" aria-hidden="true">
                                                            <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, pct)}%` }} />
                                                        </div>
                                                        <span className="w-12 text-right text-[13px] text-secondary tabular-nums">{pct}%</span>
                                                    </div>
                                                    <div className="mt-0.5 text-[13px] text-muted tabular-nums">{number(emp.points)} {t('of')} {number(emp.target)}</div>
                                                </td>
                                                <td className="whitespace-nowrap px-3 text-right font-medium text-primary tabular-nums">{inr(emp.bonus_amount ?? 0)}</td>
                                                <td className="pl-3 pr-5 text-right">
                                                    {emp.trend === 'up' && <TrendingUp size={16} className="ml-auto text-success" aria-label={t('Going up')} />}
                                                    {emp.trend === 'down' && <TrendingDown size={16} className="ml-auto text-error" aria-label={t('Going down')} />}
                                                    {emp.trend === 'flat' && <Minus size={16} className="ml-auto text-muted" aria-label={t('No change')} />}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        {filteredPerformance.length === 0 && (
                            <div className="px-5 py-14 text-center">
                                <p className="text-[15px] font-medium text-primary">{t('No one matches')}</p>
                                <p className="mt-1 text-[14px] text-muted">{t('Try a different name or period.')}</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
