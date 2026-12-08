'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { useT } from '../../contexts/LocaleContext';
import PageHead, { LoadingBlock } from '../insights/PageHead';
import api from '../../services/api';
import { accountsHomePath } from '../../lib/leadsPaths';

export default function AccountsIndexPage() {
    const t = useT();
    const pathname = usePathname();
    const router = useRouter();
    const basePath = accountsHomePath(pathname);
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [name, setName] = useState('');
    const [saving, setSaving] = useState(false);

    const load = async () => {
        try {
            const res = await api.get('/accounts');
            setItems(res.data?.items ?? []);
            setError(null);
        } catch (err) {
            setError('The accounts could not be loaded.');
            setItems([]);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        load();
    }, []);

    const create = async (e) => {
        e.preventDefault();
        const trimmed = name.trim();
        if (!trimmed) return;
        setSaving(true);
        try {
            await api.post('/accounts', { name: trimmed });
            setName('');
            await load();
        } catch (err) {
            const detail = err.response?.data?.detail;
            alert(typeof detail === 'string' ? detail : 'The account could not be added.');
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return <div className="min-h-[calc(100vh-56px)] bg-page"><PageHead title={t('Accounts')} subtitle={t('Companies you sell to, with the people linked to each')} /><LoadingBlock rows={4} /></div>;
    }

    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
            <PageHead title={t('Accounts')} subtitle={t('Companies you sell to, with the people linked to each')} />

            <div className="page-body space-y-5">
                <form onSubmit={create} className="flex max-w-xl flex-col gap-2 sm:flex-row sm:items-center">
                    <label className="sr-only" htmlFor="new-account-name">{t('New account name')}</label>
                    <input
                        id="new-account-name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder={t('Company name')}
                        className="input flex-1"
                    />
                    <button type="submit" disabled={saving || !name.trim()} className="btn btn-primary shrink-0 disabled:opacity-50">
                        {saving ? t('Saving') : t('Add account')}
                    </button>
                </form>

                {error && (
                    <p className="text-[14px] text-error" role="alert">{t(error)} <button type="button" onClick={load} className="underline">{t('Try again')}</button></p>
                )}

                {items.length === 0 && !error ? (
                    <div className="panel px-6 py-12 text-center">
                        <p className="text-[15px] font-medium text-primary">{t('No accounts yet')}</p>
                        <p className="mt-1 text-[14px] text-muted">{t('Type a company name above to add the first one.')}</p>
                    </div>
                ) : items.length > 0 && (
                    <section className="panel">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-[14px]">
                                <thead>
                                    <tr className="border-b border-border bg-surface-elevated text-[13px] text-muted">
                                        <th className="h-10 pl-5 pr-3 font-normal">{t('Company')}</th>
                                        <th className="px-3 text-right font-normal">{t('People linked')}</th>
                                        <th className="w-10 pr-5"><span className="sr-only">{t('Open')}</span></th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border-subtle">
                                    {items.map((row) => (
                                        <tr key={row.id} onClick={() => router.push(`${basePath}/${row.id}`)} className="group h-[52px] cursor-pointer hover:bg-surface-elevated">
                                            <td className="pl-5 pr-3 font-medium text-primary">
                                                <Link href={`${basePath}/${row.id}`} onClick={(e) => e.stopPropagation()} className="hover:text-accent hover:underline">{row.name}</Link>
                                            </td>
                                            <td className="px-3 text-right text-secondary tabular-nums">{row.contact_count}</td>
                                            <td className="pr-5 text-right"><ChevronRight size={16} className="inline-block text-muted group-hover:text-accent" aria-hidden="true" /></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </section>
                )}
            </div>
        </div>
    );
}
