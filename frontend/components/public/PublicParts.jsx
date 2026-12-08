import brand from '../../lib/brand.cjs';

const PRINT_CSS = `
@media print {
  @page { margin: 14mm; }
  html, body { background: #fff !important; }
  .pub-page { background: #fff !important; padding: 0 !important; min-height: 0 !important; }
  .pub-noprint { display: none !important; }
  .pub-sheet { border: 0 !important; border-radius: 0 !important; background: #fff !important; }
  .pub-sheet, .pub-sheet * { color: #161d33 !important; }
  .pub-sheet .pub-muted { color: #4a5163 !important; }
  .pub-sheet tr, .pub-sheet .pub-totals { break-inside: avoid; }
}
`;

/** Paper page with the brand header. `width` is a Tailwind max-width class. */
export function PublicPage({ children, width = 'max-w-3xl', label = '', compact = false }) {
  return (
    <div className={`pub-page min-h-screen bg-page ${compact ? 'px-3 py-4' : 'px-4 py-8 sm:py-12'}`}>
      <style>{PRINT_CSS}</style>
      <div className={`mx-auto w-full ${width}`}>
        <header className="flex items-center justify-between gap-3 pb-4">
          <div className="flex items-center">
            {/* eslint-disable @next/next/no-img-element */}
            <img src={brand.crestSrc} alt={brand.name} width={130} height={96} className="block h-24 w-auto dark:hidden print:hidden" />
            <img src={brand.crestOnDarkSrc} alt={brand.name} width={130} height={96} className="hidden h-24 w-auto dark:block print:hidden" />
            <img src="/images/brand/gsf-crest.png" alt={brand.name} width={130} height={96} className="hidden h-24 w-auto print:block" />
          </div>
          {label && <span className="pub-noprint text-sm text-muted">{label}</span>}
        </header>
        {children}
        <p className="pub-noprint mt-6 text-xs text-muted">
          {brand.name}. Questions about this page? Write to{' '}
          <a href={`mailto:${brand.contactEmail}`} className="underline underline-offset-2">{brand.contactEmail}</a>.
        </p>
      </div>
    </div>
  );
}

/** One bordered sheet. Resting on paper: border only, no shadow. */
export function Sheet({ children, className = '' }) {
  return <div className={`pub-sheet bg-surface border border-border rounded-[10px] ${className}`}>{children}</div>;
}

export function StatusPill({ status }) {
  const s = String(status || '').toLowerCase();
  let tone = 'badge-neutral';
  if (['paid', 'accepted'].includes(s)) tone = 'badge-success';
  else if (['overdue', 'rejected', 'cancelled', 'expired'].includes(s)) tone = 'badge-error';
  else if (['pending', 'partial', 'partially paid'].includes(s)) tone = 'badge-warning';
  else if (['sent', 'viewed'].includes(s)) tone = 'badge-info';
  return <span className={`badge ${tone}`}>{status}</span>;
}

export function Party({ title, name, lines = [] }) {
  return (
    <div className="min-w-0">
      <p className="pub-muted text-[13px] text-muted">{title}</p>
      <p className="mt-1 text-[15px] font-semibold text-primary break-words">{name || 'Not provided'}</p>
      {lines.filter((l) => l && l.value).map((l) => (
        <p key={l.label} className="pub-muted mt-0.5 text-[13px] text-secondary">
          {l.label} <span className="font-mono text-[12px] text-primary">{l.value}</span>
        </p>
      ))}
    </div>
  );
}

export function LineItems({ items }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[14px]">
        <thead>
          <tr className="border-y border-border bg-surface-elevated text-[13px] text-muted">
            <th className="pub-muted text-left font-medium py-2.5 pl-4 sm:pl-6 pr-3">Description</th>
            <th className="pub-muted text-left font-medium py-2.5 px-3 w-24 hidden sm:table-cell">HSN or SAC</th>
            <th className="pub-muted text-right font-medium py-2.5 px-3 w-16 hidden sm:table-cell">Qty</th>
            <th className="pub-muted text-right font-medium py-2.5 px-3 w-32 hidden sm:table-cell">Rate</th>
            <th className="pub-muted text-right font-medium py-2.5 pl-3 pr-4 sm:pr-6 sm:w-36">Amount</th>
          </tr>
        </thead>
        <tbody>
          {items.length === 0 && (
            <tr><td colSpan={5} className="py-8 text-center text-muted">No line items on this document.</td></tr>
          )}
          {items.map((item, i) => (
            <tr key={i} className="border-b border-border-subtle last:border-b-0 align-top">
              <td className="py-3 pl-4 sm:pl-6 pr-3 text-primary">
                {item.description}
                <span className="sm:hidden block text-xs text-muted mt-0.5">{item.qty} x {item.unitPrice}</span>
              </td>
              <td className="py-3 px-3 text-secondary font-mono text-[12px] hidden sm:table-cell">{item.hsn || '–'}</td>
              <td className="py-3 px-3 text-right text-secondary tabular-nums hidden sm:table-cell">{item.qty}</td>
              <td className="py-3 px-3 text-right text-secondary tabular-nums hidden sm:table-cell">{item.unitPrice}</td>
              <td className="py-3 pl-3 pr-4 sm:pr-6 text-right font-medium text-primary tabular-nums">{item.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Totals({ doc, totalLabel = 'Total', children }) {
  const mode = doc.taxMode;
  const gst =
    mode === 'intra'
      ? [{ label: 'CGST', value: doc.cgst }, { label: 'SGST', value: doc.sgst }]
      : mode === 'inter'
        ? [{ label: 'IGST', value: doc.igst }]
        : [{ label: 'GST', value: doc.tax }];
  return (
    <div className="pub-totals flex justify-end px-6 py-5 border-t border-border">
      <dl className="w-full sm:w-80 text-[14px]">
        <div className="flex justify-between py-1">
          <dt className="pub-muted text-secondary">Subtotal</dt>
          <dd className="text-primary tabular-nums">{doc.subtotal}</dd>
        </div>
        {gst.map((r) => (
          <div key={r.label} className="flex justify-between py-1">
            <dt className="pub-muted text-secondary">{r.label}</dt>
            <dd className="text-primary tabular-nums">{r.value}</dd>
          </div>
        ))}
        <div className="mt-2 flex items-baseline justify-between border-t border-border-strong pt-3">
          <dt className="font-semibold text-primary">{totalLabel}</dt>
          <dd className="text-[22px] font-semibold text-primary tabular-nums" style={{ fontStretch: '90%' }}>{doc.total}</dd>
        </div>
        {children}
      </dl>
    </div>
  );
}

export function FormField({ label, help, children }) {
  return (
    <label className="block">
      <span className="block text-[13px] font-medium text-primary mb-1">{label}</span>
      {children}
      {help && <span className="block mt-1 text-xs text-muted">{help}</span>}
    </label>
  );
}

export function Notice({ tone = 'info', title, children }) {
  const toneClass = tone === 'error' ? 'text-error' : 'text-primary';
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className="py-6">
      <h1 className={`text-xl font-semibold ${toneClass}`}>{title}</h1>
      {children && <p className="mt-2 text-sm text-secondary max-w-prose">{children}</p>}
    </div>
  );
}

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="pub-noprint btn btn-secondary">
      Print or save as PDF
    </button>
  );
}
