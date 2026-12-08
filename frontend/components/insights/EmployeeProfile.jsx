'use client';

import { useState } from 'react';
import { LineChart, Line, CartesianGrid, XAxis, YAxis, Tooltip } from 'recharts';
import ChartWrapper from '../shared/ChartWrapper';
import { useT } from '../../contexts/LocaleContext';
import StatementStrip from '../dashboard/StatementStrip';
import DashPanel from '../dashboard/DashPanel';
import Segmented from '../ui/Segmented';
import { useChartColors, GRID_PROPS, AXIS_PROPS, SheetTooltip } from '../charts/chartTheme';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const TRENDS = [
    { id: 'sales', label: 'Sales' },
    { id: 'conversion', label: 'Leads won' },
    { id: 'activity', label: 'Activity' },
];
const ROLE_LABEL = { sales: 'Sales', manager: 'Manager', md: 'Managing Director', admin: 'Admin', purchase: 'Purchase' };

/**
 * Employee summary shared by Find employee and the employee page.
 * `data` is the payload of GET /md/employee-lookup/:id. `actions` renders in the header.
 */
export default function EmployeeProfile({ data, actions = null }) {
    const t = useT();
    const { series } = useChartColors();
    const [trendTab, setTrendTab] = useState('sales');
    const emp = data.employee;
    const perf = data.performance || {};
    const teamPerf = data.team_performance || {};
    const trends = data.trends || {};
    const leads = perf.leads || 0;
    const converted = perf.converted || 0;
    const rate = leads > 0 ? Math.round((converted / leads) * 100) : 0;
    const teamAvgLeads = teamPerf.avg_leads_per_member || 0;
    const role = String(emp.role || '').toLowerCase();
    const active = (emp.status || 'active') === 'active';

    const bench = [
        { label: t('Leads handled'), me: leads, team: teamPerf.avg_leads_per_member || 0 },
        { label: t('Leads won'), me: converted, team: teamPerf.avg_converted_per_member || 0 },
        { label: t('Share of leads won'), me: rate, team: teamPerf.avg_conversion_rate || 0, suffix: '%' },
    ];

    return (
        <div className="space-y-5">
            <section className="panel flex flex-wrap items-center justify-between gap-x-8 gap-y-4 px-5 py-5">
                <div className="flex min-w-0 items-center gap-4">
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-accent-subtle text-[22px] font-semibold text-accent" aria-hidden="true">
                        {emp.name?.charAt(0) || '?'}
                    </div>
                    <div className="min-w-0">
                        <h2 className="text-[24px] font-semibold leading-tight text-primary" style={{ fontStretch: '90%' }}>{emp.name}</h2>
                        <p className="mt-1 text-[14px] text-secondary">
                            {t(ROLE_LABEL[role] || emp.role || '')}
                            <span className="text-muted">{emp.team ? `, ${emp.team}` : `, ${t('No team yet')}`}</span>
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-4 text-[13px] text-muted">
                            {emp.email && <span className="break-all">{emp.email}</span>}
                            <span className="inline-flex items-center gap-1.5">
                                <span className={`h-2 w-2 rounded-full ${active ? 'bg-success' : 'bg-muted'}`} aria-hidden="true" />
                                {active ? t('Working') : t('Not working')}
                            </span>
                        </p>
                    </div>
                </div>
                {actions}
            </section>

            <StatementStrip
                title={t('How they are doing')}
                items={[
                    { key: 'leads', label: t('Leads handled'), value: leads },
                    { key: 'won', label: t('Leads won'), value: converted },
                    { key: 'rate', label: t('Share of leads won'), value: `${rate}%` },
                    { key: 'team', label: t('Average for the team'), hint: t('Leads per person'), value: teamAvgLeads },
                ]}
            />

            <div className="grid grid-cols-12 gap-5">
                <DashPanel className="col-span-12 lg:col-span-8" title={t('Last 7 days')} bodyClassName="px-3 pb-4 pt-4">
                    <div className="mb-3 flex justify-end px-2">
                        <Segmented label={t('Show')} options={TRENDS.map((x) => ({ id: x.id, label: t(x.label) }))} value={trendTab} onChange={setTrendTab} />
                    </div>
                    <div className="h-[220px] w-full">
                        <ChartWrapper width="100%" height="100%">
                            <LineChart data={(trends[trendTab] || []).map((v, i) => ({ day: DAYS[i] || `D${i + 1}`, value: v }))} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                                <CartesianGrid {...GRID_PROPS} />
                                <XAxis dataKey="day" {...AXIS_PROPS} dy={8} />
                                <YAxis {...AXIS_PROPS} allowDecimals={false} width={32} />
                                <Tooltip content={<SheetTooltip />} cursor={{ stroke: 'var(--color-border-strong)' }} />
                                <Line type="monotone" dataKey="value" name={t(TRENDS.find((x) => x.id === trendTab).label)} stroke={series[0]} strokeWidth={2} dot={{ r: 3, fill: series[0], strokeWidth: 0 }} activeDot={{ r: 4, strokeWidth: 0 }} />
                            </LineChart>
                        </ChartWrapper>
                    </div>
                </DashPanel>

                <section className="panel col-span-12 lg:col-span-4">
                    <div className="panel-head"><h2 className="text-[15px] font-semibold text-primary">{t('Compared with the team')}</h2></div>
                    <table className="w-full text-[14px]">
                        <thead>
                            <tr className="border-b border-border bg-surface-elevated text-[13px] text-muted">
                                <th className="h-10 pl-5 pr-3 text-left font-normal"><span className="sr-only">{t('Measure')}</span></th>
                                <th className="px-3 text-right font-normal">{t('This person')}</th>
                                <th className="pl-3 pr-5 text-right font-normal">{t('Team average')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border-subtle">
                            {bench.map((b) => (
                                <tr key={b.label} className="h-[52px]">
                                    <td className="pl-5 pr-3 text-secondary">{b.label}</td>
                                    <td className={`px-3 text-right font-medium tabular-nums ${b.me >= b.team ? 'text-success' : 'text-error'}`}>{b.me}{b.suffix || ''}</td>
                                    <td className="pl-3 pr-5 text-right text-secondary tabular-nums">{Math.round(b.team * 10) / 10}{b.suffix || ''}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </section>
            </div>
        </div>
    );
}
