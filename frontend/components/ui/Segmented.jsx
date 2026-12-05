'use client';

export default function Segmented({ options, value, onChange, label = 'Filter', className = '' }) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`inline-flex items-center p-0.5 rounded-md bg-surface-elevated border border-border ${className}`}
    >
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.id)}
            className={`h-7 px-3 rounded text-[13px] whitespace-nowrap transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${
              active
                ? 'bg-surface text-primary font-medium shadow-[0_0_0_1px_var(--color-border)]'
                : 'text-muted hover:text-primary'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
