'use client';

import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import api from '../../services/api';
import InvoiceGstSummary from './InvoiceGstSummary';
import ShareLinkControls from '../portal/ShareLinkControls';
import { ArrowLeft, CheckCircle, Clock, FileDown, BookMarked } from 'lucide-react';
import { useT } from '../../contexts/LocaleContext';

export default function InvoiceDetailPage() {
    const t = useT();
    const router = useRouter();
    const params = useParams();
    const [loading, setLoading] = useState(true);
    const [invoice, setInvoice] = useState(null);
    const [accounting, setAccounting] = useState(null);
    const [actionError, setActionError] = useState('');
    const [busy, setBusy] = useState(false);

    const hydrate = (d) => {
        const fmt = (v) => `₹${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
        const statusMap = { paid: 'Paid', pending: 'Pending', overdue: 'Overdue', draft: 'Draft', sent: 'Sent' };
        const st = statusMap[(d.status || '').toLowerCase()] || d.status || 'Draft';

        const timeline = [];
        if (d.issued) timeline.push({ date: d.issued, event: 'Invoice created', status: 'complete' });
        if (st === 'Pending' || st === 'Overdue' || st === 'Paid')
            timeline.push({ date: d.issued, event: 'Invoice sent', status: 'complete' });
        if (d.due) timeline.push({ date: d.due, event: 'Payment due', status: st === 'Paid' ? 'complete' : 'pending' });
        if (st === 'Paid') timeline.push({ date: d.due, event: 'Payment received', status: 'complete' });
        else timeline.push({ date: null, event: 'Payment received', status: 'upcoming' });

        return {
            id: d.number,
            db_id: d.id,
            share_active: d.share_active,
            status: st,
            irn: d.irn || '',
            ackNo: d.ack_no || '',
            client: {
                name: d.client?.name || 'Unknown',
                contact: d.client?.name || '',
                email: d.client?.email || '',
                phone: '',
                address: d.client?.address || ''
            },
            amount: fmt(d.total),
            subtotal: fmt(d.subtotal),
            tax: fmt(d.tax),
            cgst: fmt(d.cgst),
            sgst: fmt(d.sgst),
            igst: fmt(d.igst),
            taxMode: d.tax_mode,
            sellerGstin: d.seller_gstin || '',
            buyerGstin: d.buyer_gstin || '',
            placeOfSupply: d.place_of_supply || '',
            dueDate: d.due || '',
            issueDate: d.issued || '',
            paymentTerms: 'Net 30',
            paymentTimeline: timeline,
            items: (d.items || []).map(i => ({
                description: i.description,
                qty: i.quantity || 1,
                unitPrice: fmt(i.unit_price),
                total: fmt(i.total),
                hsn: i.hsn || '',
            }))
        };
    };

    useEffect(() => {
        let cancelled = false;
        const fetchInvoice = async () => {
            try {
                const res = await api.get(`/invoices/${params.invoiceId}`);
                let acc = null;
                try {
                    const accRes = await api.get(`/invoices/${params.invoiceId}/accounting`);
                    acc = accRes.data;
                } catch {
                    acc = null;
                }
                if (!cancelled) {
                    setInvoice(hydrate(res.data));
                    setAccounting(acc);
                }
            } catch (err) {
                console.error('Failed to fetch invoice:', err);
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        setLoading(true);
        fetchInvoice();
        return () => { cancelled = true; };
    }, [params.invoiceId]);

    const refetchInvoice = async () => {
        try {
            const res = await api.get(`/invoices/${params.invoiceId}`);
            setInvoice(hydrate(res.data));
            try {
                const accRes = await api.get(`/invoices/${params.invoiceId}/accounting`);
                setAccounting(accRes.data);
            } catch {
                setAccounting(null);
            }
        } catch (err) {
            console.error('Failed to refetch invoice:', err);
        }
    };

    const syncAccounting = async () => {
        setActionError('');
        setBusy(true);
        try {
            const res = await api.post(`/invoices/${invoice.db_id}/sync`);
            setAccounting(res.data);
        } catch (err) {
            const detail = err.response?.data?.detail;
            setActionError(typeof detail === 'string' ? detail : 'Could not sync to accounting');
        } finally {
            setBusy(false);
        }
    };

    const downloadPdf = async () => {
        setActionError('');
        setBusy(true);
        try {
            const res = await api.get(`/invoices/${invoice.db_id}/pdf`, { responseType: 'blob' });
            const url = window.URL.createObjectURL(res.data);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${invoice.id || 'invoice'}.pdf`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(url);
        } catch (err) {
            setActionError(err.response?.data?.detail || 'Could not download PDF');
        } finally {
            setBusy(false);
        }
    };

    const generateIrn = async () => {
        setActionError('');
        setBusy(true);
        try {
            await api.post(`/invoices/${invoice.db_id}/einvoice`);
            await refetchInvoice();
        } catch (err) {
            const detail = err.response?.data?.detail;
            setActionError(typeof detail === 'string' ? detail : 'Could not generate IRN');
        } finally {
            setBusy(false);
        }
    };

    const goBack = () => {
        router.back();
    };

    if (loading) return <DetailSkeleton />;

    if (!invoice) return (
        <div className="min-h-full bg-page px-6 py-10">
            <div className="panel max-w-xl px-6 py-8">
                <h2 className="text-[17px] font-semibold text-primary">{t('Invoice not found')}</h2>
                <p className="mt-1 text-[14px] text-muted">{t('This invoice does not exist, or you cannot see it.')}</p>
                <button type="button" onClick={goBack} className="btn btn-secondary mt-5">{t('Go back')}</button>
            </div>
        </div>
    );

    const btnBusy = 'disabled:opacity-50';

    return (
        <div className="min-h-full bg-page pb-12">
            <header className="border-b border-border bg-surface">
                <div className="max-w-[90rem] px-6 pb-5 pt-4">
                    <button
                        type="button"
                        onClick={goBack}
                        className="-ml-1 mb-3 inline-flex items-center gap-1.5 rounded px-1 text-[13px] text-muted hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                    >
                        <ArrowLeft size={14} aria-hidden="true" /> {t('Back')}
                    </button>
                    <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-3">
                                <h1 className="text-[30px] font-semibold leading-[1.1] text-primary tabular-nums" style={{ fontStretch: '90%', letterSpacing: '-0.015em' }}>{invoice.id}</h1>
                                <StatusBadge status={invoice.status} t={t} />
                            </div>
                            <p className="mt-2 text-[14px] text-secondary">{invoice.client.name}</p>
                        </div>
                        <div className="sm:text-right">
                            <div className="text-[32px] font-semibold leading-none text-primary tabular-nums" style={{ fontStretch: '90%', letterSpacing: '-0.01em' }}>{invoice.amount}</div>
                            <div className="mt-1.5 text-[14px] text-muted">{t('Due on')} <span className="tabular-nums text-secondary">{invoice.dueDate || '—'}</span></div>
                        </div>
                    </div>
                    <div className="mt-4 flex flex-wrap items-center gap-2">
                        <button type="button" onClick={downloadPdf} disabled={busy} className={`btn btn-secondary ${btnBusy}`}>
                            <FileDown size={15} aria-hidden="true" />
                            {t('Download PDF')}
                        </button>
                        {invoice.sellerGstin && invoice.buyerGstin && !invoice.irn && (
                            <button type="button" onClick={generateIrn} disabled={busy} className={`btn btn-primary ${btnBusy}`}>
                                {t('Generate IRN')}
                            </button>
                        )}
                        <button type="button" onClick={syncAccounting} disabled={busy} className={`btn btn-secondary ${btnBusy}`}>
                            <BookMarked size={15} aria-hidden="true" />
                            {t('Sync to accounting')}
                        </button>
                        {actionError && <p role="alert" className="text-[14px] text-error">{actionError}</p>}
                    </div>
                </div>
            </header>

            <div className="grid max-w-[90rem] grid-cols-1 items-start gap-6 px-6 py-6 lg:grid-cols-[minmax(0,1fr)_380px]">
                <div className="min-w-0 space-y-6">
                    <section className="panel">
                        <div className="panel-head">
                            <h2 className="text-[16px] font-semibold text-primary">{t('Items')}</h2>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-[14px]">
                                <thead>
                                    <tr className="border-b border-border bg-surface-elevated text-[13px] text-muted">
                                        <th className="h-10 pl-5 pr-3 font-normal">{t('Description')}</th>
                                        <th className="px-3 font-normal">{t('HSN code')}</th>
                                        <th className="px-3 text-right font-normal">{t('Quantity')}</th>
                                        <th className="px-3 text-right font-normal">{t('Unit price')}</th>
                                        <th className="pl-3 pr-5 text-right font-normal">{t('Amount')}</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border-subtle">
                                    {invoice.items.map((item, i) => (
                                        <tr key={i} className="h-[52px]">
                                            <td className="pl-5 pr-3 text-primary">{item.description}</td>
                                            <td className="whitespace-nowrap px-3 text-secondary tabular-nums">{item.hsn || '—'}</td>
                                            <td className="whitespace-nowrap px-3 text-right text-secondary tabular-nums">{item.qty}</td>
                                            <td className="whitespace-nowrap px-3 text-right text-secondary tabular-nums">{item.unitPrice}</td>
                                            <td className="whitespace-nowrap pl-3 pr-5 text-right font-medium text-primary tabular-nums">{item.total}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <div className="space-y-2 border-t border-border px-5 py-4 text-[14px]">
                            <div className="flex justify-between">
                                <span className="text-secondary">{t('Subtotal')}</span>
                                <span className="text-primary tabular-nums">{invoice.subtotal}</span>
                            </div>
                            <InvoiceGstSummary invoice={invoice} />
                            <div className="flex items-baseline justify-between border-t border-border pt-3">
                                <span className="text-[16px] font-semibold text-primary">{t('Total')}</span>
                                <span className="text-[22px] font-semibold text-primary tabular-nums" style={{ fontStretch: '90%' }}>{invoice.amount}</span>
                            </div>
                        </div>
                    </section>

                    <section className="panel">
                        <div className="panel-head">
                            <h2 className="text-[16px] font-semibold text-primary">{t('Payment history')}</h2>
                        </div>
                        <ol className="px-5 py-4">
                            {invoice.paymentTimeline.map((step, i) => (
                                <li key={i} className="flex items-start gap-3 py-2">
                                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center" aria-hidden="true">
                                        {step.status === 'complete' ? <CheckCircle size={18} className="text-success" />
                                            : step.status === 'pending' ? <Clock size={18} className="text-warning" />
                                                : <span className="h-3 w-3 rounded-full border-2 border-border-strong" />}
                                    </span>
                                    <div className="flex flex-1 flex-wrap items-baseline justify-between gap-x-4">
                                        <span className={`text-[14px] ${step.status === 'upcoming' ? 'text-muted' : 'text-primary'}`}>{t(step.event)}</span>
                                        <span className="text-[13px] text-muted tabular-nums">{step.date || t('Not yet')}</span>
                                    </div>
                                </li>
                            ))}
                        </ol>
                    </section>
                </div>

                <div className="min-w-0 space-y-6">
                    <section className="panel">
                        <div className="panel-head">
                            <h2 className="text-[16px] font-semibold text-primary">{t('Invoice details')}</h2>
                        </div>
                        <dl className="px-5 py-1 text-[14px]">
                            {[
                                [t('Issued on'), invoice.issueDate],
                                [t('Due on'), invoice.dueDate],
                                [t('Payment terms'), invoice.paymentTerms],
                                [t('Seller GSTIN'), invoice.sellerGstin, true],
                                [t('Buyer GSTIN'), invoice.buyerGstin, true],
                                [t('Place of supply'), invoice.placeOfSupply],
                                [t('IRN'), invoice.irn, true],
                                [t('Acknowledgement no.'), invoice.ackNo, true],
                                accounting ? [t('Accounting'), accounting.status ? `${accounting.provider || ''} ${accounting.status}`.trim() : t('Not synced')] : null,
                            ].filter((row) => row && row[1]).map(([label, value, code]) => (
                                <div key={label} className="grid grid-cols-[120px_minmax(0,1fr)] gap-3 border-b border-border-subtle py-2.5 last:border-b-0">
                                    <dt className="text-muted">{label}</dt>
                                    <dd className={`break-all text-primary tabular-nums ${code ? 'font-mono text-[13px]' : ''}`}>{value}</dd>
                                </div>
                            ))}
                        </dl>
                    </section>

                    <section className="panel">
                        <div className="panel-head">
                            <h2 className="text-[16px] font-semibold text-primary">{t('Billed to')}</h2>
                        </div>
                        <div className="space-y-1 px-5 py-4 text-[14px]">
                            <p className="font-medium text-primary">{invoice.client.name}</p>
                            {invoice.client.email && <p className="text-secondary">{invoice.client.email}</p>}
                            {invoice.client.address && <p className="text-muted">{invoice.client.address}</p>}
                        </div>
                    </section>

                    <section className="panel">
                        <div className="panel-head">
                            <h2 className="text-[16px] font-semibold text-primary">{t('Client portal')}</h2>
                        </div>
                        <div className="px-5 py-4">
                            <ShareLinkControls
                                kind="invoice"
                                id={invoice.db_id}
                                shareActive={invoice.share_active}
                                onChange={refetchInvoice}
                            />
                        </div>
                    </section>
                </div>
            </div>
        </div>
    );
}

function StatusBadge({ status, t }) {
    const cls = status === 'Paid' ? 'badge-success'
        : status === 'Overdue' ? 'badge-error'
            : status === 'Pending' || status === 'Sent' ? 'badge-warning'
                : 'badge-neutral';
    return <span className={`badge ${cls}`}>{t(status)}</span>;
}

function DetailSkeleton() {
    return (
        <div className="min-h-full animate-pulse bg-page" role="status" aria-label="Loading">
            <div className="h-28 border-b border-border bg-surface" />
            <div className="grid max-w-[90rem] grid-cols-1 gap-6 px-6 py-6 lg:grid-cols-[minmax(0,1fr)_380px]">
                <div className="space-y-6">
                    <div className="panel h-[260px]" />
                    <div className="panel h-[180px]" />
                </div>
                <div className="space-y-6">
                    <div className="panel h-[220px]" />
                    <div className="panel h-[120px]" />
                </div>
            </div>
        </div>
    );
}
