import { inr, parseAmount } from '../dashboard/format';

// "₹564,866" -> "₹5,64,866"; anything that is not an amount is returned as is.
export function inrText(value) {
    const n = parseAmount(value);
    if (n === null || value === null || value === undefined || value === '') return '—';
    return inr(n);
}

// Backend sends "+7080000%" when the base was zero. Show "New" instead of a number nobody can read.
export function changeText(raw) {
    if (raw === null || raw === undefined || raw === '') return { text: '—', tone: 'muted' };
    const s = String(raw).trim();
    const n = parseFloat(s.replace('%', ''));
    if (!Number.isFinite(n)) return { text: s, tone: 'muted' };
    if (Math.abs(n) >= 1000) return { text: 'New', tone: 'muted' };
    if (n === 0) return { text: 'No change', tone: 'muted' };
    const sign = n > 0 ? '+' : '−';
    return { text: `${sign}${Math.abs(Math.round(n))}%`, tone: n > 0 ? 'success' : 'error' };
}

export const toneClass = { success: 'text-success', error: 'text-error', muted: 'text-muted' };

// Compact figure for a chart-adjacent label: 142662 -> "₹1,42,662"
export const rupees = (n) => inr(Number(n) || 0);
