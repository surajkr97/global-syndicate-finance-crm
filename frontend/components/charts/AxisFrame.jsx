'use client';

import FitChart from './FitChart';

const PAD = 8;

// Smallest "round" maximum (1, 2, 2.5, 5 x 10^k) that covers the data.
export function niceMax(max) {
    if (!(max > 0)) return 1;
    const exp = 10 ** Math.floor(Math.log10(max));
    const f = max / exp;
    const step = [1, 2, 2.5, 5, 10].find((s) => f <= s);
    return step * exp;
}

/**
 * Draws hairline gridlines and 12px axis labels around a Recharts chart as plain HTML,
 * so the labels are always rendered and aligned to the chart's own plot area.
 * The chart must use margin top/bottom of 8 and a hidden Y axis with domain [0, yMax].
 */
export default function AxisFrame({ height, yMax, yTicks = 4, formatY, xLabels = [], xMode = 'edge', yWidth = 52, children }) {
    const ticks = Array.from({ length: yTicks + 1 }, (_, i) => ({ frac: i / yTicks, value: yMax - (yMax * i) / yTicks }));
    const top = (frac) => PAD + frac * (height - 2 * PAD);
    return (
        <div>
            <div className="flex">
                <div className="relative shrink-0" style={{ width: yWidth, height }} aria-hidden="true">
                    {ticks.map((t) => (
                        <span
                            key={t.frac}
                            className="absolute right-2 -translate-y-1/2 text-[12px] leading-none tabular-nums text-muted"
                            style={{ top: top(t.frac) }}
                        >
                            {formatY(t.value)}
                        </span>
                    ))}
                </div>
                <div className="relative min-w-0 flex-1">
                    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                        {ticks.map((t) => (
                            <div
                                key={t.frac}
                                className="absolute inset-x-0 border-t border-border-subtle"
                                style={{ top: top(t.frac) }}
                            />
                        ))}
                    </div>
                    <div className="relative">
                        <FitChart height={height}>{children}</FitChart>
                    </div>
                </div>
            </div>
            {xLabels.length > 0 && (
                <div
                    className={`flex pt-2 text-[12px] text-muted ${xMode === 'band' ? '' : 'justify-between'}`}
                    style={{ marginLeft: yWidth }}
                    aria-hidden="true"
                >
                    {xLabels.map((l, i) => (
                        <span key={`${l}-${i}`} className={xMode === 'band' ? 'flex-1 text-center' : ''}>{l}</span>
                    ))}
                </div>
            )}
        </div>
    );
}
