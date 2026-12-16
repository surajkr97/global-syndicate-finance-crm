'use client';

import { useState, useEffect } from 'react';
import api from '../../../services/api';
import Link from 'next/link';
import { ChevronRight, Calendar } from 'lucide-react';
import { useT } from '../../../contexts/LocaleContext';
import StatementStrip from '../../../components/dashboard/StatementStrip';
import DashPanel from '../../../components/dashboard/DashPanel';
import { useChartColors } from '../../../components/dashboard/chartTheme';
import { inr } from '../../../components/dashboard/format';

export default function PurchaseDashboard() {
    const t = useT();
    const colors = useChartColors();
    const [loading, setLoading] = useState(true);
    const [data, setData] = useState(null);
    const [error, setError] = useState(null);

    useEffect(() => {
        const fetchDashboard = async () => {
            try {
                setLoading(true);
                setError(null);
                const res = await api.get('/purchase/dashboard');
                const apiData = res.data;

                // Bridge backend to rich UI format
                const enrichedData = {
                    kpis: apiData.kpis || [],
                    approvalQueue: apiData.approval_queue || [],
                    invoiceHealth: apiData.invoice_health || { paid: 0, pending: 0, overdue: 0, draft: 0 },
                    monitoringHighlights: [] // Backend /monitoring endpoint can fill this later
                };

                setData(enrichedData);
            } catch (err) {
                console.error("Failed to fetch purchase dashboard", err);
                setError('Unable to load purchase dashboard. Please try again.');
            } finally {
                setLoading(false);
            }
        };
        fetchDashboard();
    }, []);

    if (loading) return <DashboardSkeleton />;

    if (error) {
        return (
            <div className="flex h-[calc(100vh-56px)] items-center justify-center bg-page">
                <div className="flex flex-col items-center gap-3">
                    <div className="text-[13px] text-error">{error}</div>
                    <button type="button" onClick={() => window.location.reload()} className="btn btn-primary">
                        Retry
                    </button>
                </div>
            </div>
        );
    }

    const totalInvoices = data.invoiceHealth.paid + data.invoiceHealth.pending + data.invoiceHealth.overdue + data.invoiceHealth.draft;
    const stripItems = data.kpis.map((kpi) => ({
        key: kpi.id,
        label: kpi.label,
        value: kpi.value,
        hint: kpi.change ? `${kpi.trend === 'up' ? 'Up' : kpi.trend === 'down' ? 'Down' : 'Change'} ${kpi.change}` : undefined,
        href: kpi.route,
    }));

    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Purchase</h1>
                    <p className="page-subtitle">Approvals, invoices and payments</p>
                </div>
                <button type="button" className="btn btn-secondary">
                    <Calendar size={14} />
                    {t('Last 30 days')}
                </button>
            </div>

            <div className="page-body space-y-5">
                <div className="grid grid-cols-12 items-start gap-5">
                    <DashPanel
                        className="col-span-12 lg:col-span-8"
                        title={t('Orders waiting for your approval')}
                        subtitle={data.approvalQueue.length > 0 ? `${data.approvalQueue.length}` : undefined}
                        actionHref="/purchase/sales"
                        actionLabel={t('See all orders')}
                    >
                        {data.approvalQueue.length === 0 ? (
                            <p className="px-5 py-12 text-center text-[14px] text-muted">
                                {t('No orders waiting. Orders sent by sales for approval will appear here.')}
                            </p>
                        ) : (
                            <ul className="divide-y divide-border-subtle">
                                {data.approvalQueue.map((item) => (
                                    <li key={item.id}>
                                        <Link
                                            href={`/purchase/sales/${item.id}`}
                                            className="group flex min-h-[60px] items-center gap-4 px-5 py-3 transition-colors hover:bg-surface-elevated focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                                        >
                                            <span
                                                className={`h-2 w-2 shrink-0 rounded-full ${item.priority === 'high' ? 'bg-error' : item.priority === 'medium' ? 'bg-brass' : 'bg-border-strong'}`}
                                                aria-hidden="true"
                                            />
                                            <div className="min-w-0 flex-1">
                                                <div className="truncate text-[15px] font-medium text-primary">{item.client}</div>
                                                <div className="mt-0.5 truncate text-[13px] text-muted">{[item.salesperson, item.date].filter(Boolean).join(', ')}</div>
                                            </div>
                                            <span className="shrink-0 text-[15px] font-medium tabular-nums text-primary">{inr(item.amount)}</span>
                                            <ChevronRight size={14} className="shrink-0 text-border-strong group-hover:text-accent" aria-hidden="true" />
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </DashPanel>

                    <div className="col-span-12 space-y-5 lg:col-span-4">
                        <DashPanel
                            title={t('Invoices')}
                            subtitle={`${totalInvoices} ${t('in total')}`}
                            actionHref="/purchase/invoices"
                            actionLabel={t('All invoices')}
                            bodyClassName="space-y-4 px-5 py-4"
                        >
                            <InvoiceHealthBar label={t('Paid')} value={data.invoiceHealth.paid} total={totalInvoices} color={colors.status.good} />
                            <InvoiceHealthBar label={t('Waiting for payment')} value={data.invoiceHealth.pending} total={totalInvoices} color={colors.status.warn} />
                            <InvoiceHealthBar label={t('Overdue')} value={data.invoiceHealth.overdue} total={totalInvoices} color={colors.status.bad} />
                            <InvoiceHealthBar label={t('Draft')} value={data.invoiceHealth.draft} total={totalInvoices} color={colors.status.none} />
                        </DashPanel>

                        <DashPanel title={t('Go to')}>
                            <ul className="divide-y divide-border-subtle">
                                {[
                                    { label: t('Review orders'), href: '/purchase/sales' },
                                    { label: t('Manage invoices'), href: '/purchase/invoices' },
                                    { label: t('Monitoring'), href: '/purchase/monitoring' },
                                ].map((link) => (
                                    <li key={link.href}>
                                        <Link
                                            href={link.href}
                                            className="group flex min-h-[48px] items-center justify-between px-5 transition-colors hover:bg-surface-elevated focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                                        >
                                            <span className="text-[14px] text-primary">{link.label}</span>
                                            <ChevronRight size={14} className="text-border-strong group-hover:text-accent" aria-hidden="true" />
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </DashPanel>
                    </div>
                </div>

                {stripItems.length > 0 && <StatementStrip title={t('Summary')} items={stripItems} />}

                {data.monitoringHighlights.length > 0 && (
                    <DashPanel title={t('Alerts')} actionHref="/purchase/monitoring" actionLabel={t('Monitoring')}>
                        <ul className="divide-y divide-border-subtle">
                            {data.monitoringHighlights.map((item) => (
                                <li key={item.id} className="flex min-h-[52px] items-center justify-between gap-4 px-5">
                                    <span className="flex items-center gap-3 text-[14px] text-primary">
                                        <span className={`h-2 w-2 rounded-full ${item.severity === 'High' ? 'bg-error' : 'bg-brass'}`} aria-hidden="true" />
                                        {item.title}
                                    </span>
                                    <span className="text-[13px] tabular-nums text-muted">{item.time}</span>
                                </li>
                            ))}
                        </ul>
                    </DashPanel>
                )}
            </div>
        </div>
    );
}

function InvoiceHealthBar({ label, value, total, color }) {
    const percentage = total > 0 ? Math.round((value / total) * 100) : 0;
    return (
        <div>
            <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[14px] text-primary">{label}</span>
                <span className="text-[14px] font-medium tabular-nums text-primary">{value}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-surface-elevated" aria-hidden="true">
                <div className="h-full rounded-full" style={{ width: `${percentage}%`, background: color }} />
            </div>
        </div>
    );
}

function DashboardSkeleton() {
    return (
        <div className="min-h-screen bg-page">
            <div className="page-header">
                <div className="space-y-2">
                    <div className="h-7 w-32 rounded bg-surface-elevated" />
                    <div className="h-4 w-52 rounded bg-surface-elevated" />
                </div>
            </div>
            <div className="page-body animate-pulse space-y-5">
                <div className="grid grid-cols-12 gap-5">
                    <div className="col-span-12 h-[320px] rounded-[10px] border border-border bg-surface lg:col-span-8" />
                    <div className="col-span-12 h-[320px] rounded-[10px] border border-border bg-surface lg:col-span-4" />
                </div>
                <div className="h-[120px] rounded-[10px] border border-border bg-surface" />
            </div>
        </div>
    );
}
