'use client';

import { useState, useEffect, useCallback, use } from 'react';
import { useRouter } from 'next/navigation';
import { financeService } from '../../services/financeService';
import LedgerView from './LedgerView';
import { useT } from '../../contexts/LocaleContext';
import { LoadingBlock } from '../insights/PageHead';

export default function SharedLedgerPage({ params }) {
    const { ledger } = use(params);
    const t = useT();
    const router = useRouter();

    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const fetchData = useCallback(async () => {
        if (!ledger) return;
        setLoading(true);
        setError(null);
        try {
            const ledgerData = await financeService.getLedgerData(ledger);
            setData(ledgerData);
        } catch (err) {
            setData(null);
            setError(err?.response?.data?.detail || err?.message || 'The ledger could not be loaded.');
        } finally {
            setLoading(false);
        }
    }, [ledger]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    if (loading) {
        return <div className="min-h-[calc(100vh-56px)] bg-page pt-6"><LoadingBlock rows={6} /></div>;
    }

    if (data && data.can_view === false) {
        return (
            <div className="min-h-[calc(100vh-56px)] bg-page px-6 py-10">
                <div className="panel max-w-xl px-6 py-8">
                    <h2 className="text-[17px] font-semibold text-primary">{t('You cannot open this ledger')}</h2>
                    <p className="mt-1 text-[14px] text-muted">{t('Ask an admin to give you access.')}</p>
                    <button onClick={() => router.back()} className="btn btn-secondary mt-5">{t('Go back')}</button>
                </div>
            </div>
        );
    }

    if (error) {
        const denied = error.includes("permission") || error.includes("authorized");
        return (
            <div className="min-h-[calc(100vh-56px)] bg-page px-6 py-10">
                <div className="panel max-w-xl px-6 py-8">
                    <h2 className="text-[17px] font-semibold text-primary">{denied ? t('You cannot open this ledger') : t('Ledger could not be loaded')}</h2>
                    <p className="mt-1 text-[14px] text-muted">{error}</p>
                    <div className="mt-5 flex gap-2">
                        {!denied && <button onClick={() => fetchData()} className="btn btn-primary">{t('Try again')}</button>}
                        <button onClick={() => router.back()} className="btn btn-secondary">{t('Go back')}</button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <LedgerView data={data} />
    );
}
