'use client';

import { useT } from '../../contexts/LocaleContext';
import PageHead from '../../components/insights/PageHead';

const LEDGERS = [
    'Stock Register',
    'Payments Made',
    'Payments Received',
    'Daily Expenses',
    'Cash & Bank Balance',
    'PDC Cheque Given',
    'PDC Cheque Received',
    'Account Transfer Purchase',
    'Account Transfer Sales',
];

export default function FinancialLedgersIndexPage() {
    const t = useT();
    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
            <PageHead title={t('Financial Ledgers')} subtitle={t('Choose a ledger from the menu on the left to view or edit it.')} />
            <div className="page-body">
                <section className="panel max-w-xl">
                    <div className="panel-head"><h2 className="text-[15px] font-semibold text-primary">{t('Ledgers you can open')}</h2></div>
                    <ul className="divide-y divide-border-subtle">
                        {LEDGERS.map((name) => (
                            <li key={name} className="px-5 py-3 text-[14px] text-primary">{name}</li>
                        ))}
                    </ul>
                </section>
            </div>
        </div>
    );
}
