import { STATUS_COLORS } from '../dashboard/chartTheme';

export { useChartColors, SERIES_LIGHT, SERIES_DARK, STATUS_COLORS } from '../dashboard/chartTheme';

export const GRID_PROPS = {
    stroke: 'var(--color-border-subtle)',
    strokeWidth: 1,
    vertical: false,
};

export const AXIS_PROPS = {
    stroke: 'var(--color-text-muted)',
    fontSize: 12,
    tickLine: false,
    axisLine: false,
};

export const LINE_WIDTH = 2;

export function formatINRShort(n) {
    const v = Number(n) || 0;
    const abs = Math.abs(v);
    if (abs >= 1e7) return `₹${+(v / 1e7).toFixed(2)}Cr`;
    if (abs >= 1e5) return `₹${+(v / 1e5).toFixed(2)}L`;
    if (abs >= 1e3) return `₹${+(v / 1e3).toFixed(1)}k`;
    return `₹${v}`;
}

export function formatINR(n) {
    return `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

// Small white sheet with a hairline border. `rows` (optional) maps a point to extra lines.
export function SheetTooltip({ active, payload, label, formatters = {}, extra }) {
    if (!active || !payload || payload.length === 0) return null;
    return (
        <div
            className="rounded-md border border-border bg-surface px-3 py-2 text-[12px] text-primary"
            style={{ boxShadow: 'var(--shadow-pop)' }}
        >
            {label !== undefined && label !== '' && <div className="mb-1 text-muted">{label}</div>}
            {payload.map((p) => (
                <div key={p.dataKey || p.name} className="flex items-center gap-2 tabular-nums">
                    <span className="inline-block h-2 w-2 rounded-full" style={{ background: p.color || p.stroke || p.fill }} />
                    <span className="text-secondary">{p.name || p.dataKey}</span>
                    <span className="ml-auto pl-3 font-medium">
                        {(formatters[p.dataKey] || ((v) => v))(p.value)}
                    </span>
                </div>
            ))}
            {extra ? extra(payload[0].payload) : null}
        </div>
    );
}

export const CHART_STATUS = STATUS_COLORS;
