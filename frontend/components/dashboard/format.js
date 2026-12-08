// "₹564,866" or 564866 -> 564866
export function parseAmount(value) {
    if (typeof value === 'number') return value;
    const n = Number(String(value ?? '').replace(/[^0-9.-]/g, ''));
    return Number.isFinite(n) ? n : null;
}

// 564866 -> "₹5,64,866"
export function inr(value) {
    const n = parseAmount(value);
    if (n === null) return String(value ?? '');
    return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}
