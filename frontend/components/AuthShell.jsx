'use client';

import Link from 'next/link';
import brand from '../lib/brand.cjs';

const SLIP_ROWS = [
    { date: '01 Dec', particulars: 'Opening balance', amount: '', balance: '4,82,500' },
    { date: '03 Dec', particulars: 'Processing fee, Mehta Logistics', amount: '15,000', balance: '4,97,500' },
    { date: '04 Dec', particulars: 'Insurance premium, R. Nair', amount: '32,400', balance: '5,29,900' },
];

/**
 * Split auth chrome: a soft indigo intro panel, the form on white.
 * The collections card is decoration only, so it is hidden from assistive tech.
 */
export default function AuthShell({ children }) {
    return (
        <div className="auth-shell">
            <aside className="auth-panel">
                <div className="auth-panel-grid" aria-hidden="true" />
                <div className="auth-panel-glow" aria-hidden="true" />
                <div className="auth-panel-inner">
                    <Link href="/" className="auth-panel-brand">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={brand.crestSrc} alt={brand.name} width={640} height={473} className="auth-panel-crest" />
                        <span className="auth-panel-brand-compact">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={brand.logoSrc} alt="" width={36} height={36} className="h-9 w-9" />
                            <span className="auth-panel-brand-name">{brand.name}</span>
                        </span>
                    </Link>

                    <div className="auth-panel-copy">
                        <h1 className="auth-panel-headline">
                            Every client, every follow-up, every rupee in one place.
                        </h1>
                        <p className="auth-panel-sub">
                            Your team handles loans, investments and insurance here. Sign in to see today&apos;s calls, follow-ups and collections.
                        </p>
                    </div>

                    <div className="auth-slip" aria-hidden="true">
                        <div className="auth-slip-head">
                            <span className="auth-slip-title">Collections this week</span>
                            <span className="auth-slip-note">Amount in ₹</span>
                        </div>
                        <table>
                            <thead>
                                <tr>
                                    <th>Date</th>
                                    <th>Particulars</th>
                                    <th className="num">Amount</th>
                                    <th className="num">Balance</th>
                                </tr>
                            </thead>
                            <tbody>
                                {SLIP_ROWS.map((r) => (
                                    <tr key={r.date}>
                                        <td>{r.date}</td>
                                        <td>{r.particulars}</td>
                                        <td className="num">{r.amount}</td>
                                        <td className="num">{r.balance}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            </aside>

            <div className="auth-form-side">
                <div className="auth-form-frame">{children}</div>
            </div>
        </div>
    );
}
