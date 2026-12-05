'use client';
import { LineChart, Line, YAxis, Tooltip } from 'recharts';
import AxisFrame, { niceMax } from './AxisFrame';
import { useChartColors, LINE_WIDTH, SheetTooltip, formatINRShort, formatINR } from './chartTheme';

// One series: revenue per day. Deals won per day are shown in the tooltip.
export default function MomentumChart({ data, height = 240 }) {
    const { series } = useChartColors();
    if (!data || !Array.isArray(data) || data.length === 0) {
        return (
            <div style={{ height }} className="flex items-center justify-center px-6 text-center text-[13px] text-muted">
                No sales in this period yet. Closed deals will appear here.
            </div>
        );
    }

    const countKey = data.some((d) => d?.sales !== undefined) ? 'sales' : 'count';
    const yMax = niceMax(Math.max(...data.map((d) => Number(d.revenue) || 0)));

    return (
        <AxisFrame height={height} yMax={yMax} formatY={formatINRShort} xLabels={data.map((d) => d.date)}>
            <LineChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 8 }}>
                <YAxis hide domain={[0, yMax]} />
                <Tooltip
                    content={
                        <SheetTooltip
                            formatters={{ revenue: formatINR }}
                            extra={(point) => (
                                <div className="mt-1 flex items-center gap-2 text-secondary">
                                    <span>Deals won</span>
                                    <span className="ml-auto pl-3 font-medium text-primary">{point[countKey] ?? 0}</span>
                                </div>
                            )}
                        />
                    }
                    cursor={{ stroke: 'var(--color-border-strong)', strokeWidth: 1 }}
                />
                <Line
                    type="monotone"
                    dataKey="revenue"
                    name="Revenue"
                    stroke={series[0]}
                    strokeWidth={LINE_WIDTH}
                    dot={false}
                    activeDot={{ r: 4, strokeWidth: 0, fill: series[0] }}
                />
            </LineChart>
        </AxisFrame>
    );
}
