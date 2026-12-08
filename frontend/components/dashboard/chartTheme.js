'use client';

import { useEffect, useState } from 'react';

// Categorical series colours, in fixed order, never cycled.
export const SERIES_LIGHT = ['#2b46b5', '#b07d25', '#3a9bbf', '#6b7f2a'];
export const SERIES_DARK = ['#7389f0', '#c4943c', '#3ea6c6', '#8a9e42'];

// Status colours: always paired with a label or icon. Grey is for "Other" and baselines only.
export const STATUS_COLORS = {
    good: 'var(--color-success)',
    warn: 'var(--color-warning)',
    bad: 'var(--color-error)',
    none: '#9ca1ab',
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
