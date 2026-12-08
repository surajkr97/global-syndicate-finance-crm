export default function InvoiceGstSummary({ invoice }) {
    const mode = invoice.taxMode;
    const rows =
        mode === 'intra'
            ? [
                { label: 'CGST', value: invoice.cgst },
                { label: 'SGST', value: invoice.sgst },
            ]
            : mode === 'inter'
                ? [{ label: 'IGST', value: invoice.igst }]
                : [{ label: 'Tax', value: invoice.tax }];

    return (
        <>
            {rows.map((row) => (
                <div key={row.label} className="flex justify-between text-[14px]">
                    <span className="text-secondary">{row.label}</span>
                    <span className="text-primary tabular-nums">{row.value}</span>
                </div>
            ))}
        </>
    );
}
