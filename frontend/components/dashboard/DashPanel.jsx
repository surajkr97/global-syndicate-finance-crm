'use client';

import Link from 'next/link';

export default function DashPanel({ title, subtitle, actionHref, actionLabel, children, className = '', bodyClassName = '' }) {
    return (
        <section className={`panel flex min-w-0 flex-col ${className}`}>
            <div className="panel-head">
                <div className="min-w-0">
                    <h2 className="text-[15px] font-semibold text-primary">{title}</h2>
                    {subtitle ? <p className="mt-0.5 text-[13px] text-muted">{subtitle}</p> : null}
                </div>
                {actionHref ? (
                    <Link
                        href={actionHref}
                        className="shrink-0 rounded text-[13px] font-medium text-accent hover:text-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                        {actionLabel}
                    </Link>
                ) : null}
            </div>
            <div className={`flex-1 ${bodyClassName}`}>{children}</div>
        </section>
    );
}
