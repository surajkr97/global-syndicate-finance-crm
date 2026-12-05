'use client';

import { useChartColors } from './chartTheme';
import { inr } from './format';

function barColor(stage, colors) {
    const s = String(stage || '').toLowerCase();
    if (/(convert|won|closed)/.test(s)) return colors.status.good;
    if (/(lost|reject)/.test(s)) return colors.status.bad;
    return colors.series[0];
}

/** Horizontal bar list: stage name, bar, count and (when the data has one) value. */
export default function StageBars({ data, emptyText, labelWidth = 'w-24' }) {
    const colors = useChartColors();
    if (!Array.isArray(data) || data.length === 0) {
        return <p className="px-5 py-8 text-[13px] text-muted">{emptyText}</p>;
    }
    const max = Math.max(...data.map((d) => Number(d.count) || 0), 1);
    const hasValue = data.some((d) => d.value !== undefined && d.value !== null);
    return (
        <ul className="divide-y divide-border-subtle">
            {data.map((d) => (
                <li key={d.stage} className="flex items-center gap-3 px-5 py-3">
                    <span className={`${labelWidth} shrink-0 truncate text-[14px] text-primary`}>{d.stage}</span>
                    <div className="h-1.5 min-w-0 flex-1 rounded-full bg-surface-elevated" aria-hidden="true">
                        <div
                            className="h-full rounded-r-[4px]"
                            style={{ width: `${Math.max(((Number(d.count) || 0) / max) * 100, d.count ? 3 : 0)}%`, background: barColor(d.stage, colors) }}
                        />
                    </div>
                    <span className="w-8 shrink-0 text-right text-[14px] font-medium tabular-nums text-primary">{d.count}</span>
                    {hasValue && (
                        <span className="w-24 shrink-0 text-right text-[13px] tabular-nums text-muted">{inr(d.value)}</span>
                    )}
                </li>
            ))}
        </ul>
    );
}
