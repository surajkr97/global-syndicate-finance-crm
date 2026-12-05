'use client';

import { useState, useEffect, useCallback } from 'react';
import api from '../../../services/api';
import { Fragment } from 'react';
import { ChevronRight, AlertTriangle, RefreshCw, Search } from 'lucide-react';
import { useT } from '../../../contexts/LocaleContext';
import Tabs from '../../../components/ui/Tabs';
import SearchBox from '../../../components/ui/SearchBox';

export default function MDInvoicesPage() {
    const t = useT();
    const [loading, setLoading] = useState(true);
    const [invoices, setInvoices] = useState([]);
    const [error, setError] = useState(null);
    const [filter, setFilter] = useState('All');
    const [searchQuery, setSearchQuery] = useState('');
    const [expandedId, setExpandedId] = useState(null);

    const fetchInvoices = useCallback(async () => {
        try {
            setLoading(true);
            setError(null);
            const res = await api.get('/md/invoices');
            setInvoices(res.data.invoices || []);
        } catch (err) {
            console.error("Failed to fetch MD invoices", err);
            setError(err?.response?.data?.detail || err?.message || 'Failed to load invoices.');
            setInvoices([]);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchInvoices();
    }, [fetchInvoices]);

    if (loading) return <InvoicesSkeleton />;

    if (error) {
        return (
            <div className="px-6 py-12 bg-page min-h-screen flex items-start justify-center">
                <div className="panel p-8 text-center max-w-md">
                    <AlertTriangle size={28} className="text-error mx-auto mb-4" />
                    <p className="text-[14px] text-primary mb-4">{error}</p>
                    <button type="button" onClick={fetchInvoices} className="btn btn-secondary">
                        <RefreshCw size={14} aria-hidden="true" />
                        {t('Retry')}
                    </button>
                </div>
            </div>
        );
    }

    const filteredInvoices = invoices.filter(inv => {
        const matchesFilter = filter === 'All' || inv.status === filter;
        const matchesSearch = (inv.client || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
            String(inv.id || '').toLowerCase().includes(searchQuery.toLowerCase());
        return matchesFilter && matchesSearch;
    });

    const statusCounts = {
        All: invoices.length,
        Draft: invoices.filter(i => i.status === 'Draft').length,
        Sent: invoices.filter(i => i.status === 'Sent').length,
        Pending: invoices.filter(i => i.status === 'Pending').length,
        Paid: invoices.filter(i => i.status === 'Paid').length,
        Overdue: invoices.filter(i => i.status === 'Overdue').length
    };

    const figures = [
        { label: 'All invoices', value: invoices.length, color: 'text-primary' },
        { label: 'Paid', value: statusCounts.Paid, color: 'text-success' },
        { label: 'Waiting for payment', value: statusCounts.Pending + statusCounts.Sent, color: 'text-primary' },
        { label: 'Overdue', value: statusCounts.Overdue, color: statusCounts.Overdue > 0 ? 'text-error' : 'text-primary' },
    ];

    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
            <div className="page-header">
                <div>
                    <h1 className="page-title">{t('Invoices')}</h1>
                    <p className="page-subtitle">{t('Every invoice raised, and whether it has been paid')}</p>
                </div>
                <dl className="flex items-stretch rounded-lg border border-border bg-surface divide-x divide-border">
                    {figures.map((f) => (
                        <div key={f.label} className="px-5 py-2 min-w-[96px]">
                            <dd className={`text-[22px] leading-tight font-semibold tabular-nums ${f.color}`} style={{ fontStretch: '90%' }}>{f.value}</dd>
                            <dt className="text-[13px] text-muted whitespace-nowrap">{t(f.label)}</dt>
                        </div>
                    ))}
                </dl>
            </div>

            <div className="page-body">
                <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-border">
                    <Tabs
                        className="flex-1 min-w-[15rem]"
                        label={t('Invoice status')}
                        value={filter}
                        onChange={setFilter}
                        tabs={['All', 'Draft', 'Sent', 'Pending', 'Paid', 'Overdue'].map((status) => ({
                            id: status,
                            label: t(status),
                            count: statusCounts[status],
                        }))}
                    />
                    <SearchBox
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={t('Search by client or invoice number')}
                        className="w-full sm:w-72 mb-1.5"
                    />
                </div>

                <div className="panel mt-4">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-[14px]">
                            <thead>
                                <tr className="border-b border-border bg-surface-elevated text-[13px] text-muted">
                                    <th className="h-10 pl-5 pr-3 font-normal whitespace-nowrap">{t('Invoice')}</th>
                                    <th className="px-3 font-normal">{t('Client')}</th>
                                    <th className="px-3 font-normal whitespace-nowrap">{t('Sales rep')}</th>
                                    <th className="px-3 font-normal text-right whitespace-nowrap">{t('Amount')}</th>
                                    <th className="px-3 font-normal whitespace-nowrap">{t('Status')}</th>
                                    <th className="px-3 font-normal whitespace-nowrap">{t('Due date')}</th>
                                    <th className="px-3 font-normal whitespace-nowrap">{t('Payment')}</th>
                                    <th className="pr-5 w-10"><span className="sr-only">{t('Details')}</span></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border-subtle">
                                {filteredInvoices.map((invoice) => (
                                    <Fragment key={invoice.id}>
                                        <tr
                                            onClick={() => setExpandedId(expandedId === invoice.id ? null : invoice.id)}
                                            className="group hover:bg-surface-elevated cursor-pointer h-[52px]"
                                        >
                                            <td className="pl-5 pr-3 text-primary font-medium whitespace-nowrap tabular-nums">{invoice.id}</td>
                                            <td className="px-3 text-primary">{invoice.client}</td>
                                            <td className="px-3 text-secondary whitespace-nowrap">{invoice.sales_rep_name || t('System')}</td>
                                            <td className="px-3 text-right font-medium text-primary tabular-nums whitespace-nowrap">{invoice.amount}</td>
                                            <td className="px-3"><InvoiceStatusBadge status={invoice.status} t={t} /></td>
                                            <td className="px-3 text-secondary whitespace-nowrap tabular-nums">{invoice.dueDate}</td>
                                            <td className="px-3"><PaymentStatusBadge status={invoice.paymentStatus} t={t} /></td>
                                            <td className="pr-5 text-right">
                                                <button
                                                    type="button"
                                                    aria-label={t('Show details')}
                                                    aria-expanded={expandedId === invoice.id}
                                                    onClick={(e) => { e.stopPropagation(); setExpandedId(expandedId === invoice.id ? null : invoice.id); }}
                                                    className="p-1 rounded text-muted group-hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                                                >
                                                    <ChevronRight size={16} className={expandedId === invoice.id ? 'rotate-90 text-accent' : ''} />
                                                </button>
                                            </td>
                                        </tr>
                                        {expandedId === invoice.id && (
                                            <tr>
                                                <td colSpan={8} className="bg-surface-elevated px-5 py-5">
                                                    <dl className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-4">
                                                        <DetailField label={t('Invoice number')} value={invoice.id} />
                                                        <DetailField label={t('Client')} value={invoice.client || 'N/A'} />
                                                        <DetailField label={t('Amount')} value={invoice.amount || '₹0'} highlight />
                                                        <DetailField label={t('Status')} value={invoice.status || 'Unknown'} />
                                                        <DetailField label={t('Due date')} value={invoice.dueDate || 'N/A'} />
                                                        <DetailField label={t('Sales rep')} value={invoice.sales_rep_name || t('System')} />
                                                        <DetailField label={t('Payment')} value={invoice.paymentStatus || 'Pending'} />
                                                        <DetailField label={t('Linked sale')} value={invoice.linkedSale || t('None')} />
                                                    </dl>
                                                    {invoice.items && invoice.items.length > 0 && (
                                                        <div className="mt-4 pt-4 border-t border-border">
                                                            <h4 className="text-[13px] text-muted mb-2">{t('Line items')}</h4>
                                                            <div className="space-y-1">
                                                                {invoice.items.map((item, ii) => (
                                                                    <div key={ii} className="flex justify-between text-[14px] py-1">
                                                                        <span className="text-secondary">{item.description || item.name || `Item ${ii + 1}`}</span>
                                                                        <span className="font-medium text-primary tabular-nums">{item.quantity || 1} × ₹{item.unit_price || item.price || 0}</span>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    )}
                                                </td>
                                            </tr>
                                        )}
                                    </Fragment>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {filteredInvoices.length === 0 && (
                        <div className="flex flex-col items-center justify-center py-16">
                            <Search size={20} className="text-muted mb-2" aria-hidden="true" />
                            <p className="text-[14px] text-muted">{t('No invoices match.')}</p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

// --- SUBCOMPONENTS ---

function InvoiceStatusBadge({ status, t }) {
    const maps = {
        Paid: 'badge-success',
        Pending: 'badge-warning',
        Sent: 'badge-info',
        Overdue: 'badge-error',
        Draft: 'badge-neutral',
    };
    return <span className={`badge ${maps[status] || maps.Draft}`}>{t(status || 'Draft')}</span>;
}

function PaymentStatusBadge({ status, t }) {
    if (status === 'Settled') {
        return (
            <span className="inline-flex items-center gap-1.5 text-[14px] text-success">
                <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-success" />
                {t('Settled')}
            </span>
        );
    }
    if (status === 'Awaiting') {
        return (
            <span className="inline-flex items-center gap-1.5 text-[14px] text-muted">
                <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-border-strong" />
                {t('Awaiting')}
            </span>
        );
    }
    return <span className="text-muted">–</span>;
}

function DetailField({ label, value, highlight }) {
    return (
        <div>
            <dt className="text-[13px] text-muted mb-0.5">{label}</dt>
            <dd className={`text-[14px] ${highlight ? 'font-semibold text-primary' : 'text-primary'}`}>{value}</dd>
        </div>
    );
}

function InvoicesSkeleton() {
    return (
        <div className="px-6 py-8 space-y-6 animate-pulse bg-page min-h-screen">
            <div className="h-8 w-48 bg-surface-elevated rounded" />
            <div className="h-[400px] bg-surface border border-border rounded-[10px]" />
        </div>
    );
}
