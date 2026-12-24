'use client';

import Link from 'next/link';

/**
 * One line of a statement: label on the left, figure right-aligned in tabular numerals.
 * Renders a link when `href` is given. The first line of a strip is the lead and is set larger.
 * Only status red is used for a figure, and only for bad news (`tone="error"`).
 */
export function StripCell({ label, value, hint, href, tone, lead = false, ariaLabel }) {
    const body = (
        <>
            <div className="min-w-0">
                <div className={lead ? 'text-[15px] font-medium text-primary' : 'text-[14px] text-primary'}>
                    <span className={href ? 'group-hover:underline group-hover:underline-offset-2' : ''}>{label}</span>
                </div>
                {hint ? <div className="mt-0.5 text-[13px] text-muted">{hint}</div> : null}
            </div>
            <div
                className={`shrink-0 text-right font-semibold tabular-nums ${tone === 'error' ? 'text-error' : 'text-primary'} ${lead ? 'text-[32px] leading-none' : 'text-[18px]'}`}
                style={{ letterSpacing: '-0.01em' }}
            >
                {value}
            </div>
        </>
    );
    const cls = `group flex min-w-0 justify-between gap-4 px-5 ${lead ? 'strip-lead items-center py-5' : 'items-baseline py-3.5'}`;
    if (href) {
        return (
            <Link
                href={href}
                aria-label={ariaLabel}
                className={`${cls} transition-colors hover:bg-surface-elevated focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent`}
            >
                {body}
            </Link>
        );
    }
    return <div className={cls}>{body}</div>;
}

/**
 * Statement: related figures in one panel, divided by hairlines, like a bank statement.
 * `items[0]` is the lead line; the rest flow in `columns` below it.
 * `children` are extra lines appended after `items` (e.g. the missed-calls line).
 * `asOf` names the period the figures cover.
 */
export default function StatementStrip({ title, asOf, items = [], children, columns = 'auto', className = '' }) {
    const [lead, ...rest] = items;
    const n = rest.length + (children ? 1 : 0);
    return (
        <section className={`panel min-w-0 ${className}`}>
            {(title || asOf) && (
                <div className="panel-head">
                    <h2 className="text-[15px] font-semibold text-primary">{title}</h2>
                    {asOf ? <span className="text-[13px] text-muted">{asOf}</span> : null}
                </div>
            )}
            {lead && <StripCell lead {...Object.fromEntries(Object.entries(lead).filter(([k]) => k !== 'key'))} />}
            <div
                className={`strip-grid -ml-px grid grid-cols-1 ${columns === 'single' ? '' : 'sm:grid-cols-2 lg:[grid-template-columns:repeat(var(--n),minmax(0,1fr))]'}`}
                style={{ '--n': Math.max(n, 1) }}
            >
                {rest.map(({ key, ...item }) => (
                    <div key={key || item.label} className="border-l border-t border-border-subtle first:border-l-border-subtle">
                        <StripCell {...item} />
                    </div>
                ))}
                {children ? <div className="border-l border-t border-border-subtle">{children}</div> : null}
            </div>
        </section>
    );
}
