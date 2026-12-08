'use client';

import { cloneElement, useEffect, useRef, useState } from 'react';

/**
 * Gives a Recharts chart the width of its container and a fixed height.
 * Passing numeric sizes avoids ResponsiveContainer rendering nothing in flex layouts.
 */
export default function FitChart({ height, children, initialWidth = 640 }) {
    const ref = useRef(null);
    const [width, setWidth] = useState(initialWidth);

    useEffect(() => {
        const el = ref.current;
        if (!el) return undefined;
        const update = () => {
            const w = Math.floor(el.getBoundingClientRect().width);
            if (w > 0) setWidth(w);
        };
        update();
        const ro = new ResizeObserver(update);
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    return (
        <div ref={ref} style={{ width: '100%', height }}>
            {cloneElement(children, { width, height })}
        </div>
    );
}
