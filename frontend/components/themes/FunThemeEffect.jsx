'use client';

import { useEffect, useRef } from 'react';

const RUN_MS = 5200;
const FADE_AT_MS = 4200;
const COLORS = {
    petals: ['#f9a8d4', '#f472b6', '#fbcfe8', '#ec4899'],
    leaves: ['#65a30d', '#15803d', '#84cc16', '#4d9a3c', '#ca8a04'],
};

const rnd = (lo, hi) => lo + Math.random() * (hi - lo);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// The visible part of the page, under the top bar and beside the menu.
function contentArea() {
    const main = document.querySelector('main');
    if (!main) return null;
    const header = document.querySelector('.top-bar');
    const r = main.getBoundingClientRect();
    const top = Math.max(r.top, header ? header.getBoundingClientRect().bottom : 0);
    return { left: r.left, top, width: r.width, height: Math.min(window.innerHeight, r.bottom) - top };
}

function makeParts(kind, W, H) {
    const dense = Math.max(0.45, Math.min(1, (W * H) / (1100 * 760)));
    const count = (n) => Math.round(n * dense);
    if (kind === 'stars') {
        const stars = Array.from({ length: count(70) }, () => ({ x: rnd(0, W), y: rnd(0, H), s: rnd(0.8, 2.2), ph: rnd(0, 6.28), sp: rnd(2, 5) }));
        stars.shoot = [400, 1500, 2700].map((t) => ({ t, x: rnd(W * 0.1, W * 0.6), y: rnd(0, H * 0.35) }));
        return stars;
    }
    if (kind === 'bubbles') {
        return Array.from({ length: count(34) }, () => ({ x: rnd(0, W), y: H + rnd(5, 60), born: rnd(0, 2000), vy: rnd(45, 95), sway: rnd(10, 26), ph: rnd(0, 6.28), s: rnd(4, 12) }));
    }
    const snow = kind === 'snow';
    return Array.from({ length: count(snow ? 70 : 40) }, () => ({
        x: rnd(0, W), y: rnd(-40, -10), born: rnd(0, 2000), vy: snow ? rnd(45, 90) : rnd(80, 140), sway: rnd(18, 42),
        ph: rnd(0, 6.28), rot: rnd(0, 6.28), vr: rnd(-1.5, 1.5), s: snow ? rnd(1.8, 4.2) : rnd(6, 11), color: pick(COLORS[kind] || ['#fff']),
    }));
}

function drawStars(ctx, parts, t) {
    for (const p of parts) {
        ctx.globalAlpha = 0.25 + 0.75 * Math.abs(Math.sin(p.ph + (t / 1000) * p.sp));
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.s, 0, 6.28);
        ctx.fill();
    }
    for (const s of parts.shoot) {
        const k = (t - s.t) / 800;
        if (k < 0 || k > 1) continue;
        const hx = s.x + 320 * k;
        const hy = s.y + 170 * k;
        const tail = ctx.createLinearGradient(hx - 110, hy - 58, hx, hy);
        tail.addColorStop(0, 'rgba(255,255,255,0)');
        tail.addColorStop(1, 'rgba(255,255,255,.95)');
        ctx.globalAlpha = 1 - k * 0.6;
        ctx.strokeStyle = tail;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(hx - 110, hy - 58);
        ctx.lineTo(hx, hy);
        ctx.stroke();
    }
    ctx.globalAlpha = 1;
}

function drawFalling(ctx, kind, parts, t, dt) {
    for (const p of parts) {
        if (t < p.born) continue;
        p.ph += dt * 1.6;
        ctx.save();
        if (kind === 'bubbles') {
            p.y -= p.vy * dt;
            p.x += Math.sin(p.ph) * p.sway * dt;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.s, 0, 6.28);
            ctx.fillStyle = 'rgba(255,255,255,.35)';
            ctx.fill();
            ctx.lineWidth = 1.3;
            ctx.strokeStyle = 'rgba(15,118,110,.55)';
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(p.x - p.s * 0.35, p.y - p.s * 0.35, p.s * 0.25, 0, 6.28);
            ctx.fillStyle = 'rgba(255,255,255,.9)';
            ctx.fill();
        } else {
            p.y += p.vy * dt;
            p.x += Math.sin(p.ph) * p.sway * dt;
            p.rot += p.vr * dt;
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.beginPath();
            if (kind === 'snow') {
                ctx.arc(0, 0, p.s, 0, 6.28);
                ctx.shadowColor = 'rgba(90,120,180,.6)';
                ctx.shadowBlur = 5;
                ctx.fillStyle = '#fff';
                ctx.fill();
            } else if (kind === 'petals') {
                ctx.ellipse(0, 0, p.s, p.s * 0.55, 0, 0, 6.28);
                ctx.globalAlpha = 0.92;
                ctx.fillStyle = p.color;
                ctx.fill();
            } else {
                ctx.moveTo(-p.s, 0);
                ctx.quadraticCurveTo(0, -p.s * 0.75, p.s, 0);
                ctx.quadraticCurveTo(0, p.s * 0.75, -p.s, 0);
                ctx.globalAlpha = 0.92;
                ctx.fillStyle = p.color;
                ctx.fill();
                ctx.beginPath();
                ctx.moveTo(-p.s, 0);
                ctx.lineTo(p.s, 0);
                ctx.strokeStyle = 'rgba(20,60,30,.35)';
                ctx.lineWidth = 0.8;
                ctx.stroke();
            }
        }
        ctx.restore();
    }
}

// A few seconds of petals, stars, bubbles, leaves or snow over the dashboard when it opens or the theme changes.
// It never takes clicks and is skipped when the device asks for less motion.
export default function FunThemeEffect({ kind }) {
    const ref = useRef(null);

    useEffect(() => {
        const canvas = ref.current;
        if (!canvas || !kind) return undefined;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
        const area = contentArea();
        if (!area || area.width < 50 || area.height < 50) return undefined;

        const dpr = window.devicePixelRatio || 1;
        Object.assign(canvas.style, {
            left: `${area.left}px`, top: `${area.top}px`, width: `${area.width}px`, height: `${area.height}px`, opacity: '1',
        });
        canvas.width = Math.round(area.width * dpr);
        canvas.height = Math.round(area.height * dpr);
        const ctx = canvas.getContext('2d');
        if (!ctx) return undefined;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const W = area.width;
        const H = area.height;
        const parts = makeParts(kind, W, H);
        const start = performance.now();
        let last = start;
        let raf = 0;

        const frame = (now) => {
            const t = now - start;
            const dt = Math.min(0.05, (now - last) / 1000);
            last = now;
            ctx.clearRect(0, 0, W, H);
            if (kind === 'stars') drawStars(ctx, parts, t);
            else drawFalling(ctx, kind, parts, t, dt);
            if (t > FADE_AT_MS) canvas.style.opacity = '0';
            if (t < RUN_MS) raf = requestAnimationFrame(frame);
            else ctx.clearRect(0, 0, W, H);
        };
        raf = requestAnimationFrame(frame);

        return () => {
            cancelAnimationFrame(raf);
            ctx.clearRect(0, 0, W, H);
            canvas.style.opacity = '0';
        };
    }, [kind]);

    return <canvas ref={ref} className="fun-effect" aria-hidden="true" />;
}
