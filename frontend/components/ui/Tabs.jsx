'use client';

export default function Tabs({ tabs, value, onChange, label = 'View', className = '' }) {
  return (
    <div role="tablist" aria-label={label} className={`flex items-end gap-6 overflow-x-auto ${className}`}>
      {tabs.map((tab) => {
        const active = tab.id === value;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={`relative h-11 whitespace-nowrap text-[14px] border-b-2 -mb-px transition-colors focus-visible:outline-none focus-visible:text-accent ${
              active
                ? 'border-accent text-primary font-semibold'
                : 'border-transparent text-muted hover:text-primary'
            }`}
          >
            {tab.label}
            {tab.count != null && (
              <span className={`ml-1.5 text-[12px] tabular-nums ${active ? 'text-accent' : 'text-muted'}`}>{tab.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
