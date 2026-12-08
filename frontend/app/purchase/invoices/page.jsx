'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import api from '../../../services/api';
import { ChevronRight, FilePlus } from 'lucide-react';
import CreateOrderModal from '../../../components/shared/CreateOrderModal';
import { useT } from '../../../contexts/LocaleContext';
import Tabs from '../../../components/ui/Tabs';
import SearchBox from '../../../components/ui/SearchBox';
import StatementStrip from '../../../components/dashboard/StatementStrip';
import { inr } from '../../../components/dashboard/format';
import PageHead, { PageMessage, LoadingBlock } from '../../../components/insights/PageHead';

export default function PurchaseInvoicesPage() {
    const t = useT();
    const router = useRouter();
    const [loading, setLoading] = useState(true);
    const [invoices, setInvoices] = useState([]);
    const [error, setError] = useState(null);
    const [filter, setFilter] = useState('All');
    const [searchQuery, setSearchQuery] = useState('');

    useEffect(() => {
        const fromLink = new URLSearchParams(window.location.search).get('search');
        if (fromLink) setSearchQuery(fromLink);
    }, []);
    const [showCreateModal, setShowCreateModal] = useState(false);

    const fetchInvoices = async () => {
        try {
            setLoading(true);
            setError(null);
            const res = await api.get('/purchase/invoices');
            const mappedInvoices = (res.data.invoices || []).map(inv => ({
                ...inv,
                id: inv.number || `UNKNOWN-${inv.id}`,
                db_id: inv.id,
                dueDate: inv.due,
                originDate: inv.issued,
                status: inv.status.charAt(0).toUpperCase() + inv.status.slice(1)
            }));
            setInvoices(mappedInvoices);
        } catch (err) {
            console.error("Failed to fetch purchase invoices", err);
            setError(err?.response?.data?.detail || err?.message || 'Invoices could not be loaded.');
            setInvoices([]);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchInvoices(); }, []);

    const title = t('Purchase invoices');
    const subtitle = t('Invoices waiting for your approval, and what has been paid');

    if (loading) return <div className="min-h-[calc(100vh-56px)] bg-page"><PageHead title={title} subtitle={subtitle} /><LoadingBlock /></div>;

    if (error) {
        return <div className="min-h-[calc(100vh-56px)] bg-page"><PageHead title={title} /><PageMessage title={t('Invoices could not be loaded')} body={error} action={t('Try again')} onAction={fetchInvoices} /></div>;
    }

    const filteredInvoices = invoices.filter(inv => {
        const matchesFilter = filter === 'All' || inv.status === filter;
        const matchesSearch = (inv.client || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
            (inv.id || '').toLowerCase().includes(searchQuery.toLowerCase());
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
    const badge = { Paid: 'badge-success', Pending: 'badge-warning', Sent: 'badge-info', Overdue: 'badge-error', Draft: 'badge-neutral' };

    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
            <PageHead title={title} subtitle={subtitle}>
                <button onClick={() => setShowCreateModal(true)} className="btn btn-primary">
                    <FilePlus size={15} aria-hidden="true" />
                    {t('New entry')}
                </button>
            </PageHead>

            <div className="page-body space-y-5">
                <StatementStrip
                    title={t('Summary')}
                    items={[
                        { key: 'all', label: t('All invoices'), value: invoices.length },
                        { key: 'paid', label: t('Paid'), value: statusCounts.Paid },
                        { key: 'wait', label: t('Waiting for payment'), value: statusCounts.Pending + statusCounts.Sent },
                        { key: 'over', label: t('Overdue'), value: statusCounts.Overdue, tone: statusCounts.Overdue > 0 ? 'error' : undefined },
                    ]}
                />

                <div>
                    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-border">
                        <Tabs
                            className="min-w-[15rem] flex-1"
                            label={t('Invoice status')}
                            value={filter}
                            onChange={setFilter}
                            tabs={['All', 'Draft', 'Sent', 'Pending', 'Paid', 'Overdue'].map((status) => ({ id: status, label: t(status), count: statusCounts[status] }))}
                        />
                        <SearchBox value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder={t('Search by client or invoice number')} className="mb-1.5 w-full sm:w-72" />
                    </div>

                    <div className="panel mt-4">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-[14px]">
                                <thead>
                                    <tr className="border-b border-border bg-surface-elevated text-[13px] text-muted">
                                        <th className="h-10 pl-5 pr-3 font-normal">{t('Invoice')}</th>
                                        <th className="px-3 font-normal">{t('Client')}</th>
                                        <th className="px-3 font-normal">{t('Sales rep')}</th>
                                        <th className="px-3 text-right font-normal">{t('Amount')}</th>
                                        <th className="px-3 font-normal">{t('Status')}</th>
                                        <th className="px-3 font-normal">{t('Due date')}</th>
                                        <th className="px-3 font-normal">{t('Issued on')}</th>
                                        <th className="px-3 font-normal">{t('Payment')}</th>
                                        <th className="w-10 pr-5"><span className="sr-only">{t('Open')}</span></th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border-subtle">
                                    {filteredInvoices.map((invoice) => (
                                        <tr
                                            key={invoice.db_id}
                                            onClick={() => router.push(`/purchase/invoices/${encodeURIComponent(invoice.db_id)}`)}
                                            className="group h-[52px] cursor-pointer hover:bg-surface-elevated"
                                        >
                                            <td className="whitespace-nowrap pl-5 pr-3 font-medium text-primary tabular-nums">{invoice.id}</td>
                                            <td className="px-3 text-primary">{invoice.client}</td>
                                            <td className="whitespace-nowrap px-3 text-secondary">{invoice.sales_rep_name || t('System')}</td>
                                            <td className="whitespace-nowrap px-3 text-right font-medium text-primary tabular-nums">{inr(invoice.amount || 0)}</td>
                                            <td className="px-3"><span className={`badge ${badge[invoice.status] || 'badge-neutral'}`}>{t(invoice.status)}</span></td>
                                            <td className="whitespace-nowrap px-3 text-secondary tabular-nums">{invoice.dueDate || '—'}</td>
                                            <td className="whitespace-nowrap px-3 text-secondary tabular-nums">{invoice.originDate || '—'}</td>
                                            <td className="whitespace-nowrap px-3 text-secondary">
                                                {invoice.status === 'Paid' ? <span className="text-success">{t('Paid')}</span> : invoice.status === 'Draft' ? '—' : t('Waiting')}
                                            </td>
                                            <td className="pr-5 text-right"><ChevronRight size={16} className="inline-block text-muted group-hover:text-accent" aria-hidden="true" /></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        {filteredInvoices.length === 0 && (
                            <div className="px-5 py-14 text-center">
                                <p className="text-[15px] font-medium text-primary">{invoices.length === 0 ? t('No invoices yet') : t('No invoices match')}</p>
                                <p className="mt-1 text-[14px] text-muted">{invoices.length === 0 ? t('Invoices from sales appear here for approval.') : t('Try another status or a different search.')}</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            <CreateOrderModal
                isOpen={showCreateModal}
                onClose={() => setShowCreateModal(false)}
                onCreated={() => { setShowCreateModal(false); fetchInvoices(); }}
                endpoint="/purchase/invoices"
            />
        </div>
    );
}
