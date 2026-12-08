'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { PublicPage, Sheet, StatusPill, Party, LineItems, Totals, Notice, PrintButton } from '../../../../components/public/PublicParts';

function fmt(v) {
  return `₹${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
}

function QuoteActions({ token, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const act = async (path) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/portal/quotes/${token}/${path}`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof data.detail === 'string' ? data.detail : 'We could not update this quote. Try again in a minute.');
        return;
      }
      onChanged({
        status: data.status || '',
        canAccept: Boolean(data.can_accept),
        canReject: Boolean(data.can_reject),
      });
    } catch {
      setError('We could not update this quote. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pub-noprint space-y-2">
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => act('accept')} disabled={busy} className="btn btn-primary min-w-40 disabled:opacity-50">
          Accept quote
        </button>
        <button type="button" onClick={() => act('reject')} disabled={busy} className="btn btn-secondary min-w-28 disabled:opacity-50">
          Reject
        </button>
      </div>
    </div>
  );
}

export default function PublicQuotePage() {
  const { token } = useParams();
  const [status, setStatus] = useState('loading');
  const [doc, setDoc] = useState(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch(`/api/portal/quotes/${token}`);
        if (!res.ok) {
          if (!cancelled) setStatus('error');
          return;
        }
        const data = await res.json();
        if (!cancelled) {
          setDoc({
            number: data.quote_number,
            title: data.title || '',
            companyName: data.company_name || '',
            clientName: data.client_name || '',
            status: data.status || '',
            subtotal: fmt(data.subtotal),
            tax: fmt(data.tax),
            cgst: fmt(data.cgst),
            sgst: fmt(data.sgst),
            igst: fmt(data.igst),
            taxMode: data.tax_mode,
            total: fmt(data.total),
            sellerGstin: data.seller_gstin || '',
            buyerGstin: data.buyer_gstin || '',
            placeOfSupply: data.place_of_supply || '',
            notes: data.notes || '',
            canAccept: Boolean(data.can_accept),
            canReject: Boolean(data.can_reject),
            items: (data.items || []).map((i) => ({
              description: i.description,
              qty: i.quantity || 1,
              unitPrice: fmt(i.unit_price),
              total: fmt(i.total),
              hsn: i.hsn || '',
            })),
          });
          setStatus('success');
        }
      } catch {
        if (!cancelled) setStatus('error');
      }
    }
    if (token) load();
    return () => { cancelled = true; };
  }, [token]);

  return (
    <PublicPage label="Quotation">
      {status === 'loading' && <p className="py-10 text-sm text-muted">Loading quotation...</p>}
      {status === 'error' && (
        <Notice tone="error" title="This quotation is not available">
          The link may have expired or been withdrawn. Ask the sender for a new link.
        </Notice>
      )}
      {status === 'success' && doc && (
        <Sheet>
          <div className="flex flex-wrap items-start justify-between gap-4 px-6 pt-6 pb-5">
            <div className="min-w-0">
              <p className="pub-muted text-[13px] text-muted">Quotation</p>
              <h1 className="mt-0.5 text-2xl font-semibold text-primary break-all">{doc.number}</h1>
              {doc.title && <p className="mt-1 text-[15px] text-secondary">{doc.title}</p>}
            </div>
            <div className="flex items-center gap-3">
              <StatusPill status={doc.status} />
              <PrintButton />
            </div>
          </div>

          <div className="grid gap-5 px-6 pb-6 sm:grid-cols-2">
            <Party title="Prepared for" name={doc.clientName} lines={[{ label: 'GSTIN', value: doc.buyerGstin }]} />
            <Party
              title="From"
              name={doc.companyName}
              lines={[{ label: 'GSTIN', value: doc.sellerGstin }, { label: 'Place of supply', value: doc.placeOfSupply }]}
            />
          </div>

          <LineItems items={doc.items} />

          <Totals doc={doc} totalLabel="Quoted total" />

          {(doc.notes || doc.canAccept || doc.canReject) && (
            <div className="border-t border-border px-6 py-5 space-y-4">
              {doc.notes && <p className="pub-muted text-sm text-secondary whitespace-pre-line">{doc.notes}</p>}
              {(doc.canAccept || doc.canReject) && (
                <QuoteActions token={token} onChanged={(next) => setDoc((prev) => ({ ...prev, ...next }))} />
              )}
            </div>
          )}
        </Sheet>
      )}
    </PublicPage>
  );
}
