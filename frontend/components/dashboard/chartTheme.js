'use client';

import { useEffect, useState } from 'react';

// Categorical series colours, in fixed order, never cycled.
export const SERIES_LIGHT = ['#5b5bd6', '#c4621a', '#2f8fb0', '#6b7f2a'];
export const SERIES_DARK = ['#7a7aeb', '#d9762e', '#3ea6c6', '#8a9e42'];

// Status colours: always paired with a label or icon. Grey is for "Other" and baselines only.
export const STATUS_COLORS = {
    good: 'var(--color-success)',
    warn: 'var(--color-warning)',
    bad: 'var(--color-error)',
    none: '#a3a8ba',
};

export function seriesFor(isDark) {
    return isDark ? SERIES_DARK : SERIES_LIGHT;
}

// Follows the `dark` class on <html>, so it also reacts to the theme toggle.
export function useIsDark() {
    const [dark, setDark] = useState(false);
    useEffect(() => {
        const root = document.documentElement;
        const read = () => setDark(root.classList.contains('dark'));
        read();
        const obs = new MutationObserver(read);
        obs.observe(root, { attributes: true, attributeFilter: ['class'] });
        return () => obs.disconnect();
    }, []);
    return dark;
}

export function useChartColors() {
    const dark = useIsDark();
    return { series: seriesFor(dark), status: STATUS_COLORS, dark };
}
