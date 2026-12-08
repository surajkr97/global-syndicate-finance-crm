'use client';
import { BarChart, Bar, YAxis, Tooltip } from 'recharts';
import AxisFrame, { niceMax } from './AxisFrame';
import { useChartColors, SheetTooltip } from './chartTheme';

export default function PipelineChart({
    data,
    barSize = 16,
    xDataKey = 'stage',
    barDataKey = 'count',
    height = 160,
    barName = 'Leads',
}) {
    const { series } = useChartColors();
    if (!data || !Array.isArray(data) || data.length === 0) {
        return (
            <div style={{ height }} className="flex items-center justify-center text-[13px] text-muted">
                Nothing in the pipeline yet.
            </div>
        );
    }
    const yMax = niceMax(Math.max(...data.map((d) => Number(d[barDataKey]) || 0)));

    return (
        <AxisFrame
            height={height}
            yMax={yMax}
            yTicks={2}
            yWidth={36}
            formatY={(v) => String(Math.round(v))}
            xLabels={data.map((d) => d[xDataKey])}
            xMode="band"
        >
            <BarChart data={data} barSize={barSize} barCategoryGap={2} margin={{ top: 8, right: 0, left: 0, bottom: 8 }}>
                <YAxis hide domain={[0, yMax]} />
                <Tooltip content={<SheetTooltip />} cursor={{ fill: 'var(--color-surface-elevated)' }} />
                <Bar dataKey={barDataKey} name={barName} fill={series[0]} radius={[4, 4, 0, 0]} />
            </BarChart>
        </AxisFrame>
    );
}
