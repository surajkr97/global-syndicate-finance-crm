'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Download, FileText, Loader2, Plus } from 'lucide-react';
import api from '../../../services/api';
import { useT } from '../../../contexts/LocaleContext';

function apiDetail(err, fallback) {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  return fallback;
}

function money(v) {
  return `₹${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
}

function QuotesInner() {
  const t = useT();
  const router = useRouter();
  const searchParams = useSearchParams();
  const clientFilter = searchParams.get('client_id');
  const dealFilter = searchParams.get('deal_id');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [items, setItems] = useState([]);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (clientFilter) params.client_id = clientFilter;
      if (dealFilter) params.deal_id = dealFilter;
      const res = await api.get('/quotes', { params });
      setItems(Array.isArray(res.data?.items) ? res.data.items : []);
    } catch (err) {
      setError(apiDetail(err, 'Could not load quotations.'));
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [clientFilter, dealFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const downloadPdf = async (quote) => {
    setBusyId(quote.id);
    try {
      const res = await api.get(`/quotes/${quote.id}/pdf`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${quote.quote_number || 'quote'}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(apiDetail(err, 'Could not download PDF.'));
    } finally {
      setBusyId(null);
    }
  };

  const newHref = (() => {
    const q = new URLSearchParams();
    if (clientFilter) q.set('client_id', clientFilter);
    if (dealFilter) q.set('deal_id', dealFilter);
    const s = q.toString();
    return s ? `/sales/quotes/new?${s}` : '/sales/quotes/new';
  })();

  return (
    <div className="min-h-full bg-page pb-10">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('Quotations')}</h1>
          <p className="page-subtitle">{t('Quotes you have prepared for clients. Download a PDF to send.')}</p>
        </div>
        <Link href={newHref} className="btn btn-primary">
          <Plus size={14} aria-hidden="true" />
          {t('New quotation')}
        </Link>
      </div>

      <div className="page-body space-y-4">
        {error && (
          <div role="alert" className="rounded-md bg-error/10 px-4 py-2.5 text-[14px] text-error">
            {error}
            <button type="button" onClick={load} className="ml-3 underline">{t('Retry')}</button>
          </div>
        )}

        {loading ? (
          <div className="flex justify-center py-16 text-muted">
            <Loader2 className="animate-spin" size={22} aria-label={t('Loading')} />
          </div>
        ) : items.length === 0 ? (
          <div className="panel p-12 text-center">
            <FileText className="mx-auto text-muted mb-3" size={24} aria-hidden="true" />
            <p className="text-[14px] text-secondary mb-3">{t('No quotations yet. Prepare one for a client and it will be listed here.')}</p>
            <Link href={newHref} className="btn btn-secondary">
              {t('Create your first quotation')}
            </Link>
          </div>
        ) : (
          <div className="panel">
            <table className="w-full text-left text-[14px]">
              <thead>
                <tr className="bg-surface-elevated border-b border-border text-[13px] text-muted">
                  <th className="h-10 pl-5 pr-3 font-normal">{t('Quotation')}</th>
                  <th className="px-3 font-normal hidden md:table-cell">{t('For')}</th>
                  <th className="px-3 font-normal">{t('Status')}</th>
                  <th className="px-3 font-normal text-right">{t('Total')}</th>
                  <th className="pr-5 pl-3 font-normal text-right"><span className="sr-only">{t('Actions')}</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {items.map((q) => (
                  <tr key={q.id} className="h-[56px] hover:bg-surface-elevated">
                    <td className="pl-5 pr-3 py-2">
                      <div className="font-medium text-primary tabular-nums">{q.quote_number}</div>
                      <div className="text-[13px] text-muted">{q.plan_name || q.title || t('Quotation')}</div>
                    </td>
                    <td className="px-3 text-secondary hidden md:table-cell">
                      {[q.project, q.website].filter(Boolean).join(', ') || <span className="text-muted">–</span>}
                    </td>
                    <td className="px-3"><span className="badge badge-neutral">{q.status}</span></td>
                    <td className="px-3 text-right font-medium text-primary tabular-nums whitespace-nowrap">
                      {money(q.total)}{q.billing_interval === 'monthly' ? ` ${t('a month')}` : ''}
                    </td>
                    <td className="pr-5 pl-3">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => downloadPdf(q)}
                          disabled={busyId === q.id}
                          className="btn btn-secondary disabled:opacity-50"
                        >
                          {busyId === q.id ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} aria-hidden="true" />}
                          {t('Download PDF')}
                        </button>
                        {q.deal_id && (
                          <button
                            type="button"
                            onClick={() => router.push(`/sales/deals/${q.deal_id}`)}
                            className="btn btn-ghost"
                          >
                            {t('Open deal')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default function SalesQuotesPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-20 text-muted">
          <Loader2 className="animate-spin" />
        </div>
      }
    >
      <QuotesInner />
    </Suspense>
  );
}
