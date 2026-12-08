'use client';

import { useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import api from '../../../services/api';
import { ChevronRight, Plus } from 'lucide-react';
import CreateOrderModal from '../../../components/shared/CreateOrderModal';
import { useT } from '../../../contexts/LocaleContext';
import Tabs from '../../../components/ui/Tabs';
import SearchBox from '../../../components/ui/SearchBox';
import StatementStrip from '../../../components/dashboard/StatementStrip';
import { inr } from '../../../components/dashboard/format';
import PageHead, { LoadingBlock } from '../../../components/insights/PageHead';

export default function SalesOrdersPage() {
    const t = useT();
    const router = useRouter();
    const searchParams = useSearchParams();
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [invoices, setInvoices] = useState([]);
    const [filter, setFilter] = useState('All');
    const [searchQuery, setSearchQuery] = useState('');
    const [showCreateModal, setShowCreateModal] = useState(false);

    const fetchInvoices = async () => {
        try {
            setLoading(true);
            setFailed(false);
            // The backend endpoint `/invoices` is already scoped in invoices.py to only 
            // return the current user's explicitly generated invoices if role == 'sales'
            const clientId = searchParams?.get('clientId');
            const res = await api.get('/invoices', { params: clientId ? { client_id: clientId } : undefined });
            const mappedInvoices = (res.data.items || []).map(inv => ({
                ...inv,
                db_id: inv.id,
                id: inv.invoice_number,
                dueDate: inv.due_date,
                originDate: inv.issued_date,
            }));
            setInvoices(mappedInvoices);
        } catch (err) {
            console.error("Failed to fetch sourced orders", err);
            setFailed(true);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchInvoices(); }, [searchParams]);

    const createButton = (
        <button onClick={() => setShowCreateModal(true)} className="btn btn-primary">
            <Plus size={16} aria-hidden="true" />
            {t('Create Order')}
        </button>
    );

    if (loading) {
        return <div className="min-h-[calc(100vh-56px)] bg-page"><PageHead title={t('Orders')} subtitle={t('Orders you generated')} /><LoadingBlock /></div>;
    }

    const filteredInvoices = invoices.filter(inv => {
        const matchesFilter = filter === 'All' || inv.status === filter || (filter === 'Pending' && inv.status === 'Sent');
        const matchesSearch = (inv.client || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
            (inv.id || '').toLowerCase().includes(searchQuery.toLowerCase());
        return matchesFilter && matchesSearch;
    });

    const statusCounts = {
        All: invoices.length,
        Draft: invoices.filter(i => i.status === 'Draft').length,
        Pending: invoices.filter(i => i.status === 'Sent' || i.status === 'Pending').length,
        Paid: invoices.filter(i => i.status === 'Paid').length,
    };

    const totalRevenueSourced = invoices.filter(i => i.status !== 'Cancelled').reduce((sum, inv) => sum + (inv.total || 0), 0);
    const badgeClass = { Paid: 'badge-success', Pending: 'badge-warning', Sent: 'badge-warning', Overdue: 'badge-error', Draft: 'badge-neutral' };

    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
            <PageHead title={t('Orders')} subtitle={t('Orders you generated')}>{createButton}</PageHead>

            <div className="page-body space-y-5">
                {failed && (
                    <div role="alert" className="flex items-center justify-between gap-3 rounded-md border border-error/30 bg-error/10 px-4 py-3 text-[14px] text-error">
                        <span>{t('Orders could not be loaded.')}</span>
                        <button type="button" onClick={fetchInvoices} className="font-medium underline">{t('Try again')}</button>
                    </div>
                )}

                <StatementStrip
                    title={t('Summary')}
                    items={[
                        { key: 'value', label: t('Total value'), value: inr(totalRevenueSourced) },
                        { key: 'paid', label: t('Paid'), value: statusCounts.Paid },
                        { key: 'pending', label: t('Waiting for Purchase approval'), value: statusCounts.Pending },
                        { key: 'draft', label: t('Drafts not yet sent'), value: statusCounts.Draft },
                    ]}
                />

                <div>
                    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-border">
                        <Tabs
                            className="min-w-[15rem] flex-1"
                            label={t('Order status')}
                            value={filter}
                            onChange={setFilter}
                            tabs={['All', 'Draft', 'Pending', 'Paid'].map((status) => ({ id: status, label: t(status), count: statusCounts[status] }))}
                        />
                        <SearchBox
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder={t('Search by client or order number')}
                            className="mb-1.5 w-full sm:w-72"
                        />
                    </div>

                    <div className="panel mt-4">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-[14px]">
                                <thead>
                                    <tr className="border-b border-border bg-surface-elevated text-[13px] text-muted">
                                        <th className="h-10 pl-5 pr-3 font-normal">{t('Order')}</th>
                                        <th className="px-3 font-normal">{t('Client')}</th>
                                        <th className="px-3 text-right font-normal">{t('Value')}</th>
                                        <th className="px-3 font-normal">{t('Status')}</th>
                                        <th className="px-3 font-normal">{t('Issued on')}</th>
                                        <th className="w-10 pr-5"><span className="sr-only">{t('Open')}</span></th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border-subtle">
                                    {filteredInvoices.map((invoice) => (
                                        <tr
                                            key={invoice.db_id}
                                            onClick={() => router.push(`/sales/invoices/${encodeURIComponent(invoice.db_id)}`)}
                                            className="group h-[52px] cursor-pointer hover:bg-surface-elevated"
                                        >
                                            <td className="whitespace-nowrap pl-5 pr-3 font-medium text-primary tabular-nums">{invoice.id}</td>
                                            <td className="px-3 text-primary">{invoice.client}</td>
                                            <td className="whitespace-nowrap px-3 text-right font-medium text-primary tabular-nums">{inr(invoice.total || 0)}</td>
                                            <td className="px-3"><span className={`badge ${badgeClass[invoice.status] || 'badge-neutral'}`}>{t(invoice.status)}</span></td>
                                            <td className="whitespace-nowrap px-3 text-secondary tabular-nums">{invoice.originDate || '—'}</td>
                                            <td className="pr-5 text-right"><ChevronRight size={16} className="inline-block text-muted group-hover:text-accent" aria-hidden="true" /></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        {filteredInvoices.length === 0 && (
                            <div className="px-5 py-14 text-center">
                                <p className="text-[15px] font-medium text-primary">{invoices.length === 0 ? t('No orders yet') : t('No orders match')}</p>
                                <p className="mt-1 text-[14px] text-muted">{invoices.length === 0 ? t('Create an order for a client and it will show here.') : t('Try another status or a different search.')}</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            <CreateOrderModal
                isOpen={showCreateModal}
                onClose={() => setShowCreateModal(false)}
                onCreated={() => { setShowCreateModal(false); fetchInvoices(); }}
                endpoint="/invoices"
            />
        </div>
    );
}
