// Security-print pattern, as on cheques and stamp paper. Drawn in code so it
// scales without artefacts and takes its colour from the parent (currentColor).
// Use it for the brand only: the sidebar brand block and the login panel.

const TAU = Math.PI * 2;
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const fmt = (n) => Math.round(n * 100) / 100;

function hypotrochoid({ R, r, d, scale, cx, cy, rotate = 0 }) {
    const turns = r / gcd(R, r);
    const steps = Math.min(1800, 360 * turns);
    const cos = Math.cos(rotate);
    const sin = Math.sin(rotate);
    let path = '';
    for (let i = 0; i <= steps; i += 1) {
        const t = (i / steps) * TAU * turns;
        const x = (R - r) * Math.cos(t) + d * Math.cos(((R - r) / r) * t);
        const y = (R - r) * Math.sin(t) - d * Math.sin(((R - r) / r) * t);
        const px = cx + scale * (x * cos - y * sin);
        const py = cy + scale * (x * sin + y * cos);
        path += `${i === 0 ? 'M' : 'L'}${fmt(px)} ${fmt(py)}`;
    }
    return `${path}Z`;
}

function buildRosette() {
    const c = 200;
    const curves = [
        { R: 96, r: 40, d: 62, scale: 1.9 },
        { R: 96, r: 40, d: 62, scale: 1.9, rotate: Math.PI / 24 },
        { R: 72, r: 17, d: 50, scale: 1.0, rotate: 0.1 },
        { R: 45, r: 14, d: 34, scale: 1.05, rotate: 0.4 },
        { R: 30, r: 11, d: 22, scale: 0.9 },
    ];
    const rings = [196, 188, 150];
    const out = curves.map((p) => hypotrochoid({ ...p, cx: c, cy: c }));
    return { paths: out, rings };
}

function buildBand() {
    const w = 640;
    const h = 120;
    const lines = [];
    const waves = 9;
    for (let k = 0; k < waves; k += 1) {
        const phase = (k / waves) * TAU;
        let a = '';
        let b = '';
        for (let x = 0; x <= w; x += 4) {
            const u = (x / w) * TAU * 4;
            const y1 = h / 2 + 40 * Math.sin(u + phase) * Math.cos(u / 4 + phase / 3);
            const y2 = h / 2 + 40 * Math.sin(u * 1.5 - phase) * Math.sin(u / 5 + phase / 2) * 0.8;
            a += `${x === 0 ? 'M' : 'L'}${x} ${fmt(y1)}`;
            b += `${x === 0 ? 'M' : 'L'}${x} ${fmt(y2)}`;
        }
        lines.push(a, b);
    }
    return lines;
}

const ROSETTE = buildRosette();
const BAND = buildBand();

export default function Guilloche({ className = '', variant = 'rosette' }) {
    if (variant === 'band') {
        return (
            <svg
                className={className}
                viewBox="0 0 640 120"
                preserveAspectRatio="xMidYMid slice"
                fill="none"
                stroke="currentColor"
                strokeWidth="0.6"
                aria-hidden="true"
                focusable="false"
            >
                {BAND.map((d, i) => (
                    <path key={i} d={d} />
                ))}
            </svg>
        );
    }
    return (
        <svg
            className={className}
            viewBox="0 0 400 400"
            fill="none"
            stroke="currentColor"
            strokeWidth="0.7"
            strokeLinejoin="round"
            aria-hidden="true"
            focusable="false"
        >
            {ROSETTE.rings.map((r) => (
                <circle key={r} cx="200" cy="200" r={r} />
            ))}
            {ROSETTE.paths.map((d, i) => (
                <path key={i} d={d} />
            ))}
        </svg>
    );
}
