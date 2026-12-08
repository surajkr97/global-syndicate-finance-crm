'use client';

// Page title block shared by the insight screens. `children` are the controls on the right.
export default function PageHead({ title, subtitle, children }) {
    return (
        <div className="page-header">
            <div className="min-w-0">
                <h1 className="page-title">{title}</h1>
                {subtitle ? <p className="page-subtitle">{subtitle}</p> : null}
            </div>
            {children ? <div className="flex flex-wrap items-center gap-2.5">{children}</div> : null}
        </div>
    );
}

// Loading, empty and error states that look the same on every insight page.
export function PageMessage({ title, body, action, onAction }) {
    return (
        <div className="page-body">
            <div className="panel mx-auto mt-6 max-w-xl px-6 py-10 text-center">
                <h2 className="text-[16px] font-semibold text-primary">{title}</h2>
                {body ? <p className="mt-1.5 text-[14px] text-muted">{body}</p> : null}
                {action ? (
                    <button type="button" onClick={onAction} className="btn btn-secondary mt-4">{action}</button>
                ) : null}
            </div>
        </div>
    );
}

export function LoadingBlock({ rows = 5 }) {
    return (
        <div className="page-body" role="status" aria-label="Loading">
            <div className="panel animate-pulse">
                <div className="h-16 border-b border-border-subtle bg-surface-elevated" />
                {Array.from({ length: rows }).map((_, i) => (
                    <div key={i} className="h-[52px] border-b border-border-subtle last:border-0" />
                ))}
            </div>
        </div>
    );
}
