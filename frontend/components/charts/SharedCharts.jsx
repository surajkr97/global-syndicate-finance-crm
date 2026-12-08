'use client';
import {
    LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
    BarChart, Bar, Cell, PieChart, Pie
} from 'recharts';
import AxisFrame, { niceMax } from './AxisFrame';
import { useChartColors, GRID_PROPS, AXIS_PROPS, SheetTooltip, formatINRShort } from './chartTheme';

const ChartLoading = ({ height = 140 }) => (
    <div style={{ width: '100%', height: `${height}px` }} className="bg-surface-elevated/5 animate-pulse rounded" />
);

export function RetentionChart({ data }) {
    const { series } = useChartColors();
    if (!data) return <ChartLoading height={140} />;
    if (data.length === 0) {
        return <div style={{ height: 140 }} className="flex items-center justify-center text-[13px] text-muted">No clients added yet.</div>;
    }
    const yMax = niceMax(Math.max(...data.map((d) => Number(d.count) || 0)));

    return (
        <AxisFrame height={140} yMax={yMax} yTicks={2} yWidth={32} formatY={(v) => String(Math.round(v))} xLabels={data.map((d) => d.date)}>
            <LineChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 8 }}>
                <YAxis hide domain={[0, yMax]} />
                <Tooltip content={<SheetTooltip />} cursor={{ stroke: 'var(--color-border-strong)' }} />
                <Line type="monotone" dataKey="count" name="Clients" stroke={series[0]} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 0 }} />
            </LineChart>
        </AxisFrame>
    );
}

export function LiquidityChart({ data }) {
    if (!data) return <ChartLoading height={120} />;

    return (
        <div style={{ width: '100%', height: '120px' }}>
            <ResponsiveContainer width="100%" height={120} minWidth={120} initialDimension={{ width: 640, height: 120 }}>
                <PieChart>
                    <Pie
                        data={data}
                        innerRadius={35}
                        outerRadius={50}
                        paddingAngle={5}
                        dataKey="value"
                        stroke="none"
                    >
                        {data.map((entry, index) => (
                            <Cell key={`cell-chart-${index}`} fill={entry.color} />
                        ))}
                    </Pie>
                    <Tooltip content={<SheetTooltip />} />
                </PieChart>
            </ResponsiveContainer>
        </div>
    );
}

export function RevenueTrendChart({ data, compareEnabled }) {
    const { series, status } = useChartColors();
    if (!data) return <ChartLoading height={320} />;

    return (
        <div style={{ width: '100%', height: '320px' }}>
            <ResponsiveContainer width="100%" height={320} minWidth={120} initialDimension={{ width: 640, height: 320 }}>
                <LineChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid {...GRID_PROPS} />
                    <XAxis dataKey="date" {...AXIS_PROPS} dy={8} />
                    <YAxis {...AXIS_PROPS} tickFormatter={formatINRShort} dx={-4} />
                    <Tooltip content={<SheetTooltip />} cursor={{ stroke: 'var(--color-border-strong)', strokeWidth: 1 }} />
                    <Line
                        type="monotone"
                        dataKey="value"
                        name="Revenue"
                        stroke={series[0]}
                        strokeWidth={2}
                        dot={false}
                        activeDot={{ r: 3.5, strokeWidth: 0 }}
                    />
                    {compareEnabled && (
                        <Line
                            type="monotone"
                            dataKey="avg"
                            name="Average"
                            stroke={status.none}
                            strokeWidth={1.5}
                            strokeDasharray="4 4"
                            dot={false}
                        />
                    )}
                </LineChart>
            </ResponsiveContainer>
        </div>
    );
}

export function ComponentBreakdownChart({ data }) {
    const { series } = useChartColors();
    if (!data) return <ChartLoading height={240} />;

    return (
        <div style={{ width: '100%', height: '240px' }}>
            <ResponsiveContainer width="100%" height={240} minWidth={120} initialDimension={{ width: 640, height: 240 }}>
                <BarChart data={data} layout="vertical" barSize={16}>
                    <CartesianGrid {...GRID_PROPS} horizontal={false} vertical />
                    <XAxis type="number" hide />
                    <YAxis
                        dataKey="name"
                        type="category"
                        {...AXIS_PROPS}
                        width={80}
                    />
                    <Tooltip cursor={{ fill: 'var(--color-surface-elevated)' }} content={<SheetTooltip />} />
                    <Bar dataKey="value" name="Amount" radius={[0, 4, 4, 0]} minPointSize={0}>
                        {data.map((entry, index) => (
                            <Cell key={`cell-breakdown-${index}`} fill={series[0]} />
                        ))}
                    </Bar>
                </BarChart>
            </ResponsiveContainer>
        </div>
    );
}
