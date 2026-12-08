'use client';

import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Loader2 } from 'lucide-react';
import QuotationWizard from '../../../../components/quotes/QuotationWizard';
import { useNotification } from '../../../../contexts/NotificationContext';
import api from '../../../../services/api';
import { useT } from '../../../../contexts/LocaleContext';

function NewQuoteInner() {
  const t = useT();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useNotification();
  const clientId = searchParams.get('client_id');
  const dealId = searchParams.get('deal_id');

  return (
    <div className="min-h-full bg-page pb-10">
      <div className="page-header">
        <div>
          <button
            type="button"
            onClick={() => router.push('/sales/quotes')}
            className="-ml-1 mb-2 inline-flex items-center gap-1.5 rounded px-1 text-[13px] text-muted hover:text-primary"
          >
            <ArrowLeft size={14} aria-hidden="true" /> {t('Back to quotations')}
          </button>
          <h1 className="page-title">{t('New quotation')}</h1>
          <p className="page-subtitle">{t('Pick a plan, set the price, and download a PDF for the client.')}</p>
        </div>
      </div>

      <div className="page-body">
        <div className="panel max-w-4xl p-6">
          <QuotationWizard
            initialClientId={clientId}
            initialDealId={dealId}
            lockClient={Boolean(clientId)}
            lockDeal={Boolean(dealId)}
            onCancel={() => router.push('/sales/quotes')}
            onCreated={async (quote) => {
              showToast('Quotation created', 'success');
              try {
                const res = await api.get(`/quotes/${quote.id}/pdf`, { responseType: 'blob' });
                const url = URL.createObjectURL(res.data);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${quote.quote_number || 'quote'}.pdf`;
                a.click();
                URL.revokeObjectURL(url);
              } catch {
                /* list page still has download */
              }
              router.push('/sales/quotes');
            }}
          />
        </div>
      </div>
    </div>
  );
}

export default function NewSalesQuotePage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-20 text-muted">
          <Loader2 className="animate-spin" />
        </div>
      }
    >
      <NewQuoteInner />
    </Suspense>
  );
}
