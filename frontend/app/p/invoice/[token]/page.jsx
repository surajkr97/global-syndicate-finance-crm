'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { PublicPage, Sheet, StatusPill, Party, LineItems, Totals, Notice, PrintButton } from '../../../../components/public/PublicParts';

function fmtDate(v) {
  if (!v) return '';
  const d = new Date(`${String(v).slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function fmt(v) {
  return `₹${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
}

function PayButton({ token }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const pay = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/portal/invoices/${token}/pay`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof data.detail === 'string' ? data.detail : 'We could not open the payment page. Try again in a minute.');
        return;
      }
      if (data.payment_url) {
        window.location.assign(data.payment_url);
      }
    } catch {
      setError('We could not open the payment page. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pub-noprint space-y-2">
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
      <button type="button" onClick={pay} disabled={busy} className="btn btn-primary w-full sm:w-auto sm:min-w-44 disabled:opacity-50">
        {busy ? 'Opening payment...' : 'Pay now'}
      </button>
    </div>
  );
}

export default function PublicInvoicePage() {
  const { token } = useParams();
  const [status, setStatus] = useState('loading');
  const [doc, setDoc] = useState(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch(`/api/portal/invoices/${token}`);
        if (!res.ok) {
          if (!cancelled) setStatus('error');
          return;
        }
        const data = await res.json();
        if (!cancelled) {
          setDoc({
            number: data.invoice_number,
            companyName: data.company_name || '',
            clientName: data.client_name || '',
            status: data.status || '',
            issueDate: fmtDate(data.issued_date),
            dueDate: fmtDate(data.due_date),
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
            payable: Boolean(data.payable),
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

  const paid = doc && String(doc.status).toLowerCase() === 'paid';
  return (
    <PublicPage label="Invoice">
      {status === 'loading' && <p className="py-10 text-sm text-muted">Loading invoice...</p>}
      {status === 'error' && (
        <Notice tone="error" title="This invoice is not available">
          The link may have expired or been withdrawn. Ask the sender for a new link.
        </Notice>
      )}
      {status === 'success' && doc && (
        <Sheet>
          <div className="flex flex-wrap items-start justify-between gap-4 px-6 pt-6 pb-5">
            <div>
              <p className="pub-muted text-[13px] text-muted">Invoice</p>
              <h1 className="mt-0.5 text-2xl font-semibold text-primary break-all">{doc.number}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-secondary">
                {doc.issueDate && <span>Issued {doc.issueDate}</span>}
                {doc.dueDate && <span>Due {doc.dueDate}</span>}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <StatusPill status={doc.status} />
              <PrintButton />
            </div>
          </div>

          <div className="grid gap-5 px-6 pb-6 sm:grid-cols-2">
            <Party title="Billed to" name={doc.clientName} lines={[{ label: 'GSTIN', value: doc.buyerGstin }]} />
            <Party
              title="From"
              name={doc.companyName}
              lines={[{ label: 'GSTIN', value: doc.sellerGstin }, { label: 'Place of supply', value: doc.placeOfSupply }]}
            />
          </div>

          <LineItems items={doc.items} />

          <Totals doc={doc} totalLabel={paid ? 'Total paid' : 'Amount due'} />

          {(doc.notes || doc.payable) && (
            <div className="border-t border-border px-6 py-5 space-y-4">
              {doc.notes && <p className="pub-muted text-sm text-secondary whitespace-pre-line">{doc.notes}</p>}
              {doc.payable && <PayButton token={token} />}
            </div>
          )}
        </Sheet>
      )}
    </PublicPage>
  );
}
